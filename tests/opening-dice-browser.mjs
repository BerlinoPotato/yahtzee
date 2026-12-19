import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,args:['--enable-unsafe-swiftshader']});
try {
 for(const seconds of [1,2,3]){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(seconds=>{
    localStorage.setItem('yahtzee.offline.tableOptions',JSON.stringify({'offline-roll-speed':String(seconds*1000)}));
    localStorage.setItem('yahtzee.live.audio',JSON.stringify({enabled:seconds!==2,volume:0.25}));
    window.clips=0;window.frames=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){window.clips++;return start.apply(this,args)};
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      if(this.canvas.closest('.gridroll .rolling'))window.frames++;
      return draw.apply(this,args);
    };
  },seconds);
  await page.goto(process.env.OFFLINE_SITE||'http://127.0.0.1:4176/yahtzee/offline.html');
  await page.waitForSelector('[data-ready=true]',{state:'attached'});
  await page.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'3'}).click();
  await page.getByRole('button',{name:'Start match'}).click();
  const tiles=page.locator('.gridroll button');
  await tiles.first().locator('canvas').waitFor();
  assert.equal(await tiles.count(),4);
  await page.locator('[data-draw]').tap();
  await page.locator('.rolling canvas').waitFor();
  await page.waitForTimeout(seconds*1000-350);
  assert.equal(await tiles.first().locator('canvas').evaluate(c=>!!c.closest('.rolling')),true);
  await page.locator('[data-advance]').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.opening-die canvas[data-top]').length===4);
  const rolled=await page.evaluate(async()=>{
    const game=await (await import('./offline-game.js')).loadOfflineGame();
    return game.opening.rolls.map(r=>r.face);
  });
  assert.deepEqual(await tiles.locator('canvas').evaluateAll(cs=>cs.map(c=>Number(c.dataset.top))),rolled);
  const [clips,frames]=await page.evaluate(()=>[window.clips,window.frames]);
  assert.ok(frames>8);
  assert.equal(clips,seconds===2?0:4);
  assert.deepEqual(errors,[]);
  console.log('PASS',seconds,'seconds',frames,'frames',clips,'sounds, all four faces match saved draw');
  await page.close();
 }
}finally{await browser.close()}
