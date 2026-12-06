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
    await page.getByText('Ready for offline play', {exact:true}).waitFor();
    return page;
  }
  const install = await launch();
  await install.close();
  await ctx.setOffline(true);
  const game = await launch();
  await game.getByLabel('Robot opponents').selectOption('3');
  await game.getByRole('button', {name:'Start match'}).click();
  const openDice = game.getByRole('button',{name:'Show dice'});
  const entry = await openDice.boundingBox();
  assert.ok(entry.width>=120 && entry.height>=70 && entry.y+entry.height<=844);
  await openDice.tap();
  const back = game.getByRole('button',{name:/^Back\b/i});
  const backBox = await back.boundingBox();
  assert.ok(backBox.width>=44 && backBox.height>=44);
  await back.tap();
  await game.getByRole('dialog',{name:'Dice tray'}).waitFor({state:'hidden'});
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
