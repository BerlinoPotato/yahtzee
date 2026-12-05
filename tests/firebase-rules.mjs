import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

const project = 'demo-yahtzee';
const namespace = project + '-default-rtdb';
const authOrigin = 'http://127.0.0.1:9099';
const databaseOrigin = 'http://127.0.0.1:9000';
const jsonHeaders = { 'Content-Type': 'application/json' };
const randomId = () => randomBytes(16).toString('hex');

async function identity() {
  const response = await fetch(authOrigin + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ returnSecureToken: true })
  });
  assert.equal(response.status, 200, 'create a test identity in Auth emulator');
  const { idToken, localId } = await response.json();
  return { token: idToken, uid: localId };
}

async function database(path, actor, method = 'GET', value) {
  const url = new URL('/' + path + '.json', databaseOrigin);
  url.searchParams.set('ns', namespace);
  if (actor) url.searchParams.set('auth', actor.token);
  const response = await fetch(url, {
    method,
    headers: jsonHeaders,
    body: value === undefined ? undefined : JSON.stringify(value)
  });
  return { status: response.status, value: await response.json() };
}

function allowed(result) {
  assert.equal(result.status, 200);
  return result.value;
}

function denied(result) {
  assert.ok([401, 403].includes(result.status), 'expected denial, got HTTP ' + result.status);
}

function gameFixture() {
  const id = randomId();
  return { id, path: 'games/' + id, meta: { name: 'Table', max_rounds: 6, round: 1, status: 'setup' } };
}

function create(host, game) {
  return database('', host, 'PATCH', {
    ['hosts/' + game.id]: host.uid,
    [game.path + '/meta']: game.meta
  });
}

function issue(host, game, slot, player, name) {
  const patch = {
    ['owners/' + game.id + '/' + slot]: player.uid,
    ['links/' + player.uid]: { game: game.id, slot }
  };
  if (name !== undefined) patch[game.path + '/players/' + slot + '/name'] = name;
  return database('', host, 'PATCH', patch);
}

function advance(host, game, status, round) {
  return database(game.path + '/meta', host, 'PUT', { ...game.meta, status, round });
}

function confirm(actor, game, slot, round, category, value, extra = 0) {
  return database(game.path + '/players/' + slot + '/scores/' + round, actor, 'PUT', { category, value, extra });
}

test('game creation is atomic and only the exact public game can be read anonymously', async () => {
  const [host, stranger] = await Promise.all([identity(), identity()]);
  const game = gameFixture();
  denied(await database('hosts/' + game.id, host, 'PUT', host.uid));
  denied(await database(game.path + '/meta', host, 'PUT', game.meta));
  allowed(await create(host, game));
  assert.deepEqual(allowed(await database(game.path)), { meta: game.meta });
  assert.equal(allowed(await database('hosts/' + game.id, host)), host.uid);
  denied(await database('hosts/' + game.id, stranger));
  denied(await database('hosts/' + game.id));
  denied(await database('games'));
  denied(await database('hosts', host));
  denied(await database('', host));
  denied(await database('other/' + game.id, host, 'PUT', true));
  denied(await database('hosts/' + game.id, stranger, 'PUT', stranger.uid));
  denied(await database(game.path + '/meta', host, 'DELETE'));
});

test('only the host can issue contiguous slots and only their current owners can finish naming', async () => {
  const [host, first, second, third] = await Promise.all([identity(), identity(), identity(), identity()]);
  const game = gameFixture();
  allowed(await create(host, game));
  denied(await issue(first, game, '0', first, 'First'));
  denied(await issue(host, game, '0', host, 'Host'));
  denied(await issue(host, game, '0', first));
  denied(await issue(host, game, '1', first, 'First'));
  allowed(await issue(host, game, '0', first, 'First'));
  denied(await advance(host, game, 'playing', 1));
  allowed(await issue(host, game, '1', second, ''));
  denied(await advance(host, game, 'playing', 1));
  denied(await issue(host, game, '1', third, 'Overwritten'));
  denied(await issue(host, game, '20', third, 'Outside roster'));
  denied(await database(game.path + '/players/1/name', host, 'PUT', 'Forced'));
  denied(await database(game.path + '/players/1/name', first, 'PUT', 'Forced'));
  denied(await database(game.path + '/players/1/name', second, 'PUT', '   '));
  denied(await database(game.path + '/players/1/name', second, 'PUT', '\t \n\r'));
  allowed(await database(game.path + '/players/1/name', second, 'PUT', '<b>Second</b>'));
  denied(await advance(first, game, 'playing', 1));
  allowed(await advance(host, game, 'playing', 1));
  denied(await issue(host, game, '2', third, 'Late'));
  denied(await database(game.path + '/players/1/name', second, 'PUT', 'Changed'));
  const snapshot = allowed(await database(game.path));
  assert.deepEqual(snapshot.players.map(player => player.name), ['First', '<b>Second</b>']);
});

