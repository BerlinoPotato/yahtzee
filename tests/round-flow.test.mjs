import test from 'node:test';
import assert from 'node:assert/strict';
import {newOfflineGame,advanceOfflineGame} from '../offline-game.js';
const create=()=>newOfflineGame({playerName:'Mali',robotCount:3});
const act=(g,type,fields={},face=1)=>advanceOfflineGame(g,{type,...fields},()=>face);
const opener=(g,slot,face)=>act(g,'opening-roll',{slot:String(slot)},face);
test('only high ties redraw, reload preserves the draw and every player has thirteen turns',()=>{
 let g=create();
 assert.equal(g.status,'opening');
 assert.throws(()=>act(g,'roll'));
 assert.throws(()=>opener(g,1,5));
 [2,6,6,2].forEach((face,i)=>opener(g,i,face));
 assert.throws(()=>opener(g,1,2));
 act(g,'redraw');assert.deepEqual(g.opening.eligible,['1','2']);
 assert.throws(()=>opener(g,0,6));
 opener(g,1,4);g=structuredClone(g);opener(g,2,4);act(g,'redraw');
 opener(g,1,6);opener(g,2,1);act(g,'start-round');
 assert.equal(g.turn.slot,'1');
 const slots=[];
 while(g.turn){
   const {slot,rolls}=g.turn;
   if(!rolls)slots.push(slot);
   if(slot!=='0')act(g,'robot');
   else if(!rolls)act(g,'roll');
   else act(g,'score',{category:g.ordinal-1});
 }
 assert.equal(slots.join(''),'1230'.repeat(13));
 assert.deepEqual(g.players.map(p=>p.scores.length),[13,13,13,13]);
 act(g,'next');assert.equal(g.status,'opening');assert.equal(g.round,2);
});
test('an older round completes in place then draws a starter',()=>{
 const g=newOfflineGame({playerName:'Mali',robotCount:1,openingRoll:false});
 delete g.openingRoll;
 assert.equal(g.turn.slot,'0');g.status='round-complete';g.turn=null;
 act(g,'next');assert.equal(g.status,'opening');
});

test('confirmation sorts a copy, uses real gains and excludes zero scores',async()=>{
 const {scorePreview,resultRows}=await import('../round-ui.js');
 const game=newOfflineGame({playerName:'Mali',robotCount:1,openingRoll:false});
 const p=game.players[0];
 p.scores=[0,1,2,3,5].map(category=>({category,round:1,value:3*(category+1)}));
 game.turn.dice=[5,2,5,6,5];game.turn.rolls=1;
 const view=scorePreview(game,p,4);
 assert.deepEqual(view.dice,[5,5,5,2,6]);assert.equal(view.used,3);
 assert.equal(view.upper,35);assert.equal(view.extra,0);
 assert.deepEqual(game.turn.dice,[5,2,5,6,5]);
 assert.equal(scorePreview(game,p,8).used,0);
 game.turn.dice.fill(5);p.scores.push({round:1,category:11,value:50});
 const both=scorePreview(game,p,4);assert.equal(both.extra,100);assert.equal(both.upper,35);
 assert.equal(both.total,258);
 p.scores.push({round:1,category:4,value:25,extra:1});
 assert.equal(scorePreview(game,p,12).extra,100);
 p.scores.push({round:2,category:0,value:1});game.round=2;
 game.players[1].scores.push({round:2,category:0,value:4});
 assert.equal(resultRows(game,2,false)[0].id,'1');
 assert.equal(resultRows(game,2,true)[0].total,259);
});
