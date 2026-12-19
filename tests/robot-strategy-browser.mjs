import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const ctx=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce',hasTouch:true});
  const page=await ctx.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const url=process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html';
  await page.goto(url);
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload();
  const setup=page.locator('#offline-setup');
  await setup.waitFor();
  const count=n=>setup.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:String(n)});
  assert.equal(await setup.getByRole('radio').count(),11);
  await count(5).tap();
  assert.equal(await setup.locator('svg[aria-hidden=true]').count(),30);
  const pick=(robot,name)=>setup.getByRole('group',{name:robot,exact:true}).getByRole('radio',{name,exact:true});
  await pick('Pip','Balanced').press('ArrowRight');
  assert.ok(await pick('Pip','Conservative').isChecked());
  await pick('Dot','Aggressive').tap();
  await pick('Ace','Bonus Hunter').tap();
  await pick('Clover','Opportunist').tap();
  await pick('Lucky','Competitive').tap();
  await count(1).tap();
  assert.equal(await setup.getByRole('radio').count(),11);
  await count(5).tap();
  assert.ok(await pick('Lucky','Competitive').isChecked());
  for(const width of [320,390,1050]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await setup.locator('input:checked + span').evaluateAll(nodes=>nodes.length===6 &&
      nodes.every(n=>getComputedStyle(n).backgroundColor==='rgb(201, 235, 216)' && n.scrollWidth<=n.clientWidth)));
  }
  await setup.getByLabel('Rounds').fill('1');
  await setup.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(page);
  await page.locator('.solo-score-table').waitFor();
  const saved=()=>page.evaluate(async()=> (await import('./offline-game.js')).loadOfflineGame());
  const styles=['conservative','aggressive','bonus','opportunist','competitive'];
  await page.reload();
  await page.locator('.solo-score-table').waitFor();
  assert.deepEqual((await saved()).players.slice(1).map(p=>p.strategy),styles);
  const other=await browser.newPage();
  await other.goto(url);
  await other.locator('#offline-setup').waitFor();
  assert.ok(await other.getByRole('radio',{name:'Balanced'}).isChecked());
  await other.close();
  for(let i=0;i<13;i++){
    await page.waitForFunction(()=>document.querySelector('[data-dice-action="roll"]')?.dataset.rollUnavailable==='false' ||
      document.querySelector('[data-dice-action="roll"]:not([data-roll-unavailable]):enabled'));
    await page.locator('[data-dice-action=roll]').click();
    await page.locator('[data-online=select]:enabled').first().click();
    await page.locator('[data-online=confirm]').click();
  }
  await page.waitForSelector('.result-layer');
  assert.equal(await page.locator('.rankline > div').count(),3);
  assert.ok((await saved()).players.every(p=>new Set(p.scores.map(s=>s.category)).size===13));
  await page.getByLabel('Additional rounds').fill('1');
  await page.getByRole('button',{name:'Next round'}).click();
  await startAsHuman(page);
  await page.waitForFunction(()=>document.querySelector('#offline-progress').textContent.includes('Round 2 of 2'));
  assert.deepEqual((await saved()).players.slice(1).map(p=>p.strategy),styles);
  assert.deepEqual(errors,[]);
  console.log('PASS strategy selections, isolated default, offline reload, 78 turns and extension');
} finally {await browser.close()}
