import test from 'node:test';
import assert from 'node:assert/strict';
import { resultHtml, deliverResult } from '../result-export.js';
import { render } from '../views.js';
import { normalizeOnline, renderOnline } from '../online-views.js';
import { gameData } from '../firebase-model.js';

const game = {name:'<Final & friends>', max_rounds:50, round:50, status:'finished', ruleset:'column13', ownerUid:'PRIVATE_UID'};
const scores = [
  {round:1, category:3, value:20}, {round:1, category:4, value:25},
  {round:1, category:5, value:30}, {round:50, category:11, value:50},
  {round:50, category:12, value:30, extra:1}
];
const players = ['First','Second','<img onerror=boom>'].map((name,index)=>({
  name, scores:index < 2 ? scores : [], email:'PRIVATE_EMAIL', invite:'PRIVATE_INVITE'
}));
test('export includes ranked ties, complete columns, bonuses and escaped public names only', () => {
  const html = resultHtml(game,players,'physical');
  assert.match(html,/Final results/);
  assert.match(html,/Round 50/);
  assert.match(html,/Upper bonus/);
  assert.match(html,/Yahtzee bonus/);
  assert.match(html,/<td>1<\/td><th scope="row">First<\/th><td>290<\/td>/);
  assert.match(html,/<td>1<\/td><th scope="row">Second<\/th>/);
  assert.match(html,/<td>3<\/td><th scope="row">&lt;img onerror=boom&gt;/);
  assert.match(html,/&lt;Final &amp; friends&gt;/);
  assert.doesNotMatch(html,/PRIVATE_|<script|<img|<iframe|https?:\/\//i);
});
test('legacy results award the upper bonus across rounds', () => {
  const old = {...game, ruleset:undefined, status:'playing',max_rounds:3,round:3};
  const html = resultHtml(old,[{name:'Alice',scores:scores.slice(0,3).map((s,i)=>({...s,round:i+1}))}],'online');
  assert.match(html,/Current results/);
  assert.match(html,/<th scope="row">Alice<\/th><td>110<\/td>/);
});
test('both provider snapshots export crossed, scored zero and unplayed as distinct outcomes', () => {
  const meta={...game,round:3,max_rounds:3};
  const crossed={category:2,value:0,crossed:true};
  const zero={category:2,value:0};
  const physical=gameData('fixture',{meta,players:{0:{name:'Kim',cards:{1:{1:crossed},2:{1:zero}}}}});
  const online=normalizeOnline({...meta,players:{0:{id:'0',name:'Kim',scores:{
    0:{...crossed,round:1},1:{...zero,round:2}
  }}}});
  for (const [mode,game,players] of [['physical',physical.game,physical.players],['online',online,online.players]]) {
    const html=resultHtml(game,players,mode);
    assert.ok(html.includes('<th scope="row">Threes</th><td>Crossed</td><td>0</td><td>—</td>'),mode);
  }
});
test('both admin views offer result actions and MAIN and private player views omit them', () => {
  const player = {id:'0', name:'Alice', scores:[]};
  const setup = {...game,id:'game',status:'setup',round:1,max_rounds:1,players:[player],turnOrder:['0'],settings:{}};
  for (const kind of ['admin','main','play']) {
    const state = {route:{kind},links:{},form:{},draft:{},role:kind === 'play' ? 'player' : kind,slot:'0',
      online:true,game:setup, data:{game:setup,players:[player],player}};
    for (const html of [render(state),renderOnline(state)]) {
      assert.equal(html.includes('>Export HTML<'),kind === 'admin');
      assert.equal(html.includes('>Share result<'),kind === 'admin');
    }
  }
});
test('file sharing uses an HTML file, falls back on rejection and respects cancellation',async () => {
  for (const reason of ['success','unsupported','NotAllowedError','AbortError']) {
    let downloaded = false, shared = false;
    const nav = {canShare:()=>reason !== 'unsupported', share:async ({files})=>{
      shared=true; assert.match(await files[0].text(),/Final results/);
      if(reason !== 'success') throw new DOMException('test',reason);
    }};
    await deliverResult('share-result',game,players,'online',nav,file=>{
      downloaded=true; assert.equal(file.type,'text/html'); assert.match(file.name,/\.html$/);
    });
    assert.equal(shared,reason !== 'unsupported');
    assert.equal(downloaded,['NotAllowedError','unsupported'].includes(reason));
  }
});
