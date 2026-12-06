import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { onlineServer } from './http.mjs';
import { sweepRooms } from './retention.mjs';

test('cleanup endpoint is opt-in and requires its scoped secret', async t => {
  const secret = randomUUID();
  let calls = 0;
  async function endpoint(retentionSecret) {
    const server = onlineServer({retentionSecret, allowedOrigins:new Set(),
      store:{sweepRooms:async () => ({calls:++calls})}});
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    return 'http://127.0.0.1:' + server.address().port + '/maintenance/retention';
  }
  const disabled = await endpoint();
  const enabled = await endpoint(secret);
  const options = {method:'POST', headers:{Authorization:'Bearer ' + secret}};
  assert.equal((await fetch(disabled, options)).status,404);
  assert.equal((await fetch(enabled)).status,405);
  assert.equal((await fetch(enabled, {method:'POST'})).status,403);
  assert.equal((await fetch(enabled, {method:'POST', headers:{Authorization:'Bearer ' + randomUUID()}})).status,403);
  assert.deepEqual(await (await fetch(enabled, options)).json(), {calls:1});
});

test('emulator sweep uses creation age, resumes interrupted cleanup and preserves unrelated rooms', async t => {
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000';
  const namespace = 'demo-retention-' + randomUUID();
  const rules = await readFile(new URL('../firebase/database.rules.json', import.meta.url),'utf8');
  const setup = await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=' + namespace, {
    method:'PUT', headers:{Authorization:'Bearer owner','Content-Type':'application/json'}, body:rules
  });
  assert.equal(setup.status,200);
  const app = initializeApp({projectId:'demo-yahtzee', databaseURL:'https://' + namespace + '.firebaseio.com'},randomUUID());
  const db = getDatabase(app);
  const root = db.ref();
  t.after(async () => { await root.remove(); await deleteApp(app); });
  const now = Date.now();
  const cutoff = now - 72 * 3600000;
  const young = {meta:{name:'Young'}, createdAt:cutoff + 1};
  const onlineYoung = {public:{name:'Young',createdAt:cutoff + 1}};
  await root.set({
    games:{old:{meta:{name:'Old'},createdAt:cutoff}, pending:{retiring:true,createdAt:cutoff},
      young, undated:{meta:{name:'Legacy'}}},
    hosts:{old:'host',young:'host',pending:'oldhost'}, owners:{old:{0:'person'},young:{0:'other'}},
    physicalInvites:{old:{0:'expired'},young:{0:'current'},pending:{0:'expired'}},
    links:{person:{game:'old'}, rotated:{game:'old'}, other:{game:'young'}, pendingPerson:{game:'pending'}},
    onlineGames:{old:{public:{createdAt:cutoff},receipts:{abc:true}}, young:onlineYoung,
      recovered:{public:{events:{first:{type:'game-created',at:cutoff}}}},
      observed:{firstObservedAt:cutoff,public:{name:'Already observed'}},
      undated:{public:{name:'Legacy'}}, deleted:{deleted:true}}
  });
  assert.deepEqual(await sweepRooms(db,now), {physical:2,online:3});
  const data = (await root.get()).val();
  assert.deepEqual(data.games,{young,undated:{meta:{name:'Legacy'},createdAt:now}});
  assert.deepEqual(data.hosts,{young:'host'});
  assert.deepEqual(Object.keys(data.physicalInvites),['young']);
  assert.equal(data.owners.young[0],'other');
  assert.equal(data.owners.old,undefined);
  assert.deepEqual(data.links,{other:{game:'young'}});
  assert.deepEqual(data.retiredPhysical,{old:true,pending:true});
  assert.deepEqual(data.onlineGames.young,onlineYoung);
  assert.equal(data.onlineGames.undated.public.createdAt,now);
  for (const id of ['old','deleted','recovered','observed']) assert.deepEqual(data.onlineGames[id],{deleted:true});
  assert.deepEqual(await sweepRooms(db,now),{physical:0,online:0});

  const invitations = Object.fromEntries(Array.from({length:101}, (_, n) => ['invite' + n, {game:'large'}]));
  await root.child('links').update(invitations);
  await root.child('games/large').set({meta:{name:'Many rotated invitations'},createdAt:cutoff});
  assert.deepEqual(await sweepRooms(db,now),{physical:0,online:0});
  assert.deepEqual((await root.child('games/large').get()).val(),{retiring:true,createdAt:cutoff});
  assert.equal((await root.child('links').get()).numChildren(),2);
  assert.deepEqual(await sweepRooms(db,now),{physical:1,online:0});
  assert.deepEqual((await root.child('links').get()).val(),{other:{game:'young'}});
});
