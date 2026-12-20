import {test} from 'node:test';
import assert from 'node:assert/strict';
import {turnKey} from '../js/turn-alerts.js';
const game={id:'one',status:'playing',round:2,activeSlot:'0',ordinal:5,ruleset:'column13',turn:{id:'t1',slot:'0',rolls:0}};
const seat={game,slot:'0',role:'player',live:true,mode:'virtual'};
test('one prompt per eligible seat and turn',()=>{
 for(const mode of ['virtual','physical']){
  const s={...seat,mode};
  const id=turnKey(s);
  assert.ok(id);
  for(const extra of [{slot:'1'},{role:'main'},{role:'admin'},{live:false},{game:{...game,solo:true}},{game:{...game,status:'opening'}}])
    assert.equal(turnKey({...s,...extra}),null);
  assert.equal(turnKey({...s,game:{...game,version:150}}),id);
  assert.notEqual(turnKey({...s,game:{...game,ordinal:6,turn:{...game.turn,id:'t2'}}}),id);
 }
});
test('no reminder after roll or in simultaneous play',()=>{
 assert.equal(turnKey({...seat,game:{...game,turn:{...game.turn,rolls:1}}}),null);
 assert.equal(turnKey({...seat,mode:'physical',game:{...game,ruleset:'classic'}}),null);
});
