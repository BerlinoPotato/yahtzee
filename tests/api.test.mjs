import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../backend/worker.js';

const schema = readFileSync(new URL('../backend/schema.sql', import.meta.url), 'utf8');
const localOrigin = 'http://127.0.0.1:4173';

function openApi(t, existingSql = '') {
  const sqlite = new DatabaseSync(':memory:');
  if (existingSql) sqlite.exec(existingSql);
  sqlite.exec(schema);
  t.after(() => sqlite.close());
  const env = {
    // Execute the Worker's actual prepared SQL and triggers against SQLite.
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
            const statement = sqlite.prepare(sql);
            return {
              async first() { return statement.get(...params) ?? null; },
              async all() { return { results: statement.all(...params) }; },
              async run() { return { meta: { changes: statement.run(...params).changes } }; }
            };
          }
        };
      }
    },
    ALLOWED_ORIGINS: localOrigin
  };
  async function request(path, { body, bearer, method, origin } = {}) {
    const headers = new Headers();
    if (bearer !== undefined) headers.set('Authorization', 'Bearer ' + bearer);
    if (origin !== undefined) headers.set('Origin', origin);
    const request = new Request('https://worker.example' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body
    });
    const response = await worker.fetch(request, env);
    return {
      status: response.status,
      headers: response.headers,
      data: response.status === 204 ? null : await response.json()
    };
  }
  const post = (path, body, bearer) => request(path, { body: JSON.stringify(body), bearer });
  return { env, sqlite, request, post };
}

async function createGame(api, rounds = 6) {
  const result = await api.post('/games', { name: 'Table', rounds });
  assert.equal(result.status, 201);
  return result.data;
}

async function addPlayer(api, game, name) {
  const result = await api.post('/players', { id: game.id, name }, game.secret);
  assert.equal(result.status, 201);
  return result.data;
}

function advance(api, game, round, status, bearer = game.secret) {
  return api.post('/advance', { id: game.id, round, status }, bearer);
}

function score(api, player, round, category, value, extra = 0) {
  return api.post('/score', { round, category, value, extra }, player.secret);
}

test('creates only supported lengths and stores only the admin-token hash', async t => {
  const api = openApi(t);
  assert.equal((await api.post('/games', { name: 'Table', rounds: 7 })).status, 400);
  assert.equal((await api.post('/games', { name: ' '.repeat(5), rounds: 6 })).status, 400);
  for (const rounds of [6, 10, 13]) {
    const game = await createGame(api, rounds);
    assert.match(game.id, /^[a-f0-9]{32}$/);
    assert.match(game.secret, /^[a-f0-9]{32}$/);
    const row = api.sqlite.prepare('SELECT admin_hash, max_rounds FROM games WHERE id=?').get(game.id);
    assert.equal(row.max_rounds, rounds);
    assert.match(row.admin_hash, /^[a-f0-9]{64}$/);
    assert.equal(row.admin_hash.includes(game.secret), false);
  }
});

test('only the game admin can read the admin view and neither read view leaks credentials', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const player = await addPlayer(api, game, '<b>Player</b>');
  const otherGame = await createGame(api);
  const path = '/admin?id=' + game.id;
  for (const bearer of [undefined, 'invalid', player.secret, otherGame.secret]) {
    assert.equal((await api.request(path, { bearer })).status, 403);
  }
  const admin = await api.request(path, { bearer: game.secret });
  const main = await api.request('/game?id=' + game.id);
  assert.equal(admin.status, 200);
  assert.deepEqual(admin.data, main.data);
  assert.deepEqual(main.data, {
    game: { id: game.id, name: 'Table', max_rounds: 6, round: 1, status: 'setup' },
    players: [{ id: player.id, name: '<b>Player</b>', scores: [] }]
  });
});

