import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site=process.env.OFFLINE_SITE || 'http://127.0.0.1:'+(process.env.SITE_PORT || 4173)+'/yahtzee/offline.html';
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const flat of [false,true]) {
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
    if (flat) await page.route('**/dice-scene.js',route=>route.abort());
    await page.goto(site);
    await page.getByRole('button',{name:'Start match'}).click();
    const saved=()=>page.evaluate(async()=>(await (await import('./offline-game.js')).loadOfflineGame()).turn);
    const before=await saved();
    const open=page.getByRole('button',{name:'Show dice'});
    await open.tap();
    const dialog=page.getByRole('dialog',{name:'Dice tray'});
    const stage=dialog.locator('.dice-focus-stage');
    await dialog.locator('.dice-focus-stage[data-scene="'+(flat?'flat':'webgl')+'"]').waitFor();
    assert.equal(await stage.getAttribute('data-idle'),'true','the first-roll tray has decorative dice');
    const dice=stage.locator('.dice-focus-die');
    assert.equal(await dice.evaluateAll(items=>items.filter(d=>!d.hidden && d.disabled && d.getAttribute('aria-hidden')==='true').length),5);
    async function range() {
      return page.evaluate(async flat=>{
        const die=document.querySelector('.dice-focus-die');
        const body=flat ? die.querySelector('.dice-focus-face') : die;
        const positions=[];
        const start=performance.now();
        await new Promise(resolve=>{
          function tick(t) {
            const box=body.getBoundingClientRect();
            positions.push(box.y+box.height/2);
            if(t-start>950) resolve(); else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
        return Math.max(...positions)-Math.min(...positions);
      },flat);
    }
    assert.ok(await range()>2,'idle dice dance before the first roll');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.ok(await range()<.2,'reduced motion presents static idle dice');
    await dialog.getByRole('button',{name:'Back to scorecard'}).tap();
    assert.equal(await page.locator('.dice-focus-stage[data-idle="true"]').count(),0);
    await open.tap();
    assert.deepEqual(await saved(),before,'idle display and dismissal do not change the saved turn');
    await dialog.getByRole('button',{name:/Roll dice/}).tap();
    await stage.locator('.dice-focus-die:enabled').first().waitFor();
    assert.notEqual(await stage.getAttribute('data-idle'),'true');
    const rolled=await saved();
    assert.equal(rolled.rolls,1);
    assert.deepEqual(await dice.evaluateAll(items=>items.map(d=>Number(d.querySelector('.dice-focus-face').dataset.value))),rolled.dice);
    await page.close();
    console.log('PASS '+(flat?'flat':'WebGL')+' idle dance, reduced motion, dismissal, saved-state continuity and first roll');
  }
} finally {await browser.close();}
