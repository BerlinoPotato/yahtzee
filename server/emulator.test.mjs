import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { transition } from './turn-engine.mjs';

const local = 'http://127.0.0.1';
const api = local + ':8790';
const project = 'demo-yahtzee';
const namespace = project + '-default-rtdb';
const front = local + ':4174';
const id = () => randomBytes(16).toString('hex');
const json = { 'Content-Type': 'application/json' };

async function login() {
  const reply = await fetch(local + ':9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator', {
    method: 'POST', headers: json, body: JSON.stringify({ returnSecureToken: true })
  });
  assert.equal(reply.status, 200);
  const { localId: uid, idToken: token } = await reply.json();
  return { uid, token };
}

async function post(path, actor, body) {
  const headers = { ...json, Origin: front };
  if (actor) headers.Authorization = 'Bearer ' + actor.token;
  const reply = await fetch(api + '/online/' + path, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
  });
  return { status: reply.status, data: await reply.json() };
}

async function readPublic(gameId) {
  const response = await fetch(local + ':9000/onlineGames/' + gameId + '/public.json?ns=' + namespace);
  assert.equal(response.status, 200);
  return response.json();
}

function success(result) {
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}

test('trusted HTTP requests enforce Firebase roles and settle concurrent receipts in RTDB', async () => {
  const [host, first, second, replacement] = await Promise.all(Array.from({ length: 4 }, login));
  const gameId = id();
  const preflight = await fetch(api + '/online/actions', { method: 'OPTIONS', headers: { Origin: front } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), front);
  assert.equal((await fetch(api + '/online/actions', { method: 'OPTIONS', headers: { Origin: 'https://else.example' } })).status, 403);
  assert.equal((await post('session', null, { gameId })).status, 401);
  const create = { gameId, requestId: id(), action: 'create', name: 'Online fixture', rounds: 6, timerSeconds: 0 };
  let state = success(await post('actions', host, create)).public;
  assert.equal(success(await post('actions', host, create)).public.version, state.version);
  const command = (action, fields = {}) => ({
    gameId, requestId: id(), version: state.version, turnId: state.turn?.id, action, ...fields
  });
  async function move(actor, action, fields) {
    const result = success(await post('actions', actor, command(action, fields)));
    state = result.public;
    return result;
  }
  assert.equal((await post('session', first, { gameId })).status, 403);
  assert.equal((await move(host, 'add', { playerUid: first.uid, name: 'First' })).slot, '0');
  assert.equal((await move(host, 'add', { playerUid: second.uid, name: 'Second' })).slot, '1');
  await move(host, 'start');
  assert.equal((await post('actions', second, command('roll'))).status, 403);
  const roll = command('roll', { dice: [6, 6, 6, 6, 6] });
  const replies = await Promise.all([post('actions', first, roll), post('actions', first, roll)]);
  const [committed, replayed] = replies.map(success);
  assert.deepEqual(committed.public.turn.dice, replayed.public.turn.dice);
  assert.equal(committed.public.turn.rolls, 1);
  state = committed.public;
  await delay(Math.max(state.turn.settlesAt - Date.now(), 0) + 25);
  await move(first, 'hold', { index: 0, held: true });
  assert.equal(state.turn.held[0], true);
  await move(first, 'select', { category: 12 });
  const confirm = command('confirm', { value: 999, extra: 1 });
  const rival = { ...confirm, requestId: id() };
  const results = await Promise.all([post('actions', first, confirm), post('actions', first, rival)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  state = (await readPublic(gameId));
  const score = Object.values(state.players[0].scores)[0];
  assert.equal(score.value, state.events.findLast(event => event.type === 'roll').dice.reduce((sum, face) => sum + face, 0));
  assert.equal(score.extra, 0);
  assert.equal(state.turn.slot, '1');
  assert.equal(Object.hasOwn(state, 'hostUid'), false);
  const privateUrl = local + ':9000/onlineGames/' + gameId + '.json?ns=' + namespace;
  assert.ok([401, 403].includes((await fetch(privateUrl)).status));
  const editUrl = new URL(privateUrl.replace('.json', '/public/name.json'));
  editUrl.searchParams.set('auth', host.token);
  assert.ok([401, 403].includes((await fetch(editUrl, {
    method: 'PUT', headers: json, body: JSON.stringify('Unauthorized raw edit')
  })).status));
  await move(host, 'rotate', { slot: '1', playerUid: replacement.uid });
  assert.equal((await post('session', second, { gameId })).status, 403);
  assert.equal(success(await post('session', replacement, { gameId })).slot, '1');
});

test('persisted overdue turn resolves autonomously without a session or an action', async t => {
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
  const app = initializeApp({ projectId: project, databaseURL: 'https://' + namespace + '.firebaseio.com' }, id());
  t.after(() => deleteApp(app));
  const gameId = id();
  const context = { now: Date.now() - 35000, dice: [1, 2, 3, 4, 5] };
  let record = null;
  function seed(action, fields) {
    record = transition(record, 'test-timer-host', { gameId, requestId: id(),
      version: record?.public.version, action, ...fields }, context).record;
  }
  seed('create', { name: 'Expired turn fixture', rounds: 6, timerSeconds: 30, timeoutPolicy: 'auto' });
  seed('add', { name: 'First', playerUid: 'test-timer-first' });
  seed('add', { name: 'Second', playerUid: 'test-timer-second' });
  seed('start');
  await getDatabase(app).ref('onlineGames/' + gameId).set(record);
  let snapshot;
  for (let attempt = 0; attempt < 40; attempt++) {
    snapshot = await readPublic(gameId);
    if (snapshot?.turn?.slot === '1') break;
    await delay(100);
  }
  assert.equal(snapshot.turn.slot, '1');
  assert.equal(Object.values(snapshot.players[0].scores).length, 1);
  assert.equal(snapshot.events.filter(event => event.type === 'timer-expired').length, 1);
  assert.equal(snapshot.events.filter(event => event.type === 'turn-completed').length, 1);
});
