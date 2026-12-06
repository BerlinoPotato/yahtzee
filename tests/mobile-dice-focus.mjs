import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const flat of [false,true]) {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:flat ? 'reduce' : 'no-preference'});
    await page.route('https://test.invalid/**', async route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (!name) return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="dice-table.css"><link rel="stylesheet" href="dice-focus.css"><main id="app"><button class="dice-focus-open">Show dice</button><div class="dice-play-area">Rail dice</div><div class="online-fallback">Fallback dice</div></main>'});
      if (flat && name === 'dice-scene.js') return route.abort();
      const file = await readFile(new URL('../'+name,import.meta.url)).catch(()=>null);
      return file ? route.fulfill({contentType:name.endsWith('.css') ? 'text/css':'text/javascript',body:file}) : route.fulfill({status:404,body:''});
    });
    await page.goto('https://test.invalid/');
    await page.evaluate(async()=>{
      const {mountDiceFocus} = await import('./dice-focus.js');
      window.requests=[];
      window.widget=mountDiceFocus(document.querySelector('button'),{
        onThrow:()=>requests.push('roll'), onSelect:index=>requests.push(index)
      });
      window.state={active:true,turnId:'A',rollId:'',dice:[],held:[],rollsRemaining:3,canRoll:true,canHold:false};
      widget.render(state);
    });
    const opener=page.getByRole('button',{name:'Show dice'});
    const entry = await opener.boundingBox();
    assert.ok(entry.width>=120 && entry.height>=70,'Show dice has a large touch target on a 390px phone');
    assert.ok(entry.y>700 && entry.y+entry.height<=844 && entry.x>=0 && entry.x+entry.width<=390);
    await opener.click();
    for (const selector of ['.dice-play-area','.online-fallback','.dice-focus-open']) {
      assert.equal(await page.locator(selector).isVisible(),false,'hidden background control '+selector);
    }
    const dialog=page.getByRole('dialog');
    // Wait for the chosen renderer before timing real pointer input. GPU startup
    // on a busy test runner can consume the entire long-press interval.
    await dialog.locator('.dice-focus-stage[data-scene="'+(flat?'flat':'webgl')+'"]').waitFor();
    const back=dialog.getByRole('button',{name:/^Back\b/i});
    const backBox=await back.boundingBox();
    assert.ok(backBox && backBox.width>=44 && backBox.height>=44,'Back is visible at touch size before keyboard focus');
    await back.click();
    assert.equal(await dialog.count(),0);
    await opener.click();
    const roll=dialog.getByRole('button',{name:/Roll dice/});
    await roll.click({button:'right'});
    await dialog.getByRole('button',{name:'Reset button position'}).click();
    const box=await roll.boundingBox();
    assert.ok(box.width>=120 && box.height>=70,'large floating Roll target');
    assert.equal(await roll.locator('small').textContent(),'3 left');
    assert.match(await dialog.evaluate(d=>getComputedStyle(d,'::backdrop').backgroundImage),/gradient/);
    await page.mouse.move(box.x+32,box.y+32);
    await page.mouse.down();
    await page.mouse.move(60,180,{steps:4});
    await page.mouse.up();
    const moved = await roll.boundingBox();
    assert.ok(moved.x < 100 && moved.y < 220,'drag moved the Roll button before the long press');
    await roll.hover();
    await page.mouse.down();
    const hide = dialog.getByRole('button',{name:'Hide dice'});
    await hide.waitFor();
    await page.mouse.up();
    await hide.click();
    await opener.click();
    assert.ok((await roll.boundingBox()).x<100);
    assert.deepEqual(await page.evaluate(()=>requests),[]);
    await roll.click();
    assert.deepEqual(await page.evaluate(()=>requests),['roll']);
    await page.evaluate(()=>widget.render(Object.assign(state,{dice:[2,5,4,1,6],held:Array(5).fill(false),rollsRemaining:2,rollId:'A/1',rollAt:Date.now(),settlesAt:Date.now()+700,canRoll:false})));
    if (!flat) await page.locator('.dice-focus-stage[data-scene="webgl"]').waitFor();
    await page.waitForTimeout(850);
    await page.evaluate(()=>widget.render(Object.assign(state,{canRoll:true,canHold:true})));
    const die=dialog.getByRole('button',{name:'Hold die 2, 5'});
    const before=await die.boundingBox();
    await die.click();
    assert.deepEqual(await page.evaluate(()=>requests),['roll',1]);
    await page.evaluate(()=>{state.held[1]=true; widget.render(state);});
    const kept=dialog.getByRole('button',{name:'Release die 2, 5'});
    assert.equal(await kept.getAttribute('aria-pressed'),'true');
    assert.deepEqual(await kept.boundingBox(),before);
    const badge = kept.locator('.dice-held-check');
    const badgeBox = await badge.boundingBox();
    assert.ok(badgeBox.width >= before.width * 0.44 && badgeBox.width >= 38,
      'the held check is large enough to read on a full-size die');
    assert.equal(await badge.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(57, 245, 117)');
    if (!flat) assert.deepEqual(await dialog.locator('[data-face]').evaluateAll(ds=>ds.map(d=>Number(d.dataset.face))),[2,5,4,1,6]);
    const touch=await page.context().newCDPSession(page);
    async function swipe(from,to) {
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:375,y:from}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:375,y:to}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    await swipe(110,230);
    assert.ok(await dialog.isVisible(),'downward swipe leaves the hand open');
    await swipe(230,110);
    await dialog.waitFor({state:'hidden'});
    assert.ok(await page.locator('.dice-play-area').isVisible() && await opener.isVisible());
    await opener.tap();
    await dialog.waitFor({timeout:2000});
    assert.deepEqual(await kept.boundingBox(),before);
    await page.evaluate(()=>widget.render(Object.assign(state,{active:false,turnId:'B'})));
    assert.equal(await dialog.count(),0);
    assert.equal(await opener.count(),0);
    await page.evaluate(()=>widget.destroy());
    assert.equal(await page.locator('dialog').count(),0);
    await page.close();
    console.log('PASS mobile dice gestures, authority, stationary hold, reopen and cleanup, '+(flat?'flat reduced motion':'WebGL'));
  }
} finally { await browser.close(); }
