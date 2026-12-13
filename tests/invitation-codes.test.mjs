import test from 'node:test';
import assert from 'node:assert/strict';
import {issue, redeem, lifetime} from '../server/invitation-codes.mjs';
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
