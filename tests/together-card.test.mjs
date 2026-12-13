import test from 'node:test';
import assert from 'node:assert/strict';
import {renderOnline,normalizeOnline} from '../online-views.js';
import {render} from '../views.js';
const players=['Beee','Manoi','Dorito','Lollie'].map((name,i)=>({id:String(i),name,scores:[]}));
const game=normalizeOnline({name:'Sunday Table',ruleset:'column13',round:1,max_rounds:6,status:'playing',players,activeSlot:'0',ordinal:1,settings:{},turn:{slot:'0',ordinal:1,rolls:1,settlesAt:0,dice:[1,2,3,4,5],held:[]},events:[]});
for(const mode of ['online','physical']) test(mode+' player sees all seats and only active seat can score',()=>{
  for(const slot of ['0','1']){
    const s={route:{kind:'play'},role:'player',slot,online:true,connection:'Live',now:2000,game,form:{},draft:{},links:{},data:{game,players,player:players[+slot]}};
    const html=mode==='online'?renderOnline(s):render(s);
    assert.match(html,/class="together-game/);
    const board=html.match(/<section class="panel physical-board[\s\S]*?<\/section>/)?.[0];
    assert.ok(board);assert.equal((board.match(/scope="col"/g)||[]).length,5);
    for(const p of players)assert.ok(board.includes(p.name));
    assert.equal(/data-online="select"|data-action="physical-score"(?![^>]*disabled)/.test(board),slot==='0');
  }
});
