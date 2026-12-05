import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreOptions} from '../js/dice-scoring.mjs';

const scores = (dice, prior = []) => Object.fromEntries(scoreOptions(dice, prior).map(x => [x.category, x.value]));
test('normal rolls cover all categories, duplicates in straights, and exact full houses', () => {
  assert.deepEqual(Object.values(scores([2,2,3,3,3])), [0,4,9,0,0,0,13,0,25,0,0,0,13]);
  assert.equal(scores([1,2,2,3,4])[9],30);
  assert.equal(scores([6,2,5,3,4])[10],40);
  assert.equal(scores([1,1,1,1,1])[8],0);
  assert.throws(() => scores([2,2,3,4,7]));
});
test('Joker placement applies after a zero or 50, bonus requires 50', () => {
  for (const value of [0,50]) {
    const used = [{category:11,value}];
    const dice = [4,4,4,4,4];
    assert.deepEqual(scoreOptions(dice,used), [{category:3,value:20,extra:Number(value===50)}]);
    used.push({category:3,value:0});
    assert.deepEqual(Object.values(scores(dice,used)), [20,20,25,30,40,20]);
    for (const category of [6,7,8,9,10,12]) used.push({category,value:0});
    assert.deepEqual(Object.values(scores(dice,used)), [0,0,0,0,0]);
  }
});
test('every one of the 7,776 first rolls produces thirteen legal previews', () => {
  const positive = Array(13).fill(0);
  for(let code=0; code<6**5; code++) {
    const faces = Array.from({length:5}, (_,index) => 1+Math.floor(code/6**index)%6);
    const options = scoreOptions(faces);
    assert.equal(options.length,13);
    for(const {category,value,extra} of options) {
      assert.equal(extra,0);
      if(value>0) positive[category]++;
    }
  }
  assert.deepEqual(positive.slice(6), [1656,156,300,1200,240,6,7776]);
});
