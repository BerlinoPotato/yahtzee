import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { adminIdentity, seedLegacyRoom } from './live.mjs';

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

async function admin(email) {
  const actor = await adminIdentity(email);
  return { ...actor, uid: actor.id };
}
const serverStamp = { '.sv': 'timestamp' };
function gameFixture() {
  const id = randomId();
  return { id, path: 'games/' + id, meta: { name: 'Table', max_rounds: 6, round: 1, status: 'setup' } };
}

async function setFixture(path, body) {
  const response = await fetch(databaseOrigin + '/' + path + '.json?ns=' + namespace, {
    method: 'PUT', headers: { ...jsonHeaders, Authorization: 'Bearer owner' }, body: JSON.stringify(body)
  });
  assert.equal(response.status, 200, 'set emulator fixture');
}

function create(host, game) {
  return database('', host, 'PATCH', {
    ['hosts/' + game.id]: host.uid,
    [game.path + '/createdAt']: serverStamp,
    [game.path + '/meta']: game.meta
  });
}

test('Physical creation enforces integer game lengths from one to fifty', async () => {
  const host = await admin();
  for (const rounds of [1, 5, 13, 37, 50, 0, 51, 1.5, '5']) {
    const game = gameFixture();
    Object.assign(game.meta, {ruleset:'column13', max_rounds:rounds});
    const result = await create(host, game);
    if (Number.isInteger(rounds) && rounds >= 1 && rounds <= 50) allowed(result);
    else denied(result);
  }
});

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

test('anonymous viewers and ordinary users cannot access the game or become administrators', async () => {
  const stranger = await identity();
  const game = gameFixture();
  game.meta.ruleset = 'column13';
  denied(await database(game.path));
  denied(await create(stranger, game));
  denied(await database('adminEmails', stranger));
  denied(await database('adminEmails/self', stranger, 'PUT', true));
});

