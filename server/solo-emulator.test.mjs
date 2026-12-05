import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { adminIdentity, identity } from '../tests/live.mjs';
import { firebaseStore } from './firebase-store.mjs';
import { onlineServer } from './http.mjs';

const id = () => randomBytes(16).toString('hex');

test('Google solo approval controls creation and live room access while an invitation grants one seat', async t => {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
  const ns = 'demo-solo-' + id();
  const app = initializeApp({ projectId:'demo-yahtzee', databaseURL:'https://' + ns + '.firebaseio.com' }, ns);
  const db = getDatabase(app);
  const rules = await readFile(new URL('../firebase/database.rules.json',import.meta.url),'utf8');
  const installed = await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=' + ns, {
    method:'PUT', headers:{Authorization:'Bearer owner','Content-Type':'application/json'}, body:rules
  });
  assert.equal(installed.status,200);
  const service = onlineServer({store:firebaseStore(db),verifyIdToken:token => getAuth(app).verifyIdToken(token),allowedOrigins:new Set()});
  service.listen(0,'127.0.0.1');
  await once(service,'listening');
  t.after(async () => {
    await new Promise(resolve => service.close(resolve));
    await db.ref().remove();
    await deleteApp(app);
  });
  const [player,other,host,invite] = await Promise.all([
    adminIdentity(undefined,false),adminIdentity(undefined,false),adminIdentity(undefined,false),identity()
  ]);
  const key = actor => actor.email.toLowerCase().replaceAll('.',',');
  const allow = db.ref('soloPlayerEmails/' + key(player));
  await db.ref('adminEmails/' + key(host)).set(true);
  const post = async (actor,path,body) => {
    const result = await fetch('http://127.0.0.1:' + service.address().port + '/online/' + path,{
      method:'POST',headers:{Authorization:'Bearer ' + actor.token,'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    return {status:result.status,body:await result.json()};
  };
  const raw = async (actor,path) => {
    const url = new URL('http://127.0.0.1:9000/' + path + '.json');
    url.search = new URLSearchParams({ns,auth:actor.token});
    return (await fetch(url)).status;
  };
  const room = () => ({ gameId:id(), requestId:id(), action:'create-solo', name:'Solo',playerName:'Human',robotCount:1,rounds:1 });
  const first = room();
  assert.equal((await post(player,'actions',first)).status,403);
  await allow.set(true);
  assert.equal(await raw(player,'soloPlayerEmails/' + key(player)),200);
  assert.equal(await raw(other,'soloPlayerEmails/' + key(player)),401);
  assert.equal(await raw(player,'soloPlayerEmails'),401);
  const created = await post(player,'actions',first);
  assert.equal(created.status,200,created.body.error);
  assert.equal(created.body.role,'player');
  const path = 'onlineGames/' + first.gameId + '/public';
  assert.equal(await raw(player,path),200);
  assert.equal(await raw(other,path),401);
  const cmd = {gameId:first.gameId, requestId:id(),action:'roll',version:created.body.public.version,turnId:created.body.public.turn.id};
  assert.equal((await post(player,'session',{...first,accessScope:'admin'})).status,403);
  assert.equal((await post(player,'actions',room())).status,200);
  assert.equal((await post(player,'actions',{...room(),playerUid:invite.id})).status,403);
  assert.equal((await post(player,'list',{})).status,403);
  assert.equal((await post(player,'delete',first)).status,403);
  const streamUrl = new URL('http://127.0.0.1:9000/' + path + '.json');
  streamUrl.search = new URLSearchParams({ns,auth:player.token});
  const stream = await fetch(streamUrl,{headers:{Accept:'text/event-stream'},signal:AbortSignal.timeout(10000)});
  assert.equal(stream.status,200);
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  t.after(() => reader.cancel().catch(() => {}));
  let events = '';
  while (!events.includes(first.gameId)) events += (await reader.read()).value;
  await allow.remove();
  await db.ref(path + '/name').set('Private update after revocation');
  events = '';
  while (!events.includes('event: cancel') && !events.includes('Private update after revocation')) {
    const chunk = await reader.read();
    if (chunk.done) break;
    events += chunk.value;
  }
  assert.doesNotMatch(events,/Private update after revocation/);
  assert.match(events,/event: cancel/);
  assert.equal((await post(player,'session',first)).status,403);
  assert.equal((await post(player,'actions',cmd)).status,403);
  assert.equal((await post(player,'actions',first)).status,403);
  assert.equal(await raw(player,path),401);
  await db.ref('adminEmails/' + key(player)).set(true);
  assert.equal((await post(player,'session',first)).body.role,'player');
  assert.equal((await post(player,'actions',room())).body.role,'player');
  assert.equal((await post(player,'session',{...first,accessScope:'admin'})).body.role,'admin');
  assert.equal((await post(player,'actions',{...cmd,accessScope:'admin'})).status,403);
  assert.equal((await post(player,'actions',cmd)).body.public.turn.rolls,1);
  assert.equal(await raw(player,path),200);
  await allow.set(true);
  assert.equal((await post(player,'session',first)).body.role,'player');
  assert.equal((await post(player,'session',{...first,accessScope:'admin'})).body.role,'admin');
  assert.equal((await post(player,'actions',cmd)).body.public.turn.rolls,1);
  await db.ref('adminEmails/' + key(player)).remove();
  const invited = {...room(),playerUid:invite.id,robotCount:3};
  assert.equal((await post(host,'actions',invited)).status,200);
  assert.equal((await post(invite,'session',invited)).body.role,'player');
  assert.equal(await raw(invite,'onlineGames/' + invited.gameId + '/public'),200);
  assert.equal((await post(invite,'session',first)).status,403);
  assert.equal((await post(invite,'actions',room())).status,403);
  assert.equal((await post(invite,'list',{})).status,403);
  const access = (await post(invite, 'session', {gameId:invited.gameId})).body;
  assert.equal(access.profiles, true);
  const photo = jpeg.encode({width:1, height:1, data:Buffer.from([255, 0, 0, 255]),
    comments:['private metadata '.repeat(420)]}).data;
  const avatar = 'data:image/jpeg;base64,' + photo.toString('base64');
  assert.ok(avatar.length > 8192 && avatar.length < 16384);
  const edit = {action:'profile', gameId:invited.gameId, version:access.public.version, requestId:id(),
    slot:'1', name:'Robot profile', avatar};
  assert.equal((await post(other, 'actions', edit)).status,403);
  const changed = await post(invite, 'actions', edit);
  assert.equal(changed.status, 200, changed.body.error);
  const robot = changed.body.public.players[1];
  assert.equal(robot.name, 'Robot profile');
  assert.notEqual(robot.avatar, avatar);
  assert.equal(jpeg.decode(Buffer.from(robot.avatar.split(',')[1], 'base64')).comments, undefined);
  const saved = (await db.ref('onlineGames/' + invited.gameId).get()).val();
  assert.doesNotMatch(JSON.stringify([saved.public.events, saved.receipts]), /data:image/);
  assert.deepEqual(Object.keys((await post(host, 'list', {})).body.find(row => row.id === invited.gameId)).sort(),
    ['createdAt', 'id', 'name']);
  assert.equal((await post(invite, 'actions', edit)).body.public.version, changed.body.public.version);
  const cleared = await post(invite, 'actions', {...edit, version:changed.body.public.version, requestId:id(), avatar:null});
  assert.equal(cleared.status, 200, cleared.body.error);
  assert.equal(cleared.body.public.players[1].avatar, undefined);
});