test('rotation revokes lookup and writes immediately while keeping the public roster unchanged', async () => {
  const [host, first, second, replacement] = await Promise.all([identity(), identity(), identity(), identity()]);
  const game = gameFixture();
  allowed(await create(host, game));
  allowed(await issue(host, game, '0', first, 'First'));
  allowed(await issue(host, game, '1', second, 'Second'));
  allowed(await advance(host, game, 'playing', 1));
  assert.deepEqual(allowed(await database('links/' + first.uid, first)), { game: game.id, slot: '0' });
  denied(await database('links/' + first.uid));
  denied(await database('links/' + first.uid, second));
  const oldGame = allowed(await database(game.path));
  allowed(await issue(host, game, '0', replacement));
  assert.deepEqual(allowed(await database(game.path)), oldGame);
  denied(await issue(host, game, '0', first));
  denied(await database('links/' + first.uid, first));
  denied(await confirm(first, game, '0', 1, 0, 5));
  assert.deepEqual(allowed(await database('links/' + replacement.uid, replacement)), { game: game.id, slot: '0' });
  assert.equal(allowed(await database('owners/' + game.id + '/0', host)), replacement.uid);
  assert.equal(allowed(await database('owners/' + game.id + '/0', replacement)), replacement.uid);
  denied(await database('owners/' + game.id + '/0', first));
  denied(await database('owners/' + game.id + '/1', replacement));
  denied(await confirm(replacement, game, '1', 1, 0, 5));
  allowed(await confirm(replacement, game, '0', 1, 0, 5));
});

test('score confirmation and advancement enforce the game rules even for concurrent writes', async () => {
  const [host, first, second] = await Promise.all([identity(), identity(), identity()]);
  const game = gameFixture();
  allowed(await create(host, game));
  allowed(await issue(host, game, '0', first, 'First'));
  allowed(await issue(host, game, '1', second, 'Second'));
  denied(await confirm(first, game, '0', 1, 0, 0));
  allowed(await advance(host, game, 'playing', 1));
  denied(await confirm(host, game, '0', 1, 0, 0));
  denied(await confirm(first, game, '0', 2, 0, 0));
  denied(await confirm(first, game, '0', 1, 13, 0));
  denied(await confirm(first, game, '0', 1, 0, 1.5));
  denied(await confirm(first, game, '0', 1, 1, 3));
  denied(await confirm(first, game, '0', 1, 8, 24));
  denied(await confirm(first, game, '0', 1, 11, 50, 1));
  const simultaneous = await Promise.all([
    confirm(first, game, '0', 1, 11, 50),
    confirm(first, game, '0', 1, 11, 50)
  ]);
  assert.equal(simultaneous.filter(result => result.status === 200).length, 1);
  for (const rejected of simultaneous.filter(result => result.status !== 200)) denied(rejected);
  denied(await database(game.path + '/players/0/scores/1/value', first, 'PUT', 0));
  denied(await database(game.path + '/players/0/scores/1', first, 'DELETE'));
  denied(await database(game.path + '/players/0/scores/1', host, 'DELETE'));
  denied(await database(game.path + '/players/0', host, 'DELETE'));
  denied(await advance(host, game, 'playing', 2));
  allowed(await confirm(second, game, '1', 1, 11, 0));
  for (let round = 2; round <= 6; round++) {
    allowed(await advance(host, game, 'playing', round));
    denied(await advance(host, game, 'playing', round));
    denied(await confirm(first, game, '0', round - 1, 0, 0));
    denied(await confirm(first, game, '0', round, 11, 50));
    denied(await confirm(second, game, '1', round, round - 2, 0, 1));
    allowed(await confirm(first, game, '0', round, round - 2, round - 1, 1));
    allowed(await confirm(second, game, '1', round, round - 2, 0));
  }
  denied(await advance(host, game, 'playing', 7));
  allowed(await advance(host, game, 'finished', 6));
  denied(await advance(host, game, 'playing', 6));
  denied(await confirm(second, game, '1', 6, 12, 5));
});
test('Online snapshots are public by game ID and all direct client mutations are denied', async () => {
  const id = randomId();
  const player = await identity();
  const path = 'onlineGames/' + id;
  allowed(await database(path + '/public', null));
  denied(await database('onlineGames', null));
  denied(await database(path, player));
  denied(await database(path + '/public/version', player, 'PUT', 2));
  denied(await database(path + '/private', player));
});