test('approved admins can create and share games but cannot backdate creation', async () => {
  const [host, stranger] = await Promise.all([admin(), identity()]);
  const game = gameFixture();
  denied(await database('hosts/' + game.id, host, 'PUT', host.uid));
  denied(await database(game.path + '/meta', host, 'PUT', game.meta));
  denied(await create(host,game));
  game.meta.ruleset = 'column13';
  allowed(await create(host,game));
  const second = await admin('alternate-admin@example.invalid');
  const stored = allowed(await database(game.path, second));
  assert.deepEqual(stored.meta, game.meta);
  assert.ok(Math.abs(stored.createdAt - Date.now()) < 60000);
  denied(await database(game.path + '/createdAt', host, 'PUT', 1));
  denied(await database(game.path + '/createdAt', host, 'DELETE'));
  denied(await database(game.path, host, 'DELETE'));
  assert.ok(allowed(await database('games', second))[game.id]);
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

test('admins issue contiguous slots and share profile editing with each current owner', async () => {
  const [host, first, second, third] = await Promise.all([admin(), identity(), identity(), identity()]);
  const game = gameFixture();
  await seedLegacyRoom(game.id,host.uid,game.meta);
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
  allowed(await database(game.path + '/players/1/name', host, 'PUT', 'Host choice'));
  denied(await database(game.path + '/players/1/name', first, 'PUT', 'Forced'));
  denied(await database(game.path + '/players/1/name', second, 'PUT', '   '));
  denied(await database(game.path + '/players/1/name', second, 'PUT', '\t \n\r'));
  allowed(await database(game.path + '/players/1/name', second, 'PUT', '<b>Second</b>'));
  denied(await advance(first, game, 'playing', 1));
  allowed(await advance(host, game, 'playing', 1));
  denied(await issue(host, game, '2', third, 'Late'));
  allowed(await database(game.path + '/players/1/name', second, 'PUT', 'Changed'));
  const avatarPath = game.path + '/players/1/avatar';
  const avatar = 'data:image/jpeg;base64,/9j/2Q==';
  allowed(await database(avatarPath, second, 'PUT', avatar));
  denied(await database(avatarPath, first, 'DELETE'));
  denied(await database(avatarPath, third, 'PUT', avatar));
  denied(await database(avatarPath, second, 'PUT', 'https://example.test/picture.jpg'));
  denied(await database(game.path + '/players/1', second, 'PATCH', {
    name:'Partial change', avatar:'data:image/svg+xml;base64,AAAA'
  }));
  assert.equal(allowed(await database(avatarPath, second)), avatar);
  denied(await database(avatarPath, second, 'PUT', 'data:image/jpeg;base64,/9j/' + 'A'.repeat(16384)));
  allowed(await database(avatarPath, host, 'DELETE'));
  denied(await database(game.path + '/players/2/avatar', host, 'PUT', avatar));
  const snapshot = allowed(await database(game.path,host));
  assert.deepEqual(snapshot.players.map(player => player.name), ['First', 'Changed']);
});

test('rotation revokes lookup and writes immediately while preserving the roster', async () => {
  const [host, first, second, replacement] = await Promise.all([admin(), identity(), identity(), identity()]);
  const game = gameFixture();
  await seedLegacyRoom(game.id,host.uid,game.meta);
  allowed(await issue(host, game, '0', first, 'First'));
  allowed(await issue(host, game, '1', second, 'Second'));
  allowed(await advance(host, game, 'playing', 1));
  assert.deepEqual(allowed(await database('links/' + first.uid, first)), { game: game.id, slot: '0' });
  denied(await database('links/' + first.uid));
  denied(await database('links/' + first.uid, second));
  const oldGame = allowed(await database(game.path,host));
  allowed(await database(game.path + '/meta', first));
  allowed(await database(game.path + '/players/0', first));
  denied(await database(game.path + '/players/1', first));
  allowed(await issue(host, game, '0', replacement));
  assert.deepEqual(allowed(await database(game.path,host)), oldGame);
  denied(await issue(host, game, '0', first));
  denied(await database('links/' + first.uid, first));
  denied(await database(game.path, first));
  denied(await database(game.path + '/meta', first));
  denied(await confirm(first, game, '0', 1, 0, 5));
  denied(await database(game.path + '/players/0/name', first, 'PUT', 'Old link'));
  assert.deepEqual(allowed(await database('links/' + replacement.uid, replacement)), { game: game.id, slot: '0' });
  assert.equal(allowed(await database('owners/' + game.id + '/0', host)), replacement.uid);
  assert.equal(allowed(await database('owners/' + game.id + '/0', replacement)), replacement.uid);
  denied(await database('owners/' + game.id + '/0', first));
  denied(await database('owners/' + game.id + '/1', replacement));
  denied(await confirm(replacement, game, '1', 1, 0, 5));
  allowed(await confirm(replacement, game, '0', 1, 0, 5));
});

test('legacy timestamps are server assigned and deletion atomically removes game, bindings and invitations', async () => {
  const [host, otherAdmin, stranger, first, current] = await Promise.all([admin(), admin(), identity(), identity(), identity()]);
  const game = gameFixture();
  await seedLegacyRoom(game.id, host.uid, game.meta);
  allowed(await issue(otherAdmin, game, '0', first, 'Player'));
  allowed(await issue(otherAdmin, game, '0', current));
  const removal = { ['retiredPhysical/' + game.id]: true, [game.path]: null, ['hosts/' + game.id]: null, ['owners/' + game.id]: null,
    ['links/' + first.uid]: null, ['links/' + current.uid]: null };
  const timestamp = game.path + '/createdAt';
  denied(await database(timestamp, otherAdmin, 'PUT', Date.now() - 259200001));
  denied(await database(timestamp, current, 'PUT', serverStamp));
  allowed(await database(timestamp, otherAdmin, 'PUT', serverStamp));
  denied(await database('', stranger, 'PATCH', removal));
  denied(await database(game.path, otherAdmin, 'DELETE'));
  denied(await database('links/' + current.uid, otherAdmin, 'DELETE'));
  const incomplete = { ...removal };
  delete incomplete['links/' + current.uid];
  denied(await database('', otherAdmin, 'PATCH', incomplete));
  allowed(await database('', otherAdmin, 'PATCH', removal));
  game.meta.ruleset = 'column13';
  denied(await create(host, game));
  assert.equal(allowed(await database(game.path, host)), null);
  denied(await database('links/' + current.uid, current));
  denied(await database('links/' + first.uid, first));
});

test('only the verified Google user can read its own approval and removing it revokes game access', async () => {
  const host = await admin('host.' + randomId() + '@example.test');
  const key = host.email.replaceAll('.', ',');
  const game = gameFixture();
  game.meta.ruleset = 'column13';
  allowed(await create(host, game));
  assert.equal(allowed(await database('adminEmails/' + key, host)), true);
  denied(await database('adminEmails', host));
  denied(await database('adminEmails/' + key, await admin()));
  denied(await database('adminEmails/' + key, host, 'PUT', true));
  await setFixture('adminEmails/' + key, null);
  assert.equal(allowed(await database('adminEmails/' + key, host)), null);
  denied(await database('games', host));
  denied(await database(game.path, host));
  denied(await issue(host, game, '0', await identity(), 'New player'));
  denied(await create(host, { ...gameFixture(), meta: game.meta }));
});

test('score confirmation and advancement enforce the game rules even for concurrent writes', async () => {
  const [host, first, second] = await Promise.all([admin(), identity(), identity()]);
  const game = gameFixture();
  await seedLegacyRoom(game.id,host.uid,game.meta);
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
test('Online snapshots require membership or an approved admin and all direct client mutations are denied', async () => {
  const id = randomId();
  const player = await identity();
  const path = 'onlineGames/' + id;
  denied(await database(path + '/public', null));
  denied(await database(path + '/public', player));
  allowed(await database(path + '/public', await admin()));
  denied(await database('onlineGames', null));
  denied(await database(path, player));
  await setFixture(path, { public: { version: 1 }, owners: { 19: player.uid } });
  assert.deepEqual(allowed(await database(path + '/public', player)), { version: 1 });
  denied(await database(path + '/public/version', player, 'PUT', 2));
  denied(await database(path + '/private', player));
  await setFixture(path + '/owners/19', (await identity()).uid);
  denied(await database(path + '/public', player));
});
test('Physical columns alternate players, lock crosses, reset categories and protect old games', async () => {
  const game = gameFixture();
  game.meta.ruleset = 'column13';
  const [host,a,b] = await Promise.all([admin(),identity(),identity()]);
  allowed(await create(host,game));
  allowed(await issue(host,game,'0',a,'Alice'));
  allowed(await issue(host,game,'1',b,'Bo'));
  assert.equal(allowed(await database(game.path, a)).meta.name, 'Table');
  denied(await database('games/' + randomId(), a));
  allowed(await advance(host,game,'playing',1));
  const put=(actor,slot,round,ordinal,category,value,extra=0) => database(game.path+'/players/'+slot+'/cards/'+round+'/'+ordinal,actor,'PUT',
    {ordinal,category,value,extra,...(value===0?{crossed:true}:{})});
  denied(await confirm(a,game,'0',1,0,1));
  denied(await put(b,1,1,1,0,1));
  denied(await put(a,0,1,1,0,1,1));
  for(let round=1;round<=6;round++) {
    denied(await put(a,0,round,1,0,1,1));
    for(let ordinal=1;ordinal<=13;ordinal++) {
      const cat=ordinal-1, value=cat===11 ? 50 : 0;
      if(ordinal===2) denied(await put(a,0,round,ordinal,0,0));
      allowed(await put(a,0,round,ordinal,cat,value));
      denied(await put(a,0,round,ordinal,cat,value));
      if(ordinal===13) denied(await advance(host,game,round===6?'finished':'playing',Math.min(round+1,6)));
      allowed(await put(b,1,round,ordinal,cat,value,Number(ordinal===13)));
    }
    allowed(await advance(host,game,round===6?'finished':'playing',Math.min(round+1,6)));
  }
  const snapshot=allowed(await database(game.path,host));
  assert.equal(snapshot.meta.status,'finished');
  assert.equal(snapshot.players[0].cards[6][1].crossed,true);
  assert.equal(snapshot.players[1].cards[1][13].extra,1);
});
