import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const engine = process.env.TEST_WEBKIT ? webkit : chromium;
const browser = await engine.launch({
  executablePath:process.env.BROWSER_EXECUTABLE || undefined,
  channel:engine === chromium ? process.env.BROWSER_CHANNEL : undefined
});
const base = process.env.SCORE_SITE || 'http://127.0.0.1:4173/yahtzee/';

async function renderHand(mode) {
  const {soloScorecard,choiceCells,render} = await import('./views.js');
  const players = Array.from({length:6},(_,i)=>({
    id:String(i),name:'Seat '+(i+1),scores:[{category:2,value:12,round:1}]
  }));
  const game = {players,name:'Six players',activeSlot:'0',status:'playing',ruleset:'column13',max_rounds:6,round:1,
    turn:{id:'turn',slot:'0',nextSlot:'1',ordinal:2,rolls:1,dice:[6,6,6,5,6],held:[],settlesAt:0},
    events:[],settings:{},turnOrder:players.map(player=>player.id)};
  let markup;
  if (mode==='offline') {
    const choices=choiceCells(game,[],[{category:5,value:24},{category:12,value:29}],null,{offline:true,oneTap:false});
    markup='<div id="offline-card">'+soloScorecard(game,players[0],1,choices,false,{offline:true,split:false})+'</div>';
  } else if (mode==='physical') {
    markup=render({route:{kind:'play'},connection:'Live',data:{game,players,player:players[0]},draft:{},form:{}});
  } else {
    const {renderOnline}=await import('./online-views.js');
    markup=renderOnline({game,route:{kind:'play'},role:'player',slot:'0',online:true,now:1000,form:{},links:{}});
  }
  document.body.innerHTML='<main id="app">'+markup+'</main>';
}

function measureBadges() {
  const card=document.querySelector('.together-board,#offline-card');
  return [...card.querySelectorAll('.score-square,.locked-mark,.physical-cell')].map(node=>{
    const range=document.createRange();
    range.selectNodeContents(node);
    const box=node.getBoundingClientRect(),cell=node.closest('td').getBoundingClientRect();
    return {value:node.textContent,font:getComputedStyle(node).fontSize,width:box.width,height:box.height,
      cellWidth:cell.width,lines:range.getClientRects().length};
  });
}

try {
  const page = await browser.newPage({viewport:{width:430,height:932}});
  for (const mode of ['offline','online','physical']) {
    await page.goto(base+(mode==='offline'?'offline.html':'index.html'));
    await page.evaluate(renderHand,mode);
    let previous=0;
    for (const zoom of [100,150,200]) {
      await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+'%',zoom);
      const badges=await page.evaluate(measureBadges);
      assert.ok(badges.length);
      for(const badge of badges) {
        assert.equal(badge.font,badges[0].font);
        assert.equal(badge.lines,1);
        assert.ok(Math.abs(badge.width-badge.height)<1 && badge.width<=badge.cellWidth+1,JSON.stringify(badge));
      }
      assert.ok(badges[0].width>previous);
      previous=badges[0].width;
      if(mode!=='physical') assert.ok(badges.some(badge=>badge.value==='24'));
    }
    console.log('PASS six-player score scaling in '+mode);
  }
} finally {await browser.close();}

