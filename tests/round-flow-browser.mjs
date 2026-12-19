import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,args:['--enable-unsafe-swiftshader']});
try{
const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5500);
await p.addInitScript(()=>{
  window.tones=[];window.clips=[];
  const tone=OscillatorNode.prototype.start,clip=AudioBufferSourceNode.prototype.start;
  OscillatorNode.prototype.start=function(...args){tones.push(this.frequency.value);return tone.apply(this,args)};
  AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer)clips.push(this.buffer.duration);
    return clip.apply(this,args);
  };
});
await p.goto(process.env.OFFLINE_SITE || 'http://127.0.0.1:4176/yahtzee/offline.html');
await p.waitForSelector('[data-ready=true]',{state:'attached'});
await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
await p.context().setOffline(true);
await p.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'3'}).click();
await p.getByRole('button',{name:'Start match'}).click();
await p.waitForSelector('.gridroll [data-draw]');
assert.equal(await p.locator('.gridroll button').count(),4);
await p.waitForSelector('.gridroll canvas');
await p.reload();
const state=()=>p.evaluate(async()=> (await import('./offline-game.js')).loadOfflineGame());
for(let n=0;n<20;n++){
 const button=p.locator('[data-draw],[data-advance]').first();
 await button.waitFor();
 const label=await button.innerText();
 await button.click();
 if(label.includes('Start round'))break;
 // Wait for the saved draw before targeting the next control.
 await p.waitForFunction(previous=>document.querySelector('[data-draw],[data-advance]')?.innerText!==previous,label);
}
await p.waitForSelector('[data-dice-action=roll][data-roll-unavailable=false]',{timeout:24000});
assert.equal((await p.locator('.dice-throw-right').boundingBox()).height,(await p.locator('.dice-tray').boundingBox()).height);
assert.ok(await p.evaluate(()=>clips.length>0));
await p.click('[data-dice-action=roll]');
const cell=p.locator('[data-online=select]:enabled').first();
await cell.click();
await p.waitForSelector('.confirm-layer canvas');
const before=await state();
const panel=p.locator('.confirm-layer');
const pos=await panel.boundingBox();
assert.ok(Math.abs(pos.y+pos.height/2-422)<1);
await panel.locator('h2').press('ArrowDown');
const moved=await panel.boundingBox();
assert.ok(Math.abs(moved.y-pos.y-12)<1);
assert.equal(await panel.locator('.earned').count(),0);
await p.click('.confirm-layer [data-back]');
assert.deepEqual(await state(),before);
await cell.click();
assert.equal((await panel.boundingBox()).y,moved.y);
assert.equal(await panel.locator('button').count(),2);
const hand=await panel.locator('.hand3').boundingBox();
await p.mouse.move(hand.x+100,hand.y+35);
await p.mouse.down();await p.mouse.move(hand.x+100,hand.y-10,{steps:6});await p.mouse.up();
assert.ok(Math.abs((await panel.boundingBox()).y-moved.y+45)<1);
await p.click('.confirm-layer [data-online=confirm]');
await p.waitForFunction(async()=> (await import('./offline-game.js')).loadOfflineGame().then(g=>g.players[0].scores.length===1));
await p.waitForSelector('[data-dice-action=roll][data-roll-unavailable=false]',{timeout:24000});
await p.locator('.solo-score-table thead th').nth(2).click();
assert.equal(await p.locator('#restart-game').isVisible(),false);
await p.locator('#profile-strategy label').filter({hasText:'Competitive'}).click();
await p.click('#robot-form [type=submit]');
await p.waitForSelector('#offline-settings',{state:'hidden'});
assert.equal((await state()).players[1].strategy,'competitive');
await p.waitForFunction(()=>tones.includes(485)&&tones.includes(659)&&tones.includes(988));
await p.evaluate(async()=>{
  window.ui=(await import('./round-ui.js')).createRoundUI();
  window.showPodium=async (winner,muted=false)=>{
    const game=await (await import('./offline-game.js')).loadOfflineGame();
    localStorage.setItem('yahtzee.live.audio',JSON.stringify({enabled:!muted,volume:0.25}));
    game.players.forEach((player,i)=>{player.scores=[{round:1,category:12,value:i===winner?28:12}]});
    ui.showResults({game,round:1,finished:true,own:'0',actions:'',dismiss:ui.closeResults});
  };
});
await p.locator('.solo-score-table thead th').nth(1).press('Enter');
await p.click('#close-settings');
await p.evaluate(()=>showPodium(0));
await p.waitForFunction(()=>clips.includes(7));
const praise=await p.locator('.praise').innerText();
await p.click('[data-podium-action=dismiss]');
await p.evaluate(()=>showPodium(1));
assert.notEqual(await p.locator('.praise').innerText(),praise);
await p.waitForFunction(()=>clips.some(n=>Math.abs(n-3.6)<.01));
const count=await p.evaluate(()=>clips.length);
await p.evaluate(()=>showPodium(0,true));
assert.equal(await p.evaluate(()=>clips.length),count);
await p.evaluate(()=>ui.destroy());
assert.deepEqual(errors,[]);
console.log('PASS offline draw, reload, robots, cancel, confirm, placement, isolated profile, select and confirm sounds, both result cues and mute');
}finally{await browser.close()}
