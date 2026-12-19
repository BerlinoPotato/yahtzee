import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {chromium} from 'playwright';

let browser;
before(async()=>{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined,
    args:['--enable-unsafe-swiftshader']});
});
after(async()=>{ await browser?.close(); });

for (const scene of ['webgl','flat']) {
  test('top compact '+scene+' dice accept touch across each lane until the last roll',async t=>{
    const page=await browser.newPage({viewport:{width:430,height:932},hasTouch:true,
      reducedMotion:'reduce',serviceWorkers:'block'});
    t.after(()=>page.close());
    if (scene==='flat') await page.route('**/dice-scene.js',route=>route.abort());
    await page.goto(process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html');
    await page.getByRole('button',{name:'Start match'}).click();
    await startAsHuman(page);
    const tray=page.locator('#offline-rail .dice-tray[data-dice-scene="'+scene+'"]');
    const roll=page.locator('#offline-rail .dice-throw-right');
    await tray.waitFor();
    for (const remaining of [2,1]) {
      await roll.click();
      await roll.locator('.rail-rolls').filter({hasText:String(remaining)}).waitFor();
      await tray.locator('.dice-tap:enabled').first().waitFor();
      const {x,y,width,height}=await tray.boundingBox();
      const laneWidth=width/5;
      for (let i=0;i<5;i++) {
        const at=(fraction,offset)=>Math.round(x+laneWidth*(i+fraction)+offset);
        for (const [tapX,tapY,held] of [[at(0,2),Math.round(y+3),true],
          [at(1,-2),Math.round(y+height-3),false]]) {
          const hit=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('.dice-tap')?.dataset.diceIndex,[tapX,tapY]);
          assert.equal(hit,String(i),scene+' lane '+i+' at '+[tapX,tapY]+' in '+[x,y,width,height]);
          await page.touchscreen.tap(tapX,tapY);
          await tray.locator('.dice-tap[data-dice-index="'+i+'"][aria-pressed="'+held+'"]').waitFor({timeout:2200});
        }
      }
    }
    await roll.click();
    await roll.locator('.rail-rolls').filter({hasText:'0'}).waitFor();
    assert.equal(await tray.locator('.dice-tap:disabled').count(),5);
  });
}