test('a player fills their own unnamed setup slot and the roster freezes at start', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const first = await addPlayer(api, game, 'First');
  assert.equal((await advance(api, game, 1, 'setup')).status, 409);
  const second = await addPlayer(api, game);
  assert.equal((await advance(api, game, 1, 'setup')).status, 409);
  assert.equal((await api.post('/name', { name: 'Second' }, game.secret)).status, 403);
  assert.equal((await api.post('/name', { name: ' '.repeat(3) }, second.secret)).status, 400);
  assert.equal((await api.post('/name', { name: 'x'.repeat(61) }, second.secret)).status, 400);
  const named = await api.post('/name', { name: ' Second ', player: first.id }, second.secret);
  assert.equal(named.status, 200);
  assert.deepEqual(named.data.player, { id: second.id, name: 'Second', scores: [] });
  const started = await advance(api, game, 1, 'setup');
  assert.equal(started.status, 200);
  assert.deepEqual(started.data.players.map(player => player.name), ['First', 'Second']);
  assert.equal((await api.post('/name', { name: 'Changed' }, second.secret)).status, 409);
  assert.equal((await api.post('/players', { id: game.id, name: 'Late' }, game.secret)).status, 409);
});

test('rotation revokes the old player token while keeping each scorecard private', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const first = await addPlayer(api, game, 'First');
  const second = await addPlayer(api, game, 'Second');
  const other = await createGame(api);
  assert.equal((await api.post('/rotate', { id: game.id, player: first.id }, first.secret)).status, 403);
  assert.equal((await api.post('/rotate', { id: other.id, player: first.id }, other.secret)).status, 404);
  const rotation = await api.post('/rotate', { id: game.id, player: first.id }, game.secret);
  assert.equal(rotation.status, 200);
  assert.notEqual(rotation.data.secret, first.secret);
  assert.equal((await api.request('/play', { bearer: first.secret })).status, 403);
  assert.equal((await advance(api, game, 1, 'setup')).status, 200);
  assert.equal((await score(api, first, 1, 0, 1)).status, 403);
  const submitted = await api.post('/score', {
    player_id: second.id, round: 1, category: 0, value: 5, extra: 0
  }, rotation.data.secret);
  assert.equal(submitted.status, 200);
  const own = await api.request('/play', { bearer: rotation.data.secret });
  assert.equal(own.data.player.id, first.id);
  assert.deepEqual(own.data.player.scores, [{
    player_id: first.id, round: 1, category: 0, value: 5, extra: 0
  }]);
  const otherPlayer = await api.request('/play', { bearer: second.secret });
  assert.deepEqual(otherPlayer.data.player, { id: second.id, name: 'Second', scores: [] });
  assert.deepEqual(Object.keys(otherPlayer.data).sort(), ['game', 'player']);
});

test('scores and advancement reject stale rounds, pending players and concurrent duplicate writes', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const first = await addPlayer(api, game, 'First');
  const second = await addPlayer(api, game, 'Second');
  assert.equal((await score(api, first, 1, 0, 0)).status, 409);
  assert.equal((await advance(api, game, 1, 'setup', first.secret)).status, 403);
  assert.equal((await api.post('/advance', { id: game.id }, game.secret)).status, 400);
  assert.equal((await advance(api, game, 1, 'setup')).status, 200);
  assert.equal((await advance(api, game, 1, 'playing')).status, 409);
  assert.equal((await score(api, first, 2, 0, 0)).status, 409);
  const submissions = await Promise.all([
    score(api, first, 1, 0, 0),
    score(api, first, 1, 1, 0)
  ]);
  assert.deepEqual(submissions.map(result => result.status).sort(), [200, 409]);
  assert.equal((await advance(api, game, 1, 'playing')).status, 409);
  assert.equal((await score(api, second, 1, 0, 5)).status, 200);
  const updates = await Promise.all([
    advance(api, game, 1, 'playing'),
    advance(api, game, 1, 'playing')
  ]);
  assert.deepEqual(updates.map(result => result.status).sort(), [200, 409]);
  assert.equal((await advance(api, game, 1, 'setup')).status, 409);
  assert.equal((await score(api, second, 1, 1, 0)).status, 409);
  assert.equal((await score(api, second, 2, 0, 0)).status, 409);
  assert.equal((await score(api, second, 2, 1, 0)).status, 200);
  const state = (await api.request('/game?id=' + game.id)).data;
  assert.equal(state.game.round, 2);
  assert.deepEqual(state.players.map(player => player.scores.map(entry => entry.value)), [[0], [5, 0]]);
});

