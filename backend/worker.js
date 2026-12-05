const pagesOrigin = 'https://berlinopotato.github.io';
const idPattern = /^[a-f0-9]{32}$/;
const encoder = new TextEncoder();
const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const token = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

async function hash(secret) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return toHex(new Uint8Array(digest));
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function bearerHash(request, role) {
  const secret = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{32})$/i)?.[1];
  if (!secret) throw new ApiError(403, 'Invalid ' + role + ' link');
  return hash(secret);
}

async function readBody(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, 'Expected a JSON object');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Expected a JSON object');
  }
  return body;
}

function readName(value, optional = false) {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string') throw new ApiError(400, 'Name must be 1–60 characters');
  const name = value.trim();
  if ((!optional && !name) || name.length > 60) {
    throw new ApiError(400, 'Name must be 1–60 characters');
  }
  return name;
}

function readId(value, label) {
  if (typeof value !== 'string' || !idPattern.test(value)) {
    throw new ApiError(400, 'Invalid ' + label + ' ID');
  }
  return value;
}

// Assemble each response from one database snapshot, including token validation.
async function readState(query, filter, ...values) {
  const { results } = await query(`
    SELECT g.id, g.name, g.max_rounds, g.round, g.status,
           p.id AS player_id, p.name AS player_name, s.round AS score_round,
           s.category, s.value, s.extra
    FROM games AS g
    LEFT JOIN players AS p ON p.game_id = g.id
    LEFT JOIN scores AS s ON s.player_id = p.id
    WHERE ${filter}
    ORDER BY p.rowid, s.round
  `, ...values).all();

  if (!results.length) return null;
  const { id, name, max_rounds, round, status } = results[0];
  const players = new Map();
  for (const row of results) {
    if (row.player_id === null) continue;
    if (!players.has(row.player_id)) {
      players.set(row.player_id, { id: row.player_id, name: row.player_name, scores: [] });
    }
    if (row.score_round !== null) {
      players.get(row.player_id).scores.push({
        player_id: row.player_id, round: row.score_round,
        category: row.category, value: row.value, extra: row.extra
      });
    }
  }
  return { game: { id, name, max_rounds, round, status }, players: [...players.values()] };
}

async function adminState(query, id, adminHash) {
  const state = await readState(query, 'g.id = ? AND g.admin_hash = ?', id, adminHash);
  if (!state) throw new ApiError(403, 'Invalid admin link');
  return state;
}

async function playerState(query, playerHash) {
  const state = await readState(query, 'p.token_hash = ?', playerHash);
  if (!state) throw new ApiError(403, 'Invalid player link');
  return { game: state.game, player: state.players[0] };
}

async function createGame(query, body) {
  if (![6, 10, 13].includes(body.rounds)) throw new ApiError(400, 'Invalid rounds');
  const name = readName(body.name);
  const id = token();
  const secret = token();
  await query(
    'INSERT INTO games (id, admin_hash, name, max_rounds) VALUES (?, ?, ?, ?)',
    id, await hash(secret), name, body.rounds
  ).run();
  return { id, secret };
}

async function addPlayer(query, body, adminHash) {
  const gameId = readId(body.id, 'game');
  const name = readName(body.name, true);
  const id = token();
  const secret = token();
  const result = await query(`
    INSERT INTO players (id, game_id, name, token_hash)
    SELECT ?, g.id, ?, ?
    FROM games AS g
    WHERE g.id = ? AND g.admin_hash = ? AND g.status = 'setup'
      AND (SELECT COUNT(*) FROM players AS p WHERE p.game_id = g.id) < 20
  `, id, name, await hash(secret), gameId, adminHash).run();
  if (!result.meta.changes) {
    const { game } = await adminState(query, gameId, adminHash);
    if (game.status !== 'setup') throw new ApiError(409, 'Game already started');
    throw new ApiError(409, 'Game already has 20 players');
  }
  return { id, secret };
}

async function setPlayerName(query, body, playerHash) {
  const name = readName(body.name);
  const result = await query(`
    UPDATE players SET name = ?
    WHERE token_hash = ?
      AND EXISTS (SELECT 1 FROM games AS g WHERE g.id = players.game_id AND g.status = 'setup')
  `, name, playerHash).run();
  const state = await playerState(query, playerHash);
  if (!result.meta.changes) throw new ApiError(409, 'Player names are locked after the game starts');
  return state;
}

async function rotatePlayerToken(query, body, adminHash) {
  const gameId = readId(body.id, 'game');
  const playerId = readId(body.player, 'player');
  const secret = token();
  const result = await query(`
    UPDATE players SET token_hash = ?
    WHERE id = ? AND game_id = ?
      AND EXISTS (SELECT 1 FROM games AS g WHERE g.id = players.game_id AND g.admin_hash = ?)
  `, await hash(secret), playerId, gameId, adminHash).run();
  if (!result.meta.changes) {
    await adminState(query, gameId, adminHash);
    throw new ApiError(404, 'Unknown player');
  }
  return { secret };
}

