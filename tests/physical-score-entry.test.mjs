import test from 'node:test';
import assert from 'node:assert/strict';
import {handPoints, scoreChoices} from '../js/physical-score.mjs';
test('physical dice count immediately and respect category limits',()=>{
 const hand=[2,2,4,null,null];
 assert.equal(handPoints(12,hand,[]),8);
 assert.equal(handPoints(6,hand,[]),0);
 assert.equal(handPoints(6,[2,2,2,4,null],[]),10);
 assert.equal(handPoints(4,[5,null,5,null,null],[]),10);
 assert.deepEqual([6,7,8,9,10,11,12].map(k=>scoreChoices(k).at(-1)),[30,30,25,30,40,50,30]);
 assert.equal(handPoints(8,[6,6,6,6,6],[{category:11,value:50}]),null);
});
