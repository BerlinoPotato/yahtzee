import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { adminIdentity, database } from '../tests/live.mjs';
import { transition } from './turn-engine.mjs';

const local = 'http://127.0.0.1';
const api = local + ':' + Number(process.env.YAHTZEE_TEST_ONLINE_PORT ?? 8790);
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

function success(result) {
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}

test('opening roll races commit once and the watcher advances without client commands', async () => {
  const health = await (await fetch(api+'/health')).json();
  assert.equal(health.openingRollSupported,true);
  const [host,a,b] = await Promise.all([adminIdentity(),login(),login()]);
  const gameId = id();
  const action = (actor,version,action,fields) => post('actions',actor,{gameId,version,requestId:id(),action,...fields});
  const create = success(await action(host,undefined,'create',{name:'Draw',rounds:1,openingRoll:true,rollDurationMs:1000}));
  assert.equal(create.openingRollSupported,true);
  try {
    success(await action(host,1,'add',{name:'A',playerUid:a.uid}));
    success(await action(host,2,'add',{name:'B',playerUid:b.uid}));
    const start = success(await action(host,3,'start')).public;
    assert.equal(start.status,'opening');
    const race = await Promise.all([a,b].map(actor=>action(actor,start.version,'opening-roll')));
    assert.deepEqual(race.map(item=>item.status).sort(),[200,409]);
    const first = race.find(item=>item.status===200).data.public;
    assert.equal(first.opening.rolls.length,1);
    const remaining = race[0].status===200 ? b : a;
    await delay(1050);
    const latest = success(await post('session',remaining,{gameId})).public;
    assert.deepEqual(latest.opening,first.opening);
    const last = success(await action(remaining,latest.version,'opening-roll')).public;
    assert.equal(last.opening.resolvesAt,last.opening.settlesAt+1800);
    const [high,low] = last.opening.rolls.sort((x,y)=>y.face-x.face);
    await delay(3000);
    const result = success(await post('session',a,{gameId})).public;
    if (high.face === low.face) assert.equal(result.opening.attempt,2);
    else assert.equal(result.turn.slot,high.slot);
    assert.deepEqual(result.turnOrder,['0','1']);
  } finally {
    success(await post('delete',host,{gameId}));
  }
});

test('approved admins can re-share the current private invitation across accounts', async () => {
  const [first,second,player,next] = await Promise.all([adminIdentity(),adminIdentity(),login(),login()]);
  const gameId = id(), seed = id(), replacement = id();
  let state = success(await post('actions',first,{gameId,requestId:id(),action:'create',name:'Invitation',rounds:1})).public;
  const change = async (action,fields) => {
    const result = success(await post('actions',first,{gameId,requestId:id(),version:state.version,action,...fields}));
    state = result.public;
    assert.equal(JSON.stringify(result).includes(seed),false);
    assert.equal(JSON.stringify(result).includes(replacement),false);
  };
  const read = actor => post('invite',actor,{gameId,slot:'0'});
  await change('add',{playerUid:player.uid,name:'Guest',inviteSeed:seed});
  assert.ok(success(await read(second)).seed === seed);
  assert.equal((await read(null)).status,401);
  assert.equal((await read(player)).status,403);
  assert.equal(JSON.stringify(success(await post('session',second,{gameId}))).includes(seed),false);
  await database('/onlineGames/'+gameId+'/invites',{account:player,denied:true});
  await database('/onlineGames/'+gameId+'/invites',{account:second,denied:true});
  await change('rotate',{playerUid:next.uid,slot:'0',inviteSeed:replacement});
  assert.ok(success(await read(second)).seed === replacement);
  assert.equal((await post('session',player,{gameId})).status,403);
  const removed = await fetch(local+':9000/adminEmails/'+encodeURIComponent(second.email.replaceAll('.',','))+
    '.json?ns='+namespace,{method:'DELETE',headers:{Authorization:'Bearer owner'}});
  assert.equal(removed.status,200);
  assert.equal((await read(second)).status,403);
  success(await post('delete',first,{gameId}));
  assert.equal((await read(first)).status,404);
});

