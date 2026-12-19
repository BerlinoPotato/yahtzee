import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage({viewport:{width:430,height:932},hasTouch:true,reducedMotion:'reduce'});
  const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html';
  await page.addInitScript(()=>localStorage.setItem('yahtzee.rollSide','left'));
  const devtools=await page.context().newCDPSession(page);
  await devtools.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:26,bottom:16,left:0,right:0}});
  await page.goto(site);
  await page.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(page);
  const roll = page.locator('.dice-throw-right'), opener = page.locator('.offline-dice-opener');
  const totals = page.locator('#offline-card tbody tr').last().locator('th');
  const settings = page.locator('#offline-settings');
  await opener.waitFor();
  assert.equal(await roll.getAttribute('data-corner'),'top-left','saved left side migrates');
  assert.ok((await roll.boundingBox()).y>=26);
  assert.equal(await opener.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  await totals.tap();
  assert.equal((await opener.boundingBox()).width,132);
  await opener.hover();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.offline-dice-opener')).pointerEvents==='none');
  await opener.press('Shift+F10');
  await page.locator('#offline-options').click();
  const tray = page.locator('#offline-rail .dice-tray');
  const trayHeight = (await tray.boundingBox()).height;
  const summaryHeight = (await totals.boundingBox()).height;
  await settings.getByLabel('Table layout').selectOption('tray');
  assert.ok((await tray.boundingBox()).height > trayHeight);
  assert.ok((await totals.boundingBox()).height < summaryHeight);
  await settings.getByRole('button',{name:'Bottom',exact:true}).click();
  await settings.locator('#offline-roll-position').selectOption('top-left');
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  const rail = page.locator('#offline-rail'), card = page.locator('#offline-card');
  const cb = await card.boundingBox(), rb=await rail.boundingBox();
  assert.ok(rb.y>=cb.y+cb.height-2 && cb.y>=26,JSON.stringify({cb,rb}));
  const bottomTray=await tray.boundingBox();
  assert.ok(Math.abs(rb.y+rb.height-932)<=2 && Math.abs(bottomTray.y+bottomTray.height-932)<=2);
  let box=await roll.boundingBox();
  assert.ok(box.x<12 && box.y===26 && box.width>=98);
  await page.mouse.move(box.x+20,box.y+20);
  await page.mouse.down();
  await page.mouse.move(228,330,{steps:8});
  await page.mouse.up();
  box=await roll.boundingBox();
  assert.ok(Math.abs(box.x-208)<2 && Math.abs(box.y-310)<2,JSON.stringify(box));
  await roll.press('Shift+ArrowDown');
  assert.equal((await roll.boundingBox()).y,box.y+40);
  await page.reload();
  await roll.waitFor();
  assert.equal((await roll.boundingBox()).y,box.y+40);
  assert.equal(await page.locator('body').getAttribute('data-layout'),'tray');
  assert.equal(await roll.locator('.rail-rolls').innerText(),'3');
  await page.setViewportSize({width:320,height:320});
  await page.waitForFunction(()=>document.querySelector('.dice-throw-right').getBoundingClientRect().bottom<=304);
  await roll.click();
  await roll.locator('.rail-rolls').filter({hasText:'2'}).waitFor();
  await page.setViewportSize({width:430,height:932});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const area=page.locator('#offline-rail .dice-play-area');
  async function dragTo(x,y) {
    const box=await roll.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(x,y,{steps:8});
    await page.mouse.up();
  }
  async function assertSide(side) {
    const b=await roll.boundingBox(), t=await tray.boundingBox();
    assert.ok(side==='left' ? b.x+b.width<=t.x : t.x+t.width<=b.x,JSON.stringify({side,b,t}));
    assert.ok(b.y+b.height/2>=t.y && b.y+b.height/2<=t.y+t.height);
  }
  for (const side of ['left','right']) {
    const r=await area.boundingBox();
    await dragTo(r.x+r.width*(side==='left'?0.25:0.75),r.y+r.height/2);
    await assertSide(side);
    assert.equal(await roll.locator('.rail-rolls').innerText(),'2');
  }
  await page.reload();
  await roll.waitFor();
  await assertSide('right');
  await page.setViewportSize({width:640,height:360});
  await assertSide('right');
  await roll.press('Shift+F10');
  await settings.getByRole('button',{name:'Top',exact:true}).click();
  await settings.locator('#offline-roll-position').selectOption('tray-left');
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  await assertSide('left');
  await dragTo(250,210);
  assert.ok((await tray.boundingBox()).width>(await area.boundingBox()).width-30);
  assert.equal(await roll.locator('.rail-rolls').innerText(),'2');
  for (const saved of [{dock:'top',corner:'top-left'}, {dock:'top',point:[36,34]}]) {
    await page.evaluate(value=>localStorage.setItem('yahtzee.offline.placement',JSON.stringify(value)),saved);
    await page.reload();
    await roll.waitFor();
    await assertSide('left');
    const targets=page.locator('#offline-rail .dice-tap');
    assert.equal(await targets.count(),5);
    for (const target of await targets.all()) {
      const pressed=await target.getAttribute('aria-pressed');
      await target.tap();
      const index=await target.getAttribute('data-dice-index');
      await page.locator('.dice-tap[data-dice-index="'+index+'"][aria-pressed="'+(pressed!=='true')+'"]').waitFor();
    }
  }
  await page.setViewportSize({width:430,height:932});
  await page.evaluate(()=>localStorage.setItem('yahtzee.offline.placement',JSON.stringify({dock:'top',corner:'',side:'',point:[153,850]})));
  await page.reload();
  await roll.waitFor();
  await roll.press('Shift+F10');
  await settings.getByRole('button',{name:'Bottom',exact:true}).click();
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  await assertSide('left');
  await roll.press('ArrowRight');
  await assertSide('right');
  const touched=await roll.boundingBox();
  const touchPoints=[{x:touched.x+touched.width/2,y:touched.y+touched.height/2}];
  await devtools.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
  await devtools.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:190,y:340}]});
  await devtools.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await assertSide('right');
  await page.mouse.move(touchPoints[0].x,touchPoints[0].y);
  await page.mouse.down();
  await settings.waitFor();
  await page.mouse.up();
  await settings.locator('#offline-roll-position').selectOption('');
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  assert.ok((await roll.boundingBox()).y+(await roll.boundingBox()).height<=(await tray.boundingBox()).y);
  assert.equal(await roll.locator('.rail-rolls').innerText(),'2');
  console.log('PASS dock over free point, arrow relocation, cancelled touch drag, long press and free preset');
  console.log('PASS saved corner and free-point migration, five tappable dice');
  console.log('PASS left/right snap, roll count, reload, rotation, keyboard placement, dock change and release');
  console.log('PASS offline totals reveal, keyboard menu, bottom dock, corner relocation, free drag, reload, resize and tap');
} finally { await browser.close(); }
