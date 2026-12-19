import test from 'node:test';
import assert from 'node:assert/strict';
import {issue, redeem, lifetime, invitationService} from '../server/invitation-codes.mjs';
const seat={mode:'physical',gameId:'a'.repeat(32),slot:'0',uid:'alice'};
const device='b'.repeat(32);
test('code and PIN expire, replace and claim atomically',()=>{
  const db={};
  issue(db,seat,'001234','0374',100);
  assert.throws(()=>issue(db,{...seat,slot:'1'},'001234','9999',101));
  assert.throws(()=>redeem(db,'001234','0000',device,false,101));
  assert.throws(()=>redeem(db,'001234','0374',device,false,100+lifetime));
  issue(db,seat,'123456','0002',102);
  assert.throws(()=>redeem(db,'001234','0374',device,false,103));
  assert.equal(redeem(db,'123456','0002',device,false,103).uid,'alice');
  redeem(db,'123456','0002',device,true,104);
  assert.throws(()=>redeem(db,'123456','0002','c'.repeat(32),true,105));
  assert.equal(redeem(db,'123456','0002',device,true,106).uid,'alice');
});
test('eight incorrect PINs disable a pair and a new pair works',()=>{
  const db={};
  issue(db,seat,'000001','0200',10);
  for(let attempt=0;attempt<8;attempt++)assert.throws(()=>redeem(db,'000001','0000',device,false,20));
  assert.throws(()=>redeem(db,'000001','0200',device,true,21));
  issue(db,seat,'000002','0100',22);
  assert.equal(redeem(db,'000002','0100',device,true,23).uid,seat.uid);
});

test('Online pass and PIN confirmation show the room length without leaking the private route',async()=>{
  const room='onlineGames/'+seat.gameId+'/';
  const values={
    [room+'invites/0']:{uid:'alice',seed:'d'.repeat(32)},
    [room+'owners/0']:'alice',
    [room+'public/name']:'Friday',
    [room+'public/players/0/name']:'Bee',
    [room+'public/max_rounds']:6
  };
  const service=invitationService({ref:path=>({
    get:async()=>({val:()=>values[path]}),
    transaction:async update=>{values[path]=update(values[path])}
  })});
  const pass=await service.issue({...seat,mode:'online'});
  assert.equal(pass.rounds,6);
  assert.ok(!('hash' in pass));
  assert.deepEqual(await service.enter({...pass,device},false),{game:'Friday',player:'Bee',rounds:6});
});