test('trusted HTTP requests enforce Firebase roles and settle concurrent receipts in RTDB', async () => {
  const [host, first, second, replacement] = await Promise.all([adminIdentity(), login(), login(), login()]);
  const gameId = id();
  const preflight = await fetch(api + '/online/actions', { method: 'OPTIONS', headers: { Origin: front } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), front);
  assert.equal((await fetch(api + '/online/actions', { method: 'OPTIONS', headers: { Origin: 'https://else.example' } })).status, 403);
  assert.equal((await post('session', null, { gameId })).status, 401);
  const create = { gameId, requestId: id(), action: 'create', name: 'Online fixture', rounds: 6, timerSeconds: 0, rollDurationMs: 10000 };
  assert.equal((await post('actions', first, create)).status,403);
  let state = success(await post('actions', host, create)).public;
  assert.ok(state.createdAt > 0);
  const admin2 = await adminIdentity();
  assert.equal(success(await post('session',admin2,{gameId})).role,'admin');
  assert.ok(success(await post('list',admin2,{})).some(row => row.id === gameId && row.createdAt === state.createdAt));
  assert.equal((await post('list',first,{})).status,403);
  assert.equal((await post('delete',first,{gameId})).status,403);
  const publicPath = '/onlineGames/' + gameId + '/public';
  await database(publicPath,{denied:true});
  await database(publicPath,{account:first,denied:true});
  assert.equal((await database(publicPath,{account:admin2})).id,gameId);
  assert.equal(state.settings.rollDurationMs, 900);
  assert.equal(state.ruleset, 'column13');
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
  assert.equal(state.turn.id, '1:1:0');
  assert.equal((await post('actions', first, command('profile', {slot:'1', name:'Forbidden'}))).status, 403);
  const turnBeforeProfile = structuredClone(state.turn);
  await move(second, 'profile', {slot:'1', name:'New second name'});
  assert.deepEqual(state.turn, turnBeforeProfile);
  const reconnected = success(await post('session', first, {gameId}));
  assert.equal(reconnected.profiles, true);
  assert.equal(reconnected.public.players[1].name, 'New second name');
  assert.equal((await post('actions', second, command('roll'))).status, 403);
  const roll = command('roll', { dice: [6, 6, 6, 6, 6] });
  const replies = await Promise.all([post('actions', first, roll), post('actions', first, roll)]);
  const [committed, replayed] = replies.map(success);
  assert.deepEqual(committed.public.turn.dice, replayed.public.turn.dice);
  assert.equal(committed.public.turn.rolls, 1);
  assert.equal(committed.public.event.durationMs, 900);
  assert.equal(committed.public.turn.settlesAt - committed.public.event.at, 900);
  state = committed.public;
  await delay(Math.max(state.turn.settlesAt - Date.now(), 0) + 25);
  await move(first, 'hold', { index: 0, held: true });
  assert.equal(state.turn.held[0], true);
  await move(first, 'select', { category: 12 });
  const confirm = command('confirm', { value: 999, extra: 1 });
  const rival = { ...confirm, requestId: id() };
  const results = await Promise.all([post('actions', first, confirm), post('actions', first, rival)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  state = (await database(publicPath,{account:first}));
  const score = Object.values(state.players[0].scores)[0];
  assert.equal(score.value, state.events.findLast(event => event.type === 'roll').dice.reduce((sum, face) => sum + face, 0));
  assert.equal(score.extra, 0);
  assert.equal(state.turn.slot, '1');
  assert.equal(state.turn.id, '1:1:1');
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
  await database(publicPath,{account:second,denied:true});
  assert.equal(success(await post('session', replacement, { gameId })).slot, '1');
  await move(replacement, 'roll');
  const missingFace = [1, 2, 3, 4, 5, 6].find(face => !state.turn.dice.includes(face));
  await delay(Math.max(state.turn.settlesAt - Date.now(), 0) + 25);
  await move(replacement, 'select', { category: missingFace - 1 });
  await move(replacement, 'confirm');
  const published = await database(publicPath,{account:first});
  assert.equal(published.round, 1);
  assert.equal(published.turn.id, '1:2:0');
  assert.equal(published.players[1].scores[0].ordinal, 1);
  assert.equal(published.players[1].scores[0].value, 0);
  assert.equal(published.players[1].scores[0].crossed, true);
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
      version: record?.public.version, action, ...fields }, context,true).record;
  }
  seed('create', { name: 'Expired turn fixture', rounds: 6, timerSeconds: 30, timeoutPolicy: 'auto' });
  seed('add', { name: 'First', playerUid: 'test-timer-first' });
  seed('add', { name: 'Second', playerUid: 'test-timer-second' });
  seed('start');
  await getDatabase(app).ref('onlineGames/' + gameId).set(record);
  let snapshot;
  for (let attempt = 0; attempt < 40; attempt++) {
    snapshot = (await getDatabase(app).ref('onlineGames/' + gameId + '/public').get()).val();
    if (snapshot?.turn?.slot === '1') break;
    await delay(100);
  }
  assert.equal(snapshot.turn.slot, '1');
  assert.equal(snapshot.turn.id, '1:1:1');
  assert.equal(snapshot.players[0].scores[0].ordinal, 1);
  assert.equal(Object.values(snapshot.players[0].scores).length, 1);
  assert.equal(snapshot.events.filter(event => event.type === 'timer-expired').length, 1);
  assert.equal(snapshot.events.filter(event => event.type === 'turn-completed').length, 1);
});


