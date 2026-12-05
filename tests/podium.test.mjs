import test from 'node:test';
import assert from 'node:assert/strict';
import {roundPodium} from '../podium.js';

test('competition ranks cover tied players across the three podium positions and the list', () => {
  const players = [{name:'Bea',total:28},{name:'Lou',total:7},{name:'Ana',total:44},{name:'Lee',total:28},{name:'Sky',total:28}];
  const html = roundPodium({round:2,players});
  for (const [name,rank] of [['Ana',1],['Bea',2],['Lee',2],['Sky',2],['Lou',5]]) {
    const entry = html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g).filter(item => item.includes('>'+name+'<'));
    assert.equal(entry.length,1);
    assert.match(entry[0],new RegExp('Rank '+rank+'"'));
  }
  assert.equal(players[0].name,'Bea');
});

test('dialog labels the round, escapes names, and renders only validated avatars', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/AAAA';
  const players = [{name:'<img src=x>',avatar:'javascript:bad',total:12},{name:'Jo',avatar:jpeg,total:0}];
  const html = roundPodium({round:3,players});
  assert.match(html,/<dialog[^>]+aria-labelledby="podium-title"/);
  assert.match(html,/id="podium-title"[^>]*>Round 3 results</);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.ok(html.includes(jpeg));
  assert.doesNotMatch(html,/javascript:bad|<img src=x>/);
});

test('only an authorized player in an unfinished game sees the continue action', () => {
  for (const [canContinue,finished,expected] of [[true,false,true],[false,false,false],[true,true,false],[false,true,false]]) {
    const html = roundPodium({round:2,players:[{name:'Jo',total:12}],canContinue,finished});
    assert.equal(html.includes('data-podium-action="continue"'),expected);
    assert.ok(html.includes('data-podium-action="dismiss"'));
  }
});

test('the accessible winner announcement includes all four tied names and the winning score', () => {
  const players = ['Ash','Kim','Lou','Mia'].map(name=>({name,total:42}));
  players.splice(1,0,{name:'Jo',total:30});
  const html = roundPodium({round:1,players});
  assert.match(html,/aria-describedby="podium-winners"/);
  const announcement = html.match(/id="podium-winners"[^>]*>(.*?)<\/p>/)?.[1];
  assert.ok(announcement);
  for (const name of ['Ash','Kim','Lou','Mia']) assert.ok(announcement.includes(name));
  assert.match(announcement,/tie.*42 points/i);
  assert.doesNotMatch(announcement,/Jo/);
});

test('single winner receives a named celebration and no replacement avatar', () => {
  const html = roundPodium({round:1,players:[{name:'Ava',total:1},{name:'Bo',total:0}]});
  assert.match(html,/Ava wins with 1 point!/);
  assert.doesNotMatch(html,/podium-initial|<img|>A<|>B</);
});