async function advanceGame(query, body, adminHash) {
  const gameId = readId(body.id, 'game');
  const { round, status } = body;
  if (!Number.isInteger(round) || round < 1 || round > 13 ||
      !['setup', 'playing', 'finished'].includes(status)) {
    throw new ApiError(400, 'Expected the current round and game status');
  }

  const result = await query(`
    UPDATE games
    SET status = CASE WHEN status = 'playing' AND round = max_rounds THEN 'finished' ELSE 'playing' END,
        round = CASE WHEN status = 'playing' AND round < max_rounds THEN round + 1 ELSE round END
    WHERE id = ? AND admin_hash = ? AND round = ? AND status = ?
      AND (
        (status = 'setup'
          AND (SELECT COUNT(*) FROM players AS p WHERE p.game_id = games.id) >= 2
          AND NOT EXISTS (SELECT 1 FROM players AS p WHERE p.game_id = games.id AND p.name = ''))
        OR
        (status = 'playing'
          AND NOT EXISTS (
            SELECT 1 FROM players AS p WHERE p.game_id = games.id
              AND NOT EXISTS (SELECT 1 FROM scores AS s WHERE s.player_id = p.id AND s.round = games.round)
          ))
      )
  `, gameId, adminHash, round, status).run();

  const state = await adminState(query, gameId, adminHash);
  if (result.meta.changes) return state;
  if (state.game.status === 'finished') throw new ApiError(409, 'Game finished');
  if (round !== state.game.round || status !== state.game.status) {
    throw new ApiError(409, 'Round already changed. Refresh before trying again.');
  }
  if (status === 'setup') throw new ApiError(409, 'Start requires at least two players with names');
  throw new ApiError(409, 'Waiting for players to confirm their scores');
}

async function submitScore(query, body, playerHash) {
  const { round, category, value, extra } = body;
  if (!Number.isInteger(round) || round < 1 || round > 13 ||
      !Number.isInteger(category) || category < 0 || category > 12 ||
      !Number.isInteger(value) || value < 0 || value > 50 || ![0, 1].includes(extra)) {
    throw new ApiError(400, 'Invalid score');
  }

  let result;
  try {
    result = await query(`
      INSERT INTO scores (player_id, round, category, value, extra)
      SELECT id, ?, ?, ?, ? FROM players WHERE token_hash = ?
    `, round, category, value, extra, playerHash).run();
  } catch (error) {
    const message = String(error.message);
    if (message.includes('Round closed')) throw new ApiError(409, 'This round is closed');
    if (message.includes('Confirmed score already exists')) {
      throw new ApiError(409, 'This round or category is already confirmed');
    }
    if (message.includes('First Yahtzee must score 50')) {
      throw new ApiError(400, 'An extra Yahtzee requires a prior confirmed Yahtzee of 50');
    }
    if (/Invalid (upper score|dice sum|full house|small straight|large straight|Yahtzee)\b/.test(message)) {
      throw new ApiError(400, 'Invalid value for this score category');
    }
    throw error;
  }
  if (!result.meta.changes) throw new ApiError(403, 'Invalid player link');
  return { ok: true };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowedOrigins = (env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim());
    const headers = {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      'Referrer-Policy': 'no-referrer',
      'Vary': 'Origin'
    };
    const out = (body, status = 200) => Response.json(body, { status, headers });
    if (origin) {
      if (origin !== pagesOrigin && !allowedOrigins.includes(origin)) {
        return out({ error: 'Origin not allowed' }, 403);
      }
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const query = (sql, ...params) => env.DB.prepare(sql).bind(...params);
    const url = new URL(request.url);
    const route = request.method + ' ' + url.pathname;
    try {
      switch (route) {
        case 'GET /game': {
          const id = url.searchParams.get('id');
          const state = idPattern.test(id) && await readState(query, 'g.id = ?', id);
          if (!state) throw new ApiError(404, 'Game not found');
          return out(state);
        }
        case 'GET /admin':
          return out(await adminState(query, url.searchParams.get('id'), await bearerHash(request, 'admin')));
        case 'GET /play':
          return out(await playerState(query, await bearerHash(request, 'player')));
        case 'POST /games':
          return out(await createGame(query, await readBody(request)), 201);
        case 'POST /players':
          return out(await addPlayer(query, await readBody(request), await bearerHash(request, 'admin')), 201);
        case 'POST /rotate':
          return out(await rotatePlayerToken(query, await readBody(request), await bearerHash(request, 'admin')));
        case 'POST /advance':
          return out(await advanceGame(query, await readBody(request), await bearerHash(request, 'admin')));
        case 'POST /name':
          return out(await setPlayerName(query, await readBody(request), await bearerHash(request, 'player')));
        case 'POST /score':
          return out(await submitScore(query, await readBody(request), await bearerHash(request, 'player')));
        default:
          return out({ error: 'Not found' }, 404);
      }
    } catch (error) {
      if (error instanceof ApiError) return out({ error: error.message }, error.status);
      return out({ error: 'Game data is temporarily unavailable. Try again.' }, 503);
    }
  }
};