test('score validation enforces category boundaries and eligible extra Yahtzees through finish', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const winner = await addPlayer(api, game, 'Player A');
  const other = await addPlayer(api, game, 'Player B');
  assert.equal((await advance(api, game, 1, 'setup')).status, 200);
  for (const [category, value, extra] of [
    [13, 0, 0], [0, 1.5, 0], [0, 6, 0], [1, 3, 0], [5, 36, 0],
    [6, 1, 0], [7, 31, 0], [8, 24, 0], [9, 25, 0], [10, 30, 0],
    [11, 49, 0], [12, 4, 0], [12, 31, 0], [11, 50, 1]
  ]) {
    assert.equal((await score(api, winner, 1, category, value, extra)).status, 400);
  }
  assert.equal((await score(api, winner, 1, 11, 50)).status, 200);
  assert.equal((await score(api, other, 1, 11, 0)).status, 200);
  for (let round = 2; round <= 6; round++) {
    assert.equal((await advance(api, game, round - 1, 'playing')).status, 200);
    const category = round - 2;
    assert.equal((await score(api, other, round, category, 0, 1)).status, 400);
    assert.equal((await score(api, other, round, category, 0)).status, 200);
    assert.equal((await score(api, winner, round, category, round - 1, 1)).status, 200);
  }
  const finished = await advance(api, game, 6, 'playing');
  assert.equal(finished.status, 200);
  assert.equal(finished.data.game.status, 'finished');
  assert.equal(finished.data.game.round, 6);
  assert.equal(finished.data.players[0].scores.filter(entry => entry.extra).length, 5);
  assert.equal((await score(api, winner, 6, 12, 0)).status, 409);
  assert.equal((await advance(api, game, 6, 'finished')).status, 409);
});

test('SQLite rejects fractional values despite INTEGER affinity', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const player = await addPlayer(api, game, 'First');
  api.sqlite.prepare("UPDATE games SET status='playing' WHERE id=?").run(game.id);
  assert.throws(() => api.sqlite.prepare(
    'INSERT INTO scores (player_id,round,category,value) VALUES (?,1,0,1.5)'
  ).run(player.id));
});

test('SQLite blocks UPDATE, DELETE and replacement of confirmed scores', async t => {
  const api = openApi(t);
  const game = await createGame(api);
  const player = await addPlayer(api, game, 'First');
  api.sqlite.prepare("UPDATE games SET status='playing' WHERE id=?").run(game.id);
  assert.equal((await score(api, player, 1, 0, 0)).status, 200);
  assert.throws(() => api.sqlite.prepare('UPDATE scores SET value=5 WHERE player_id=?').run(player.id));
  assert.throws(() => api.sqlite.prepare('DELETE FROM scores WHERE player_id=?').run(player.id));
  assert.throws(() => api.sqlite.prepare(
    'INSERT OR REPLACE INTO scores (player_id,round,category,value) VALUES (?,1,0,5)'
  ).run(player.id));
  api.sqlite.prepare('UPDATE games SET round=2 WHERE id=?').run(game.id);
  assert.throws(() => api.sqlite.prepare(
    'INSERT OR REPLACE INTO scores (player_id,round,category,value) VALUES (?,2,0,5)'
  ).run(player.id));
  assert.equal(api.sqlite.prepare('SELECT value FROM scores WHERE player_id=? AND round=1').get(player.id).value, 0);
});

test('fresh score tables use the explicit compound key as their row identity', t => {
  const { sqlite } = openApi(t);
  const table = sqlite.prepare("PRAGMA table_list('scores')").get();
  assert.equal(table.wr, 1);
});

