import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {startAsHuman} from './offline-draw.mjs';

const site='http://127.0.0.1:'+(process.env.SITE_PORT||4175)+'/yahtzee/offline.html';
const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  await page.addInitScript(()=>{
    window.engines=[];
    window.clips=0;
    window.AudioContext=class extends AudioContext {
      constructor(){super();engines.push(this)}
      createBufferSource(){
        const source=super.createBufferSource(), start=source.start.bind(source);
        source.start=(...args)=>{if(source.buffer?.duration!==1)window.clips++;return start(...args)};
        return source;
      }
    };
  });
  await page.goto(site);
  await page.getByLabel('Your name').fill('Bee');
  await page.getByRole('button',{name:'Start match'}).tap();
  await startAsHuman(page);
  const roll=page.locator('.dice-throw-right').filter({hasText:'Bee'});
  await roll.waitFor();
  await page.evaluate(()=>{window.away=true;Object.defineProperty(document,'hidden',{get:()=>away});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>engines.some(c=>c.state==='suspended'));
  await page.evaluate(()=>{window.away=false;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>engines.every(c=>c.state!=='suspended'));
  await roll.tap();
  await page.waitForTimeout(1600);
  const before=await page.evaluate(async()=>{
    await Promise.all(engines.filter(c=>c.state==='running').map(c=>c.close()));
    return {clips,count:engines.length};
  });
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await page.waitForFunction(n=>engines.length>n,before.count);
  assert.equal(await page.evaluate(()=>clips),before.clips);
  await roll.tap();
  await page.waitForFunction(n=>clips>n,before.clips);
  await page.locator('[data-online="select"][data-id="12"]').first().tap();
  await page.locator('.confirm-layer [data-online="confirm"]').tap();
  await page.waitForFunction(()=>document.querySelector('#offline-title')?.textContent.includes('is playing'));
  await page.reload();
  await page.waitForFunction(()=>window.clips>0);
  console.log('PASS robot roll on reload without input');
  console.log('PASS hidden, visible, closed contexts, pageshow, no stale clip and next roll playback.');
}finally{await browser.close()}
