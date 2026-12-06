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
  await game.locator('.dice-focus-open').tap();
  await game.locator('.dice-focus-grip').tap();
  const die = game.locator('.dice-focus-die').first();
  await game.locator('.dice-focus-stage[data-scene="webgl"]').waitFor();
  await die.tap();
  await game.locator('.dice-focus-die[aria-pressed="true"]').waitFor();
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
