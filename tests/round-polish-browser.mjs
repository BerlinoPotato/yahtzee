import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,args:['--enable-unsafe-swiftshader']});
try{
 const p=await browser.newPage({viewport:{width:360,height:780}});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(8000);
 await p.goto(process.env.OFFLINE_SITE||'http://127.0.0.1:4176/yahtzee/offline.html');
 await p.waitForSelector('[data-ready=true]',{state:'attached'});
 await p.evaluate(async()=>{
   const {newOfflineGame}=await import('./offline-game.js');
   const ui=(await import('./round-ui.js')).createRoundUI();
   window.sample=(category,dice,upper,repeat)=>{
     const game=newOfflineGame({playerName:'Bee',robotCount:1,openingRoll:false});
     game.turn.dice=dice;
     game.turn.rolls=1;
     const player=game.players[0];
     if(upper)player.scores=[0,1,2,3,5].map(category=>({category,round:1,value:3*(category+1)}));
     if(repeat)player.scores.push({category:11,value:50,round:1});
     ui.confirmScore({game,player,category,accept:()=>{throw Error('unexpected confirmation')}});
   };
 });
 const panel=p.locator('.confirm-layer');
 for(const [category,dice,upper,repeat,value,bonuses] of [
   [11,[5,5,5,5,5],false,false,50,[]],
   [4,[5,5,5,5,5],true,true,25,['+35','+100']],
   [4,[5,5,5,5,5],false,true,25,['+100']],
   [4,[5,2,5,1,5],true,false,15,['+35']],
   [2,[3,3,1,2,3],false,false,9,[]],
   [8,[1,2,3,4,5],false,false,0,[]]
 ]){
   await p.evaluate(args=>window.sample(...args),[category,dice,upper,repeat]);
   assert.deepEqual(await panel.locator('button').allTextContents(),['Confirm '+value,'Cancel']);
   assert.equal(await panel.locator('.solid').count(),5);
   assert.equal(await panel.locator('.cell-points').innerText(),String(value));
   assert.doesNotMatch(await panel.innerText(),/count|total/i);
   assert.deepEqual(await panel.locator('.reward b').allTextContents(),bonuses);
   await panel.locator('canvas').first().waitFor();
   assert.equal(await panel.locator('h2').evaluate(h=>getComputedStyle(h).outlineStyle),'none');
   await p.keyboard.press('ArrowUp');
   assert.equal(await panel.locator('h2').evaluate(h=>getComputedStyle(h).outlineStyle),'solid');
   const confirm=panel.locator('[data-online=confirm]'),cancel=panel.locator('[data-back]');
   const left=await confirm.boundingBox(),right=await cancel.boundingBox();
   assert.ok(left.x+left.width<right.x && left.width>right.width*1.9);
   assert.equal(left.height,68);
   assert.equal(await cancel.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(255, 225, 229)');
   for(const button of [confirm,cancel]){
     await p.keyboard.press('Tab');
     assert.ok(await button.evaluate(b=>b===document.activeElement));
   }
   for(const button of [confirm,cancel]){
     const {x,y}=await button.boundingBox();
     await p.mouse.move(x+12,y+12);await p.mouse.down();await p.mouse.move(x+12,y+45,{steps:8});await p.mouse.up();
     assert.ok(await panel.isVisible());
   }
   await cancel.click();
 }
 for(const [width,height] of [[320,568],[740,360]]){
   await p.setViewportSize({width,height});
   await p.evaluate(()=>window.sample(4,[5,5,5,5,5],true,true));
   const box=await panel.locator('[data-online=confirm]').boundingBox();
   assert.equal(box.height,height<400?56:68);
   assert.ok(box.y>=0&&box.y+box.height<=height);
   assert.ok(await panel.evaluate(d=>d.scrollWidth===d.clientWidth));
   await panel.locator('[data-back]').click();
 }
 assert.deepEqual(errors,[]);
 console.log('Six score previews, five dice, keyboard focus and drag safety passed');
}finally{await browser.close()}
