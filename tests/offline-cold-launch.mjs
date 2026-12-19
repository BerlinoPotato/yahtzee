import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:4176/yahtzee/offline.html';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const ctx = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const errors = [];
  ctx.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  async function launch() {
    const page = await ctx.newPage();
    await page.goto(site);
    await page.getByText('Ready for offline play', {exact:true}).waitFor({state:'attached'});
    return page;
  }
  const install = await launch();
  await install.close();
  await ctx.setOffline(true);
  const game = await launch();
  await game.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'3'}).check();
  await game.getByRole('button', {name:'Start match'}).click();
  await startAsHuman(game);
  await game.locator('.dice-throw-right').filter({hasText:'You'}).waitFor();
  const rail = game.locator('[data-player-rail]');
  assert.equal(await rail.count(),1,'Offline Solo uses the shared player dice row');
  assert.equal(await rail.locator('.dice-throw:visible').count(),1);
  assert.equal(await rail.evaluate(el=>getComputedStyle(el).position),'sticky');
  assert.equal((await rail.locator('.dice-tray').boundingBox()).height,76,'66px mobile tray enlarged by 15%');
  await game.evaluate(()=>window.scrollTo(0,320));
  assert.ok(Math.abs((await rail.boundingBox()).y) <= 1,'dice stay at the top while scoring');
  const openDice = game.getByRole('button',{name:'Show dice'});
  await game.locator('.grand-total th').last().tap();
  const entry = await openDice.boundingBox();
  assert.ok(entry.width>=44 && entry.height>=44 && entry.y+entry.height<=844);
  await game.locator('.grand-total th').last().tap();
  await openDice.tap();
  assert.equal(await rail.locator('.dice-play-area').isVisible(),false);
  const back = game.getByRole('button',{name:/^Back\b/i});
  const backBox = await back.boundingBox();
  assert.ok(backBox.width>=44 && backBox.height>=44);
  await back.tap();
  await game.getByRole('dialog',{name:'Dice tray'}).waitFor({state:'hidden'});
  assert.ok(await rail.locator('.dice-play-area').isVisible());
  await game.locator('.grand-total th').last().tap();
  await openDice.tap();
  await game.locator('.dice-focus-grip').tap();
  const die = game.locator('.dice-focus-die').first();
  await game.locator('.dice-focus-stage[data-scene="webgl"]').waitFor();
  await die.tap();
  await game.locator('.dice-focus-die[aria-pressed="true"]').waitFor();
  const badge = die.locator('.dice-held-check');
  assert.equal(await badge.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(57, 245, 117)');
  assert.ok((await badge.boundingBox()).width >= (await die.boundingBox()).width * .44);
  const saved = await die.getAttribute('aria-label');
  await game.close();
  const resume = await launch();
  await resume.locator('.grand-total th').last().tap();
  await resume.locator('.dice-focus-open').tap();
  const kept = resume.locator('.dice-focus-die[aria-pressed="true"]');
  await kept.waitFor();
  assert.equal(await kept.getAttribute('aria-label'),saved);
  await resume.locator('.dice-focus-grip').tap();
  await resume.waitForFunction(() => document.querySelector('.dice-focus-die[aria-pressed="true"]')?.disabled === false);
  assert.equal(await kept.getAttribute('aria-label'),saved);
  assert.deepEqual(errors,[]);
  console.log('PASS cold offline launch, three bots, WebGL throw, checked die, fully closed tab, offline resume and reroll.');
} finally { await browser.close(); }
