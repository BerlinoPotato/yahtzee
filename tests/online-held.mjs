import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {identity, adminIdentity, loginAdmin} from './live.mjs';

// Real RTDB and HTTP may deliver the same turn in different orders.
const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const apiOrigin = 'http://127.0.0.1:' + Number(process.env.TEST_API_PORT || 8790);
const endpoint = apiOrigin + '/online/actions';
const id = () => randomBytes(16).toString('hex');
const gameId = id();
const [host,alice,bob] = await Promise.all([adminIdentity(),identity(),identity()]);
let game;
async function action(who,action,details = {}) {
  const result = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+who.token},
    body:JSON.stringify({action,gameId,requestId:id(),version:game?.version,turnId:game?.turn?.id,...details})});
  assert.equal(result.status,200,action);
  game = (await result.json()).public;
}
await action(host,'create',{name:'Held dice check',rounds:6,timerSeconds:0});
assert.equal(game.settings.rollDurationMs,900);
await action(host,'add',{name:'Alice',playerUid:alice.id});
await action(host,'add',{name:'Bo',playerUid:bob.id});
await action(host,'start');
await action(alice,'roll');
assert.equal(game.event.durationMs,900);
assert.equal(game.turn.settlesAt-game.event.at,900);
await new Promise(resolve=>setTimeout(resolve,Math.max(0,game.turn.settlesAt-Date.now()+30)));
for (const index of [1,3]) await action(alice,'hold',{index,held:true});
const first = [...game.turn.dice];
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const actor = await browser.newPage({viewport:{width:390,height:844},hasTouch:true}), watcher = await browser.newPage(), fallback = await browser.newPage();
  if (process.env.TEST_API_PORT) {
    for (const page of [actor,watcher,fallback]) await page.route('**/config.js',async route => {
      const response = await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace('http://127.0.0.1:8790',apiOrigin)});
    });
  }
  let loadRenderer;
  const rendererGate = new Promise(resolve=>{loadRenderer=resolve;});
  await fallback.route('**/dice-table.js', async route=>{await rendererGate; await route.continue();});
  await Promise.all([actor.goto(site+'#online/play/'+gameId+'/'+alice.secret),watcher.goto(site+'#online/main/'+gameId),
    fallback.goto(site+'#online/main/'+gameId)]);
  await Promise.all([loginAdmin(watcher,host),loginAdmin(fallback,host)]);
  await actor.getByRole('heading',{name:'Your turn',exact:true}).waitFor();
  await watcher.getByRole('heading',{name:'Alice’s turn',exact:true}).waitFor();
  const die = (p,i) => p.locator('[data-dice-index="'+i+'"]');
  const faces = page => page.locator('[data-dice-index]').evaluateAll(els => els.map(el=>Number(el.dataset.diceFace)));
  for (const p of [actor,watcher]) {
    await die(p,3).and(p.locator('[data-dice-held="true"]')).waitFor();
    assert.deepEqual(await faces(p),first);
    await p.evaluate(() => {
      window.heldChanges = [];
      const watch = new MutationObserver(records=>{
        for (const r of records) if (r.oldValue !== r.target.dataset.diceFace) window.heldChanges.push(r.target.dataset.diceIndex);
      });
      for (const i of [1,3]) watch.observe(document.querySelector('[data-dice-index="'+i+'"]'),
        {attributes:true,attributeOldValue:true,attributeFilter:['data-dice-face']});
    });
  }
  await fallback.locator('.online-fallback [data-online="hold"][data-id="3"][aria-pressed="true"]').waitFor();
  await fallback.evaluate(()=>{
    const sample = new MutationObserver(()=>{
      const board = document.querySelector('.online-fallback');
      if (board?.textContent.includes('1 roll left') || board?.textContent.includes('1 rolls left')) {
        window.firstRerollLabels = [...board.querySelectorAll('[data-online="hold"]')].map(b=>b.getAttribute('aria-label'));
        sample.disconnect();
      }
    });
    sample.observe(document.querySelector('[data-online-table]'),{childList:true,subtree:true});
  });
  let release;
  const delayed = new Promise(resolve=>{ release=resolve; });
  let committed;
  const received = new Promise(resolve=>{ committed=resolve; });
  await actor.route(endpoint,async route => {
    const response = await route.fetch();
    assert.equal(response.status(),200);
    game = (await response.json()).public;
    committed();
    await delayed;
    await route.fulfill({response});
  });
  assert.equal(await watcher.locator('[data-open-dice]').count(),0);
  assert.equal(await fallback.locator('[data-open-dice]').count(),0);
  await actor.getByRole('button',{name:'Show dice'}).tap();
  const tray = actor.getByRole('dialog',{name:'Dice tray'});
  await tray.getByRole('button',{name:/Roll dice/}).tap();
  await received;
  assert.equal(game.event.durationMs,900);
  assert.equal(game.turn.settlesAt-game.event.at,900);
  assert.equal(game.turn.rolls,2);
  for (const i of [1,3]) assert.equal(game.turn.dice[i],first[i]);
  await fallback.waitForFunction(()=>Array.isArray(window.firstRerollLabels));
  const interim = await fallback.evaluate(()=>window.firstRerollLabels);
  for (const i of [0,2,4]) assert.equal(interim[i],'Die '+(i+1)+' is rolling');
  for (const i of [1,3]) assert.equal(interim[i],'Release die '+(i+1)+', '+first[i]);
  loadRenderer();
  await watcher.waitForFunction(expected=>document.querySelector('[data-dice-rolling="true"]') === null &&
    [...document.querySelectorAll('[data-dice-index]')].map(d=>d.dataset.diceFace).join() === expected,game.turn.dice.join());
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,game.turn.settlesAt-Date.now()+30)));
  await action(alice,'hold',{index:2,held:true});
  await die(actor,2).and(actor.locator('[data-dice-held="true"]')).waitFor();
  assert.equal(await actor.locator('[data-dice-action="roll"]').isDisabled(),true);
  release();
  await actor.locator('[data-dice-action="roll"]:enabled').waitFor();
  for (const p of [actor,watcher]) {
    assert.deepEqual(await faces(p),game.turn.dice);
    assert.equal(await die(p,2).getAttribute('data-dice-held'),'true');
    assert.deepEqual(await p.evaluate(()=>window.heldChanges),[]);
  }
  console.log('PASS local new game, 900 ms roll and reroll, active and spectator headings, stable held dice, late renderer loading, spectator reconciliation and delayed older HTTP acknowledgment.');
} catch (error) {
  console.error(String(error.message).replace(/[a-f0-9]{32}/gi,'[id]'));
  process.exitCode=1;
} finally { await browser.close(); }
