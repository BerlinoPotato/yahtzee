import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
try{
 const p=await browser.newPage();
 await p.route('**/app.js',r=>r.fulfill({contentType:'text/javascript',body:''}));
 await p.route('**/health',r=>r.fulfill({json:{}}));
 const actions=[];
 await p.route('**/turn-alerts',r=>{
   if(r.request().method()==='OPTIONS')return r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'}});
   actions.push(r.request().postDataJSON().action);
   return r.fulfill({status:actions.length===1?403:200,headers:{'Access-Control-Allow-Origin':'*'},json:{}});
 });
 await p.goto('http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/');
 await p.evaluate(async()=>{
   const mod=await import('./js/device-alerts.js');
   document.body.insertAdjacentHTML('beforeend','<button data-device-alerts hidden></button><span id="result"></span>');
   window.allow=false;
   Notification.requestPermission=async()=>allow?'granted':'denied';
   navigator.serviceWorker.register=async()=>({active:true,pushManager:{subscribe:async()=>({endpoint:'mock',unsubscribe:async()=>true})}});
   await mod.deviceSeat({mode:'physical',gameId:'0'.repeat(32),slot:'0',user:async()=>({getIdToken:async()=>'mock'})});
   window.configure=()=>mod.setPushKey('A'.repeat(87));
 });
 const b=p.locator('[data-device-alerts]');
 assert.ok(await b.isHidden());
 await p.evaluate(()=>configure());
 await b.click();
 await p.waitForFunction(()=>document.querySelector('#result').textContent.includes('blocked'));
 assert.equal(actions.length,0);
 await p.evaluate(()=>window.allow=true);
 await b.click();
 await p.waitForFunction(()=>document.querySelector('#result').textContent.includes('unavailable'));
 assert.equal(await p.evaluate(()=>localStorage.getItem('yahtzee.turnDevice')),null);
 await b.click();
 await p.waitForSelector('[data-device-alerts][aria-pressed=true]');
 await b.click();
 await p.waitForFunction(()=>document.querySelector('#result').textContent==='Turn alerts off');
 assert.deepEqual(actions,['enable','enable','disable']);
 console.log('PASS gated menu, simulated permission denial, failed binding, enable and disable');
}finally{await browser.close()}