test('legacy databases protect both existing and new scores after idempotent schema application', t => {
  const { sqlite } = openApi(t, `
    CREATE TABLE games (
      id TEXT PRIMARY KEY, admin_hash TEXT NOT NULL, name TEXT NOT NULL,
      max_rounds INTEGER NOT NULL, round INTEGER NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE players (
      id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id),
      name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE
    );
    CREATE TABLE scores (
      player_id TEXT NOT NULL REFERENCES players(id),
      round INTEGER NOT NULL, category INTEGER NOT NULL, value INTEGER NOT NULL,
      extra INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (player_id, round), UNIQUE (player_id, category)
    );
    INSERT INTO games VALUES ('legacy-game', 'hash-a', 'Legacy', 6, 2, 'playing');
    INSERT INTO players VALUES ('legacy-player', 'legacy-game', 'Player', 'hash-b');
    INSERT INTO scores VALUES ('legacy-player', 1, 11, 50, 0, '2026-12-05 12:00:00');
  `);
  assert.equal(sqlite.prepare("PRAGMA table_list('scores')").get().wr, 0);
  const constraints = sqlite.prepare("PRAGMA foreign_key_list('score_commitments')").all();
  assert.deepEqual(constraints.map(key => [key.table, key.from, key.to, key.on_delete]), [
    ['scores', 'player_id', 'player_id', 'RESTRICT'],
    ['scores', 'round', 'round', 'RESTRICT']
  ]);
  const original = sqlite.prepare('SELECT value, created_at FROM scores WHERE round=1').get();
  assert.equal(original.value, 50);
  assert.equal(original.created_at, '2026-12-05 12:00:00');

  const commitments = sqlite.prepare('SELECT round FROM score_commitments ORDER BY round');
  assert.deepEqual(commitments.all().map(row => row.round), [1]);
  sqlite.prepare('INSERT INTO scores (player_id, round, category, value, extra) VALUES (?, 2, 0, 1, 1)')
    .run('legacy-player');
  assert.deepEqual(commitments.all().map(row => row.round), [1, 2]);
  assert.throws(() => sqlite.prepare('UPDATE score_commitments SET round=round').run());
  assert.throws(() => sqlite.prepare('DELETE FROM score_commitments').run());
  sqlite.exec(schema);
  assert.deepEqual(commitments.all().map(row => row.round), [1, 2]);
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
});

test('only Pages and explicitly configured origins can call the browser API', async t => {
  const api = openApi(t);
  for (const origin of [localOrigin, 'https://berlinopotato.github.io']) {
    const options = await api.request('/score', { method: 'OPTIONS', origin });
    assert.equal(options.status, 204);
    assert.equal(options.headers.get('Access-Control-Allow-Origin'), origin);
    assert.match(options.headers.get('Vary'), /Origin/i);
    assert.match(options.headers.get('Access-Control-Allow-Headers'), /Authorization/i);
  }
  const unknown = await api.request('/games', {
    origin: 'https://other.example', body: '{"name":"Table","rounds":6}'
  });
  assert.equal(unknown.status, 403);
  assert.equal(unknown.headers.has('Access-Control-Allow-Origin'), false);
  assert.equal(api.sqlite.prepare('SELECT COUNT(*) AS count FROM games').get().count, 0);
  const publicRead = await api.request('/game?id=missing');
  assert.equal(publicRead.status, 404);
  assert.equal(publicRead.headers.get('Cache-Control'), 'no-store');
  assert.equal(publicRead.headers.get('Referrer-Policy'), 'no-referrer');
});

test('malformed bodies and database outages have distinct, safe responses', async t => {
  const api = openApi(t);
  for (const body of ['{', 'null', '[]']) {
    assert.equal((await api.request('/games', { body })).status, 400);
  }
  const game = await createGame(api);
  api.sqlite.exec('DROP TABLE scores');
  const result = await api.request('/game?id=' + game.id);
  assert.equal(result.status, 503);
  assert.equal(result.data.error.includes('scores'), false);
});
