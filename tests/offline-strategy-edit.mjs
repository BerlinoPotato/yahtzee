import {openPreferences} from './offline-draw.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL,args:['--enable-unsafe-swiftshader']});
try {
const p=await b.newPage({viewport:{width:390,height:844}});
p.setDefaultTimeout(9000);
await p.goto(process.env.OFFLINE_SITE || 'http://127.0.0.1:4175/yahtzee/offline.html');
await p.waitForSelector('#offline-setup');
await p.getByText('Ready for offline play',{exact:true}).waitFor();
await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
await p.context().setOffline(true);

await p.evaluate(async()=>{
 const {newOfflineGame}=await import('./offline-game.js');const g=newOfflineGame({openingRoll:false,playerName:'Mali',robotCount:2,rounds:10});
 g.ordinal=3;
 g.players.forEach((x,i)=>{delete x.strategy;x.scores=[{round:1,ordinal:1,category:5,value:[18,12,24][i],extra:0},{round:1,ordinal:2,category:8,value:25,extra:0}]});

 await new Promise((ok,fail)=>{const r=indexedDB.open('yahtzee-offline-solo',1);r.onsuccess=()=>{const tx=r.result.transaction('games','readwrite');tx.objectStore('games').put(g,'current');tx.oncomplete=ok;tx.onerror=fail}})
});await p.reload();await p.waitForSelector('.solo-score-table');await p.waitForSelector('[data-ready=true]',{state:'attached'});await p.waitForTimeout(480);
const bonus=p.locator('#offline-card .sum th').nth(1);
assert.equal(await bonus.innerText(),'Bonus (63) + 35');
const open=()=>p.locator('.solo-score-table thead th').nth(2).click();
await open();
const selected=()=>p.locator('#profile-strategy input:checked').inputValue();
assert.equal(await selected(),'original');
await p.locator('#profile-strategy label').filter({hasText:'Competitive'}).click();
await p.click('#robot-form [type=submit]');
await p.locator('#offline-settings').waitFor({state:'hidden'});
await p.locator('.solo-score-table thead th').nth(1).click();
assert.equal(await p.locator('#profile-strategy:visible').count(),0);
await p.reload();
await open();
assert.equal(await selected(),'competitive');
await p.keyboard.press('Escape');await p.locator('.solo-score-table thead th').nth(3).click();
assert.equal(await selected(),'original');
await p.keyboard.press('Escape');await open();
await p.locator('#profile-strategy label').filter({hasText:'Original'}).click();
await p.click('#robot-form [type=submit]');
await p.locator('#offline-settings').waitFor({state:'hidden'});
await p.reload();
await open();
assert.equal(await selected(),'original');
await p.keyboard.press('Escape');
await p.waitForSelector('[data-ready=true]',{state:'attached'});
for (const variant of [1,2,3]){
  if(variant===3){
    await openPreferences(p);
    await p.selectOption('#offline-roll-speed','3000');
    await p.keyboard.press('Escape');
  }
  await p.click('[data-dice-action=roll]');
  await p.waitForSelector('[data-throw-variant="'+variant+'"]',{state:'attached'});
  await p.waitForSelector('#offline-card [data-online="select"]:enabled');
  assert.ok(await p.locator('.dice-tap').evaluateAll(dice=>dice.length===5 && dice.every(d=>d.dataset.diceRenderedFace===d.dataset.diceFace)));
}
console.log('PASS offline legacy edit, restore, reload, bonus and three throws across 1 and 3 seconds');
} finally {await b.close()}
