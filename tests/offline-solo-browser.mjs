import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:' + (process.env.SITE_PORT || 4173) + '/yahtzee/offline.html';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const ctx = await browser.newContext({viewport:{width:390,height:840}, hasTouch:true, reducedMotion:'reduce'});
  await ctx.addInitScript(()=>localStorage.setItem('yahtzee.oneTapScoring','true'));
  const page = await ctx.newPage();
  const errors = [], cloud = [];
  page.on('pageerror', error => errors.push(error.message));
  ctx.on('request', req => {
    if (/firebase-provider|firebase-sdk|online-provider|googleapis|firebaseio|online-screen/.test(req.url())) cloud.push(req.url());
  });
  const open = await page.goto(site);
  assert.equal(open.status(),200,'offline entry must be served');
  await page.getByText('Ready for offline play',{exact:true}).waitFor();
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  const setup = page.locator('#offline-setup');
  await setup.getByLabel('Your name').fill('A <B>');
  await setup.getByLabel('Robot opponents').selectOption('3');
  await setup.getByLabel('Rounds').fill('1');
  await setup.getByRole('button',{name:'Start match'}).click();
  const card = page.locator('.solo-score-table');
  await card.waitFor();
  assert.equal(await card.locator('thead small').filter({hasText:'Robot'}).count(),3);
  assert.equal(await card.locator('thead').getByText('A <B>',{exact:false}).count(),1);
  const isolated = await browser.newPage();
  await isolated.goto(site);
  await isolated.locator('#offline-setup').waitFor();
  // Build a complete second-context match through the same saved game commands.
  await isolated.evaluate(async()=>{
    const {createOfflineGame,applyOfflineAction,offlineScoreOptions} = await import('./offline-game.js');
    let saved = await createOfflineGame({playerName:'Finish tester',robotCount:1,rounds:1});
    while (saved.status === 'playing') {
      const move = saved.turn.slot !== '0' ? {type:'robot'} : !saved.turn.rolls ? {type:'roll'} :
        {type:'score',category:offlineScoreOptions(saved)[0].category};
      saved = await applyOfflineAction(saved,move);
    }
  });
  await isolated.reload();
  isolated.once('dialog',prompt=>prompt.dismiss());
  await isolated.getByRole('button',{name:'Finish match'}).click();
  await isolated.getByRole('heading',{name:'Round 1 complete'}).waitFor();
  isolated.once('dialog',prompt=>prompt.accept());
  await isolated.getByRole('button',{name:'Finish match'}).click();
  await isolated.getByRole('heading',{name:'Match finished'}).waitFor();
  await isolated.getByRole('button',{name:'New match'}).click();
  await isolated.getByRole('button',{name:'Back to result'}).click();
  await isolated.getByRole('heading',{name:'Match finished'}).waitFor();
  await isolated.getByRole('button',{name:'New match'}).click();
  isolated.once('dialog',prompt=>prompt.dismiss());
  await isolated.getByRole('button',{name:'Start match'}).click();
  await isolated.reload();
  await isolated.getByRole('heading',{name:'Match finished'}).waitFor();
  assert.ok(await isolated.getByRole('link',{name:'Yahtzee Live'}).isVisible(), 'A reopened finished match has a usable home link');
  await isolated.getByRole('button',{name:'New match'}).click();
  await isolated.getByLabel('Robot opponents').selectOption('2');
  isolated.once('dialog',prompt=>prompt.accept());
  await isolated.getByRole('button',{name:'Start match'}).click();
  await isolated.locator('.dice-throw-right').filter({hasText:'You'}).waitFor();
  assert.equal(await isolated.locator('.solo-score-table thead small').filter({hasText:'Robot'}).count(),2);
  await isolated.close();
  const roll = page.locator('[data-dice-action="roll"]');
  await roll.click();
  const die = page.locator('[data-dice-index="0"]');
  await die.click();
  await page.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
  const face = await die.getAttribute('data-dice-face');
  await page.reload();
  await page.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
  await roll.click();
  const choice = card.locator('[data-online="select"]:enabled').first();
  await choice.waitFor();
  assert.equal(await die.getAttribute('data-dice-face'),face);
  assert.equal(await page.locator('[data-one-tap-scoring]').count(),0);
  await choice.click();
  const preview = await card.locator('[data-online=confirm]').getAttribute('data-id');
  const confirm = card.getByRole('button',{name:/^CONFIRM /});
  const box = await confirm.boundingBox();
  assert.equal(await confirm.innerText(),'CONFIRM');
  assert.ok(box.width>=44 && box.height>=44);
  assert.equal(await card.locator('[data-score-key]').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('yahtzee.oneTapScoring')),'true');
  await page.evaluate(()=>new Promise(resolve=>{
    const observer = new MutationObserver(()=>{ observer.disconnect(); resolve(); });
    observer.observe(document.querySelector('#offline-card'),{childList:true});
    dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  }));
  assert.equal(await card.locator('[data-online=confirm]').getAttribute('data-id'),preview);
  const blockedDuringSave = await card.locator('[data-online="confirm"]:enabled').evaluate(button=>{
    button.click();
    return document.querySelector('[data-dice-action="roll"]').dataset.rollUnavailable === 'true';
  });
  assert.equal(blockedDuringSave,true,'Roll must lock as soon as score confirmation starts');
  await page.waitForFunction(()=>document.querySelector('#offline-progress').textContent.includes('Turn 2 of 13'));
  for (let turn=2; turn<=13; turn++) {
    await page.waitForFunction(()=>document.querySelector('[data-dice-action="roll"]').dataset.rollUnavailable !== 'true');
    await roll.click();
    await choice.click();
    await card.locator('[data-online="confirm"]').click();
  }
  await page.getByRole('heading',{name:'Round 1 complete'}).waitFor();
  assert.equal(await card.locator('[data-score-key]').count(),52);
  await page.getByLabel('Additional rounds').fill('50');
  await page.getByRole('button',{name:'Continue match'}).click();
  await page.waitForFunction(()=>document.querySelector('#offline-progress').textContent.includes('Round 2 of 51'));
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#offline-progress').textContent.includes('Round 2 of 51'));
  await roll.click();
  await choice.click();
  const currentSelection = await card.locator('[data-online="confirm"]').getAttribute('data-id');
  const history = page.getByRole('combobox',{name:'Round history',exact:true});
  await history.selectOption('round-1');
  assert.equal(await card.locator('[data-score-key]').count(),52);
  await history.selectOption('main');
  assert.equal(await card.locator('[data-score-key]').count(),0);
  assert.equal(await card.locator('[data-online="confirm"]').getAttribute('data-id'),currentSelection);
  assert.equal(await page.getByText('Round 2 of 51',{exact:false}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  assert.deepEqual(cloud,[]);
  console.log('PASS offline Solo setup, isolated save, held reroll + reload, 3 robot turns, complete round, 51-round extension and history; finish/cancel/reload/replace finished save.');
} finally { await browser.close(); }
