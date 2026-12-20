import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
const site='http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/';
try{
 const context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true});
 await context.route('**/app.js',route=>route.fulfill({contentType:'text/javascript',body:''}));
 const [a,b]=await Promise.all([context.newPage(),context.newPage()]);
 for(const p of [a,b]){
  await p.goto(site);
  await p.evaluate(async()=>{
   const {syncTurn}=await import('./js/turn-alerts.js');
   const {installLanguage,setLanguage}=await import('./js/language-ui.js');
   installLanguage();setLanguage('th');
   window.valid=true;
   window.rolls=0;
   window.offer=id=>syncTurn({mode:'virtual',name:'Mini <Player>',slot:'0',role:'player',live:true,
      game:{id:'sample',status:'playing',turn:{id,slot:'0',rolls:0}},valid:()=>window.valid,roll:()=>window.rolls++});
  });
 }
 await Promise.all([a,b].map(p=>p.evaluate(()=>offer('1'))));
 await Promise.any([a,b].map(p=>p.waitForSelector('.turn-badge',{timeout:3000})));
 const owner=await a.locator('.turn-badge').count()?a:b;
 const other=owner===a?b:a;
 await other.waitForTimeout(120);
 assert.equal(await other.locator('.turn-badge').count(),0);
 assert.equal(await owner.innerText('#turn-name'),'Mini <Player>');
 assert.equal(await owner.innerText('#turn-cue'),'ถึงตาคุณแล้ว');
 await owner.evaluate(()=>window.valid=false);
 await owner.locator('[data-first-roll]').tap();
 assert.equal(await owner.evaluate(()=>window.rolls),0);
 await owner.evaluate(()=>{window.valid=true;offer('2')});
 await owner.locator('[data-first-roll]').tap();
 await owner.evaluate(()=>offer('2'));
 assert.equal(await owner.evaluate(()=>window.rolls),1);
 assert.equal(await owner.locator('.turn-badge').count(),0);
 await owner.evaluate(async()=>{
  const {syncTurn}=await import('./js/turn-alerts.js');
  const d=document.body.appendChild(document.createElement('dialog'));
  d.showModal();
  let current;
  for(const name of ['Old','Updated']){
    const game=current={id:'sample',status:'playing',ruleset:'column13',activeSlot:'0',round:1,ordinal:2};
    syncTurn({game,mode:'physical',name,slot:'0',role:'player',live:true,valid:()=>game===current});
  }
  d.close();
 });
 await owner.waitForSelector('#turn-name',{timeout:1500});
 assert.equal(await owner.innerText('#turn-name'),'Updated');
 assert.ok(await owner.evaluate(()=>{
  const name=document.querySelector('#turn-name'),button=document.querySelector('.turn-badge button');
  name.textContent='ณัฐกาญจน์ ทดสอบชื่อยาวมาก';
  return name.scrollWidth<=name.clientWidth+1 && button.clientHeight>=60 &&
    parseFloat(getComputedStyle(name).fontSize)>parseFloat(getComputedStyle(document.querySelector('#turn-cue')).fontSize);
 }));
 await owner.locator('[data-dismiss]').tap();
 const scope=await owner.evaluate(async()=>{
  const reg=await navigator.serviceWorker.register('./turn-sw.js',{scope:'./turn-notifications/'});
  const location=reg.scope;
  await reg.unregister();
  return location;
 });
 assert.equal(scope,site+'turn-notifications/');
 console.log('PASS cross-tab prompt, escaped name, Thai, stale click, single roll, separate worker scope');
}finally{await browser.close();}