test('only current allowlisted administrators delete games at any age', async t => {
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
  const app = initializeApp({projectId:project,databaseURL:'https://' + namespace + '.firebaseio.com'},id());
  t.after(() => deleteApp(app));
  const db = getDatabase(app);
  const [admin,oldHost,outsider] = await Promise.all([adminIdentity(), login(), adminIdentity(undefined,false)]);
  const gameId = id();
  const now = Date.now() - 73 * 60 * 60 * 1000;
  const record = transition(null, oldHost.uid, {gameId,requestId:id(),action:'create',name:'Legacy fixture',rounds:6},
    {now,dice:[]}, true).record;
  delete record.public.createdAt;
  const game = db.ref('onlineGames/' + gameId);
  await game.set(record);
  for (const actor of [oldHost,outsider]) {
    assert.equal((await post('session',actor,{gameId})).status,403);
    assert.equal((await post('delete',actor,{gameId})).status,403);
    assert.equal((await post('list',actor,{})).status,403);
    await database('/onlineGames/' + gameId + '/public',{account:actor,denied:true});
  }
  let row = success(await post('list',admin,{})).find(entry => entry.id === gameId);
  assert.deepEqual(row,{id:gameId,name:'Legacy fixture',createdAt:now});
  await game.child('public/events').remove();
  const observed = Date.now();
  row = success(await post('list',admin,{})).find(entry => entry.id === gameId);
  assert.ok(row.createdAt >= observed);
  const allow = db.ref('adminEmails/' + admin.email.replaceAll('.',','));
  await allow.remove();
  assert.equal((await post('delete',admin,{gameId})).status,403);
  await allow.set(true);
  assert.equal(success(await post('delete',admin,{gameId})).deleted,true);
  assert.equal((await game.child('public').get()).exists(),false);
});

test('replaying creation after deletion cannot reopen an Online game or its invitations', async t => {
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
  const app = initializeApp({projectId:project,databaseURL:'https://' + namespace + '.firebaseio.com'},id());
  t.after(() => deleteApp(app));
  const db = getDatabase(app);
  const [admin,player] = await Promise.all([adminIdentity(),login()]);
  const gameId = id();
  const game = db.ref('onlineGames/' + gameId);
  const create = {gameId, requestId:id(), action:'create', name:'Delayed receipt fixture', rounds:6};
  const {version} = success(await post('actions',admin,create)).public;
  success(await post('actions',admin,{gameId,requestId:id(),version,action:'add',name:'Player',playerUid:player.uid}));
  success(await post('delete',admin,{gameId}));
  assert.equal((await post('actions',admin,create)).status,404);
  assert.equal((await post('session',player,{gameId})).status,404);
  assert.equal((await post('session',admin,{gameId})).status,404);
  assert.ok(!success(await post('list',admin,{})).some(row => row.id === gameId));
  assert.deepEqual((await game.get()).val(),{deleted:true});
  await database('/onlineGames/' + gameId + '/public',{account:player,denied:true});
});

test('concurrent arrivals and duplicate tabs only advance once, with a fresh timer',async t=>{
  process.env.FIREBASE_DATABASE_EMULATOR_HOST='127.0.0.1:9000';
  const app=initializeApp({projectId:project,databaseURL:'https://'+namespace+'.firebaseio.com'},id());
  t.after(()=>deleteApp(app));
  const [host,a,b]=await Promise.all([adminIdentity(),login(),login()]);
  const gameId=id(), ref=getDatabase(app).ref('onlineGames/'+gameId);
  const send=(user,action,fields={})=>post('actions',user,{gameId,requestId:id(),action,...fields});
  let game=success(await send(host,'create',{name:'Concurrent seats',rounds:2})).public;
  for (const [name,user] of [['Mali',a],['Ben',b]]) {
    game=success(await send(host,'add',{name,playerUid:user.uid,version:game.version})).public;
  }
  assert.equal(success(await post('session',a,{gameId})).autoReadySupported,true);
  const version=game.version;
  const enter=(user,round)=>send(user,'ready',{version,round,readyRounds:true});
  const arrivals=await Promise.all([enter(a,0),enter(a,0),enter(b,0)]);
  for(const reply of arrivals) assert.equal(success(reply).public.readyRounds,undefined);
  assert.equal((await ref.child('public/version').get()).val(),version+2);
  game=success(await send(host,'start',{version})).public;
  assert.equal(game.readySeats,undefined);
  await ref.update({'public/status':'intermission','public/turn':null,nextDeadlineAt:0});
  const before=Date.now();
  const results=await Promise.all([enter(a,1),enter(b,1),enter(a,1)]);
  assert.ok(results.every(r=>[200,409].includes(r.status)));
  const saved=(await ref.get()).val();
  assert.equal(saved.public.version,game.version+2);
  assert.equal(saved.public.round,2);
  assert.equal(saved.public.status,'playing');
  assert.equal(saved.public.readySeats,undefined);
  assert.ok(saved.public.turn.startedAt>=before);
  assert.equal(saved.public.turn.deadlineAt,saved.nextDeadlineAt);
});
