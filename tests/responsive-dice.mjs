import { chromium,webkit } from 'playwright';
import assert from 'node:assert/strict';
const browser=process.env.TEST_WEBKIT_PATH?await webkit.launch({executablePath:process.env.TEST_WEBKIT_PATH}):await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']});
try {
 const p=await browser.newPage({viewport:{width:744,height:1101},isMobile:true,hasTouch:true});
 await p.route('**/app.js',r=>r.fulfill({contentType:'text/javascript',body:''}));
 await p.goto('http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/');
 await p.evaluate(async()=>{
  const {createRoundUI}=await import('./round-ui.js');
  const players=['Mini','Pichio','Sky','Flame'].map((name,i)=>({id:String(i),name,scores:[]}));
  const game=window.sample={id:'sample',name:'Friday',round:1,max_rounds:6,players,status:'playing',ruleset:'column13',activeSlot:'0',ordinal:1,settings:{timerSeconds:0,timeoutPolicy:'warning'},version:3,events:[],turnOrder:players.map(p=>p.id),turn:{id:'1:0',slot:'0',nextSlot:'1',ordinal:1,rolls:1,dice:[1,2,3,4,5],held:Array(5).fill(false),settlesAt:0}};
  window.ui=createRoundUI();
  ui.showOpening({game:{...game,opening:{eligible:game.turnOrder,rolls:[],attempt:1}},own:'0',remaining:0,duration:1000,enabled:true});
 });
 await p.waitForSelector('.opening-die canvas');
 for(const [width,height] of [[744,1101],[1133,712],[390,844],[844,390],[320,568],[568,320],[820,1180],[1180,820],[1366,768],[768,1366]]){
  await p.setViewportSize({width,height});
  assert.ok(await p.evaluate(()=>{
   const buttons=[...document.querySelectorAll('.gridroll button')];
   return buttons.length===4 && new Set(buttons.map(b=>b.querySelector('canvas').clientWidth)).size===1 && buttons.every(b=>{
   const c=b.querySelector('canvas'),r=c.getBoundingClientRect();
   return getComputedStyle(b).gridTemplateColumns.endsWith('px')&&r.width===r.height&&r.width<=b.clientWidth-15&&r.width>=70;
  })}),String(width));
 }
 await p.setViewportSize({width:744,height:1101});
 await p.evaluate(async()=>{
  ui.closeOpening();
  const {renderOnline}=await import('./online-views.js'),{mountDiceTable}=await import('./dice-table.js');
  const {mountTeamPlacement}=await import('./offline-placement.js');
  window.rolls=0;
  document.querySelector('#app').innerHTML=renderOnline({game:sample,role:'player',slot:'0',online:true,now:Date.now(),connection:'Live',route:{kind:'play'},draft:{},scope:'all'});
  const table=mountDiceTable(document.querySelector('[data-online-table]'),{focusOpener:false,mountPlacement:mountTeamPlacement,onThrow:()=>window.rolls++,onSettings:()=>document.querySelector('.team-menu details').open=true});
  table.render({...sample.turn,turnId:'1:0',rollId:'1:0/1',rollsRemaining:2,activeName:'Mini',active:true,version:3,canRoll:true,canHold:true,cues:[],silent:true});
 });
 const end=p.locator('.together-board .grand-total'),btn=p.locator('.dice-throw-right');
 for(const [width,height] of [[744,1101],[1133,712],[390,844]]){
  await p.setViewportSize({width,height});
  await p.waitForTimeout(200);
  for(const dock of ['bottom','top']){
   await p.evaluate(dock=>document.documentElement.dataset.togetherDock=dock,dock);
   const r=await end.boundingBox();
   const rail=await p.locator('.team-dice-row').boundingBox();
   assert.ok(r.y+r.height<=(dock==='bottom'?rail.y:height)+1 && rail.y+rail.height<=height+1,JSON.stringify({width,dock,r,rail}));
  }
 }
 assert.equal(await btn.innerText(),'2\nMini');
 assert.ok((await btn.boundingBox()).height>=76);
 assert.ok(Math.abs((await btn.boundingBox()).width-105)<1);
 assert.ok((await p.locator('.team-menu > details > summary').boundingBox()).width<=1);
 await btn.dragTo(p.locator('.dice-play-area'),{targetPosition:{x:30,y:30}});
 assert.equal(await p.evaluate(()=>window.rolls),0);
 assert.ok((await btn.boundingBox()).x<20);
 await btn.click({delay:600});
 assert.equal(await p.evaluate(()=>window.rolls),0);
 assert.ok(await p.locator('.team-menu-panel').isVisible());
 await p.keyboard.press('Escape');
 await p.evaluate(()=>document.querySelector('.team-menu details').open=false);
 await btn.tap();
 assert.equal(await p.evaluate(()=>window.rolls),1);
 await p.evaluate(async()=>{
   const {soloScorecard}=await import('./views.js');
   const app=document.querySelector('#app');
   app.classList.add('online-screen');
   app.innerHTML=soloScorecard({...sample,solo:true},sample.players[0],1,null);
 });
 const color=selector=>p.locator(selector).first().evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.equal(await color('.solo-scorecards th[aria-current]'),'rgb(222, 237, 246)');
 assert.notEqual(await color('col.rolling-column'),await color('col:last-child'));
 console.log('PASS opening sizes, totals, drag, hold, tap');
} finally {await browser.close()}
