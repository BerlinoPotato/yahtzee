import test from 'node:test';
import assert from 'node:assert/strict';
import {preference,translate} from '../js/language.js';
import {resultHtml} from '../result-export.js';

test('language defaults to EN and persists only valid choices per browser',()=>{
 const data=new Map(), storage={getItem:key=>data.get(key),setItem:(k,v)=>data.set(k,v)};
 const p=preference(storage);
 assert.equal(p.get(),'en');
 p.set('th');
 assert.equal(preference(storage).get(),'th');
 p.set('other');
 assert.equal(p.get(),'en');
 const blocked=preference({getItem(){throw Error()},setItem(){throw Error()}});
 blocked.set('th');
 assert.equal(blocked.get(),'th');
});

test('translate labels and preserve values and dynamic names',()=>{
 for(const [en,th] of [['Yahtzee','ยัตเซ'],['Yahtzee bonus','โบนัสยัตเซ'],['Confirm 15','ยืนยัน 15'],['Chance wins the round!','Chance ชนะรอบนี้!'],['Round 2 of 5 · Turn 6 of 13','รอบที่ 2 จาก 5 · ตาที่ 6 จาก 13'],['+100','+100']]){
   assert.equal(translate(en,'en'),en);
   assert.equal(translate(en,'th'),th);
 }
});

test('a Thai standalone result preserves escaped data, categories, totals and language',()=>{
 const game={status:'finished',name:'Chance <x>',round:1,max_rounds:1,ruleset:'column13'};
 const players=[{name:'Settings',scores:[{category:11,round:1,value:50}]}];
 const en=resultHtml(game,players,'online'),th=resultHtml(game,players,'online','th');
 assert.match(en,/lang="en"/); assert.match(en,/Yahtzee bonus/);
 for(const expected of ['lang="th"','โบนัสยัตเซ','Noto Sans Thai','Settings','Chance &lt;x&gt;','<td>50</td>'])assert.ok(th.includes(expected),expected);
 assert.ok(!th.includes('<script'));
});
