import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,randomBytes} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {createTurnSender} from './turn-push.mjs';
import {setTimeout as wait} from 'node:timers/promises';
process.env.FIREBASE_DATABASE_EMULATOR_HOST='127.0.0.1:9000';
const projectId='demo-yahtzee';
const app=initializeApp({projectId,databaseURL:'https://demo-yahtzee-default-rtdb.firebaseio.com'});
const db=getDatabase(app);
const id=()=>randomBytes(16).toString('hex');
const sub=()=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+id(),keys:{p256dh:'B'.repeat(87),auth:'A'.repeat(22)}});
test('private sender watches both modes, deduplicates and respects revocation',{timeout:20000},async()=>{
 const sent=[],errors=[];
 let expired=false;
 const sender=createTurnSender(db,{publicKey:'sample',onError:()=>errors.push(true),send:async(_,payload)=>{
   if(expired)throw Object.assign(new Error('gone'),{statusCode:410});
   sent.push(JSON.parse(payload));
 }});
 const gameId=id(),game=db.ref('onlineGames/'+gameId),physical=db.ref('games/'+gameId),owner=db.ref('owners/'+gameId);
 const uid=id(),v={slot:'0',gameId,mode:'virtual',subscription:sub()},p={...v,mode:'physical',subscription:sub()};
 async function delivered(n){
   for(let i=0;i<100 && sent.length<n;i++)await wait(35);
   assert.equal(sent.length,n);
 }
 try{
  await game.set({owners:[uid],public:{status:'playing',turn:{id:'first',slot:'0',rolls:0}}});
  await owner.set([uid]);await physical.set({meta:{status:'setup',ruleset:'column13',round:1},players:[{name:'Sample'}]});
  for(const seat of [v,p]){
    await assert.rejects(sender.register('other',{...seat,action:'enable'}),e=>e.status===403);
    await sender.register(uid,{...seat,action:'enable'});
  }
  const otherTab=id();
  await sender.register(uid,{...v,tab:otherTab,action:'visible'});
  await sender.register(uid,{...v,action:'hidden'});
  await game.child('public/turn/id').set('visible');
  await wait(350);
  assert.equal(sent.length,0);
  await sender.register(uid,{...v,tab:otherTab,action:'hidden'});
  for(const seat of [v,p])await sender.register(uid,{...seat,action:'hidden'});
  await wait(150);
  await game.child('public/turn/id').set('next');
  await delivered(1);
  await game.child('public/version').set(3);
  await physical.child('meta/status').set('playing');
  await delivered(2);
  assert.deepEqual(sent.map(x=>x.mode),['virtual','physical']);
  await owner.child('0').set('other');
  await physical.child('players/0/cards/1/1').set({value:0});
  await sender.register(uid,{...v,action:'disable'});
  await game.child('public/turn/id').set('later');
  await wait(350);
  assert.equal(sent.length,2);
  const row=db.ref('turnSubscriptions/'+createHash('sha256').update(v.subscription.endpoint).digest('hex'));
  assert.ok(!(await row.get()).exists());
  await sender.register(uid,{...v,action:'enable'});
  await sender.register(uid,{...v,action:'hidden'});
  expired=true;
  await game.child('public/turn/id').set('expired');
  for(let i=0;i<50 && (await row.get()).exists();i++)await wait(35);
  assert.ok(!(await row.get()).exists());
  assert.equal(errors.length,0);
 }finally{
  sender.close();
  await Promise.all([game.remove(),physical.remove(),owner.remove()]);
  await deleteApp(app);
 }
});
