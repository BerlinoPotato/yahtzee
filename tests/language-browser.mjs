import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startAsHuman,openPreferences} from './offline-draw.mjs';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--mute-audio']});
try {
  const p=await browser.newPage({viewport:{width:360,height:800},reducedMotion:'reduce'});
  p.setDefaultTimeout(6000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const root='http://127.0.0.1:4173/yahtzee/';
  await p.goto(root+'offline.html');
  await p.waitForSelector('[data-ready=true]',{state:'attached'});
  const choose=async lang=>p.locator('[data-language="'+lang+'"]:visible').first().click();
  await choose('th');
  assert.equal(await p.inputValue('[name=playerName]'),'คุณ');
  await choose('en');
  assert.equal(await p.inputValue('[name=playerName]'),'You');
  await p.fill('[name=playerName]','Lucky');
  await choose('th');
  await p.getByText('เริ่มเกม',{exact:true}).click();
  await startAsHuman(p);
  const cats=p.locator('.category');
  assert.equal(await cats.nth(11).innerText(),'ยัตเซ');
  assert.equal(await p.locator('thead th').nth(1).innerText(),'Lucky');
  await p.locator('.dice-throw-right').click();
  await p.waitForSelector('.score-square');
  const hand=()=>p.locator('[data-dice-face]').evaluateAll(ds=>ds.map(d=>d.dataset.diceFace));
  const faces=await hand();
  assert.equal(await p.locator('thead th').nth(2).innerText(),'พิป');
  await openPreferences(p);
  await choose('en');
  assert.equal(await p.locator('#offline-settings-heading').innerText(),'Settings');
  assert.equal(await cats.nth(11).textContent(),'Yahtzee');
  await choose('th');
  await p.click('#close-settings');
  assert.deepEqual(await hand(),faces);
  await p.locator('.score-square[data-id="12"]').click();
  await p.waitForSelector('.confirm-layer');
  assert.equal(await p.locator('.confirm-layer h2').innerText(),'แต้มอิสระ');
  await p.getByText('ยกเลิก',{exact:true}).click();
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector('.score-square');
  assert.deepEqual(await hand(),faces);
  assert.equal(await cats.nth(11).innerText(),'ยัตเซ');
  assert.equal(await p.evaluate(async()=>{await document.fonts.ready;return (await document.fonts.load('700 14px "Noto Sans Thai"','ยัตเซ')).length}),1);
  await p.evaluate(async()=>{
    const {newOfflineGame}=await import('./offline-game.js');
    const ui=(await import('./round-ui.js')).createRoundUI();
    const game=newOfflineGame({playerName:'Lucky Smith',robotCount:1,openingRoll:false});
    game.turn.dice=[5,2,5,1,5];
    game.turn.rolls=1;
    const player=game.players[0];
    player.scores=[0,1,2,3,5].map(category=>({category,round:1,value:3*(category+1)}));
    window.preview={game,player,ui};
    ui.confirmScore({game,player,category:4,accept:()=>false});
  });
  assert.equal(await p.locator('.confirm-layer .primary').innerText(),'ยืนยัน 15');
  assert.equal(await p.locator('.reward b').innerText(),'+35');
  await p.click('.confirm-layer [data-back]');
  await p.evaluate(()=>{
    const {game,ui,player}=window.preview;
    ui.confirmScore({game,player,category:8,accept:()=>false});
  });
  assert.equal(await p.locator('.confirm-layer .primary').innerText(),'ยืนยัน 0');
  await p.click('.confirm-layer [data-back]');
  for(const finished of [false,true]){
    await p.evaluate(finished=>{
      const {game,ui}=window.preview;
      ui.showResults({game,round:1,finished,own:'0',replay:true,actions:'',dismiss:()=>ui.closeResults()});
    },finished);
    assert.equal(await p.locator('.result-layer h2').innerText(),finished?'Lucky Smith ชนะเกมนี้!':'Lucky Smith ชนะรอบนี้!');
    await p.getByText('ดูใบบันทึกคะแนน',{exact:true}).click();
  }
  assert.deepEqual(errors,[]);
  console.log('Offline Thai, EN restore, exact player name, dice continuity, cancel and cached reload passed');
} finally {await browser.close()}
