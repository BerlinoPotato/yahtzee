import test from 'node:test';
import assert from 'node:assert/strict';
import {soloScorecard} from '../views.js';
import {translate} from '../js/language.js';
import {scoreTotals} from '../js/dice-scoring.mjs';

for(const [name,opts] of Object.entries({offline:{offline:true},online:{},physical:{physical:true,together:true},virtual:{physical:'observer',together:true}})){
 test(name+' has Offline Solo labels and category help',()=>{
  const player={id:'0',name:'Mini',scores:[]};
  const out=soloScorecard({players:[player],round:1,ruleset:'column13',turn:{slot:'0'},activeSlot:'0'},player,1,null,false,opts);
  assert.ok(out.includes('Bonus (63) + 35'));
  assert.equal((out.match(/data-category-help=/g)||[]).length,13);
  assert.ok(out.includes('aria-current="true"'));
 });
}
test('Thai label and upper threshold',()=>{
 assert.equal(translate('Bonus (63) + 35','th'),'โบนัส (63) +35');
 for(const n of [62,63,64])assert.equal(scoreTotals([{category:0,value:n}]).upperBonus,n>=63?35:0);
});
