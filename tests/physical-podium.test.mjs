import test from 'node:test';
import assert from 'node:assert/strict';
import {physicalRoundResult} from '../firebase-model.js';

const game = {round:2, max_rounds:3, ruleset:'column13', status:'playing'};
const makeCard = round => [5,6,9,16,10,18,20,25,25,30,40,50,20].map((value,category) =>
  ({round,category,value,extra:Number(category === 12)}));
const players = ['Ada','Bo'].map(name => ({name,scores:[...makeCard(1),...makeCard(2)]}));

test('Physical round results include all tied players and the bonuses earned in that round', () => {
  const result = physicalRoundResult(game,players);
  assert.deepEqual(result.players.map(p=>[p.name,p.total]),[['Ada',409],['Bo',409]]);
  assert.equal(result.finished,false);
  assert.equal(physicalRoundResult(game,[players[0],{name:'Bo',scores:makeCard(2).slice(1)}]),null);
  assert.equal(physicalRoundResult({...game,status:'setup'},players),null);
});

test('the final podium shows only the last round and excludes previous round bonuses', () => {
  const final = {...game,max_rounds:2};
  assert.equal(physicalRoundResult(final,players),null);
  const result = physicalRoundResult({...final,status:'finished'},players);
  assert.equal(result.finished,true);
  assert.equal(result.players[0].total,409);
});

test('legacy rounds award an upper bonus once, in the round that crosses 63', () => {
  const scores = makeCard(1).slice(0,6).map((entry,index)=>({...entry,round:index+1}));
  const result = physicalRoundResult({round:6,max_rounds:13,status:'playing'},[{name:'Ada',scores}]);
  assert.equal(result.players[0].total,53);
});


test('ready-gated final podium ranks the complete game', () => {
  const result = physicalRoundResult({...game,readyGate:true,max_rounds:2,status:'finished'},players);
  assert.deepEqual(result.players.map(p=>p.total),[818,818]);
});
