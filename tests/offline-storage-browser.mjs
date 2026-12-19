import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
try {
  const context = await browser.newContext();
  const origin = 'http://localhost:9876';
  await context.route(origin + '/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') return route.fulfill({contentType: 'text/html', body: '<title>Offline storage</title>'});
    if (!['/offline-game.js', '/js/robot-strategy.mjs', '/js/dice-scoring.mjs', '/js/dice-sets.mjs'].includes(pathname)) return route.abort();
    await route.fulfill({contentType: 'application/javascript',
      body: await readFile(new URL('..' + pathname, import.meta.url))});
  });
  const a = await context.newPage();
  const b = await context.newPage();
  async function connect(page) {
    await page.goto(origin);
    await page.evaluate(async () => { window.api = await import('/offline-game.js'); });
  }
  await Promise.all([connect(a), connect(b)]);
  const load = page => page.evaluate(() => window.api.loadOfflineGame());
  assert.equal(await load(a), null);
  const match = await a.evaluate(() => window.api.createOfflineGame({playerName: 'Sam', robotCount: 2, rounds: 50}));
  async function doubleSubmit(snapshot, action) {
    const results = await Promise.allSettled([a,b].map(page => page.evaluate(
      ([game, move]) => window.api.applyOfflineAction(game, move), [snapshot, action])));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.match(results.find(result => result.status === 'rejected').reason.message, /changed in another tab/);
    const committed = results.find(result => result.status === 'fulfilled').value;
    assert.equal(committed.version, snapshot.version + 1);
    assert.deepEqual(await load(b), committed);
    return committed;
  }
  const rolled = await doubleSubmit(match, {type: 'roll'});
  const held = await a.evaluate(game => window.api.applyOfflineAction(game, {type: 'hold', index: 3}), rolled);
  await connect(a);
  assert.deepEqual(await load(a), held);
  const category = await a.evaluate(game => window.api.offlineScoreOptions(game)[0].category, held);
  const scored = await doubleSubmit(held, {type: 'score', category});
  assert.equal(scored.players[0].scores.length, 1);
  assert.equal(scored.turn.slot, '1');
  const robot = await doubleSubmit(scored, {type: 'robot'});
  await connect(b);
  assert.equal(robot.turn.rolls, 1);
  assert.deepEqual(await load(b), robot);
  await assert.rejects(a.evaluate(game => window.api.createOfflineGame({
    playerName: 'replacement', robotCount: 1, rounds: 1}, game), robot), /Finish the saved match/);
  assert.deepEqual(await load(a), robot);
  console.log('IndexedDB preserves human and robot moves across reloads and serializes concurrent rolls and confirmations.');
} finally { await browser.close(); }
