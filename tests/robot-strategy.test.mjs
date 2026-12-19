import test from 'node:test';
import assert from 'node:assert/strict';
import {newOfflineGame,advanceOfflineGame} from '../offline-game.js';

const styles=['balanced','conservative','aggressive','bonus','opportunist','competitive'];
function match(style, dice=[2,3,4,5,5], rolls=1, upper=48) {
  const g=newOfflineGame({openingRoll:false,playerName:'Me',robotCount:1,strategies:[style]});
  Object.assign(g.turn,{slot:'1',dice,rolls});
  g.players[1].scores=[3,6,9,upper-36,18].map((value,i)=>({round:1,category:i===4?5:i,value}));
  g.players[0].scores=[{round:1,category:10,value:40},{round:1,category:8,value:25},{round:1,category:12,value:19}];
  return g;
}
function decision(g) {
  let draws=0;
  const turn=g.turn;
  for(let i=0;i<7;i++){
    advanceOfflineGame(g,{type:'robot'},()=>{draws++;return 1});
    if(turn!==g.turn){assert.equal(draws,0);return g.players[1].scores.at(-1).category}
    if(draws){assert.equal(draws,turn.held.filter(h=>!h).length);return turn.dice.filter((_,i)=>turn.held[i])}
  }
  assert.fail('holds did not converge');
}
test('only robot seats receive validated strategies and unrelated profile fields cannot switch them',()=>{
  const opts={playerName:'Sam',robotCount:2};
  const g=newOfflineGame(opts);
  assert.deepEqual(g.players.map(p=>p.strategy),[undefined,'balanced','balanced']);
  for(const strategies of [[],['bonus','bad'],Array(2),null])assert.throws(()=>newOfflineGame({...opts,strategies}),/strateg/i);
  advanceOfflineGame(g,{type:'player-profile',id:'1',name:'Ace',color:'black',print:'panda',strategy:'aggressive'});
  assert.equal(g.players[1].strategy,'balanced');
});
test('old saves keep their original stop at 25',()=>{
  const g=match('balanced');delete g.players[1].strategy;assert.equal(decision(g),9);
});
for(const style of styles){
  test(style+' plays the approved hands and obeys forced Joker placement',()=>{
    assert.deepEqual(decision(match(style)),style==='conservative'?9:['bonus','opportunist'].includes(style)?[5,5]:[2,3,4,5]);
    const g=match(style,[6,6,6,2,2],2);
    g.players[1].scores=[2,4,6,16,10].map((value,category)=>({value,category,round:1}));
    // No fallback to Chance or kind boxes on a missed full house.
    for(const category of [6,7,12])g.players[1].scores.push({round:1,category,value:0});
    g.players[0].scores=[{category:12,value:26,round:1}];
    assert.deepEqual(decision(g),['aggressive','bonus'].includes(style)?[6,6,6]:8);
    assert.equal(decision(match(style,[5,5,5,2,2],3)),4);
    const joker=match(style,[5,5,5,5,5]);
    joker.players[1].scores.push({round:1,category:11,value:50});
    assert.equal(decision(joker),4);
    assert.equal(joker.players[1].scores.at(-1).extra,1);
  });
  test(style+' uses identical draws for human and robot with the same holds',()=>{
    const g=match(style,[2,3,4,5,5],0);
    g.turn.dice=[];
    const h=structuredClone(g);h.turn.slot='0';
    for(const game of [g,h]){
      let draws=0;
      advanceOfflineGame(game,{type:game===g?'robot':'roll'},()=>[2,3,4,5,5][draws++]);
      assert.equal(draws,5);
    }
    assert.deepEqual(g.turn.dice,h.turn.dice);
    const t=g.turn;
    for(let i=0;i<7&&g.turn===t&&t.rolls===1;i++)advanceOfflineGame(g,{type:'robot'},()=>6);
    if(t===g.turn){
      h.turn.held=[...t.held];let draws=0;
      advanceOfflineGame(h,{type:'roll'},()=>{draws++;return 6});
      assert.equal(draws,t.held.filter(x=>!x).length);
      assert.deepEqual(t.dice,h.turn.dice);
    }
  });
}

test('Opportunist evaluates rerolls after scratching Yahtzee, including five equal dice',()=>{
  for(const rolls of [1,2,3]){
    const g=match('opportunist',[1,1,1,1,1],rolls);
    g.players[1].scores=[{category:11,round:1,value:0}];
    const move=decision(g);
    if(rolls===3)assert.equal(move,0);
    else assert.ok(Array.isArray(move) && move.length<5,'reroll instead of taking five points');
  }
});

test('profile changes take effect after this robot hand without drawing dice',()=>{
  const game=match('conservative');
  const action={type:'player-profile',id:'1',name:'Ace',color:'black',print:'panda',robotStrategy:'aggressive'};
  const turn=structuredClone(game.turn);
  advanceOfflineGame(game,action,()=>assert.fail('profile drew dice'));
  assert.equal(game.players[1].strategy,'aggressive');
  assert.deepEqual(game.turn,turn);
  assert.equal(decision(game),9);
  assert.equal(game.players[1].turnStrategy,undefined);
  assert.equal(game.players[1].strategy,'aggressive');
});
test('only legacy seats can restore Original, invalid edits are atomic',()=>{
  const game=match('balanced');
  game.turn.slot='0';
  const action={type:'player-profile',id:'1',name:'Ace',color:'black',print:'panda',robotStrategy:'original'};
  const before=structuredClone(game);
  for(const edit of [{},{robotStrategy:'unknown'},{id:'0',robotStrategy:'balanced'}])
    assert.throws(()=>advanceOfflineGame(game,{...action,...edit}),/strategy/i);
  assert.deepEqual(game,before);
  delete game.players[1].strategy;
  advanceOfflineGame(game,{...action,robotStrategy:'bonus'});
  assert.equal(game.players[1].strategy,'bonus');
  advanceOfflineGame(game,action);
  assert.equal(game.players[1].strategy,undefined);
});
