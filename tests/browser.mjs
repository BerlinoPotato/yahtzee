import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { completedGame } from './live.mjs';
import { verifyPrivateLinks } from './link-check.mjs';

const site = 'http://127.0.0.1:4173/yahtzee/';
const api = 'http://127.0.0.1:8787';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
const errors = [];
const action = (page, name) => page.locator('[data-action="' + name + '"]');
const submit = (page, name) => action(page, name).locator('button[type=submit]');
const field = (page, name) => page.locator('[name="' + name + '"]');

async function session(width) {
  const context = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.name));
  page.on('dialog', dialog => dialog.accept());
  return page;
}

async function ensureFits(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page fits viewport');
}

async function inspectMatrix(page) {
  await ensureFits(page);
  const scroller = page.locator('.score-scroll').last();
  await scroller.waitFor();
  assert.ok(await scroller.evaluate(el => {
    const label = el.querySelector('tbody tr th, tbody tr td');
    if (!label || el.scrollWidth <= el.clientWidth) return false;
    const left = label.getBoundingClientRect().left;
    el.scrollLeft = 100;
    const pinned = Math.abs(label.getBoundingClientRect().left - left) < 2;
    el.scrollLeft = 0;
    return pinned;
  }), 'round matrix scrolls with pinned first column');
}

const responseFor = (p, path) => p.waitForResponse(res => res.url() === api + path && res.request().method() === 'POST');
async function rosterSlot(admin, name) {
  await field(admin, 'playerName').fill(name);
  const response = responseFor(admin, '/players');
  await submit(admin, 'add').click();
  const res = await response;
  assert.equal(res.status(), 201);
  return res.json();
}

async function score(player, category, value) {
  await player.locator('input[data-category="' + category + '"]').fill(String(value));
  await submit(player, 'score').click();
}

async function state(id) {
  return (await fetch(api + '/game?id=' + id)).json();
}

try {
  const [admin, a, b, main] = await Promise.all([390, 360, 390, 360].map(session));
  await admin.goto(site);
  await field(admin, 'gameName').fill('Saturday dice');
  await field(admin, 'rounds').selectOption('6');
  const creation = responseFor(admin, '/games');
  await submit(admin, 'create').click();
  const { id, secret: host } = await (await creation).json();
  const alice = await rosterSlot(admin, '');
  const bob = await rosterSlot(admin, 'Bo');
  assert.ok(alice.secret !== bob.secret);
  await Promise.all([a.goto(site + '#play/' + alice.secret), b.goto(site + '#play/' + bob.secret), main.goto(site + '#main/' + id)]);
  const name = '<b>Alice</b>';
  await field(a, 'displayName').fill(name);
  await submit(a, 'name').click();
  await main.getByRole('button', { name, exact: false }).first().waitFor();
  await submit(admin, 'advance').click();
  const input = a.locator('input[data-category="0"]');
  await input.fill('0');
  const poll = a.waitForResponse(res => res.url() === api + '/play');
  await poll;
  assert.equal(await input.inputValue(), '0');
  assert.equal(await submit(admin, 'advance').isEnabled(), false);
  await ensureFits(admin);
  await ensureFits(b);
  await action(a, 'scope').filter({hasText:/all/i}).first().click();
  await inspectMatrix(a);

  // Lose the server acknowledgement after D1 commits. The UI must reconcile from a read.
  await a.route(api + '/score', async route => {
    const committed = await route.fetch();
    assert.equal(committed.status(), 200);
    await route.abort('failed');
  }, {times:1});
  await submit(a, 'score').click();
  await action(a, 'score').waitFor({ state: 'detached' });
  assert.equal((await state(id)).players[0].scores[0].value, 0);
  await a.reload();
  await a.locator('output').first().waitFor();
  assert.equal(await a.locator('input[data-category]:enabled').count(), 0);

  await b.context().setOffline(true);
  await b.locator('input[data-category="11"]').fill('50');
  await submit(b, 'score').click();
  await b.getByRole('button', {name:'Check saved score'}).waitFor();
  assert.equal((await state(id)).players[1].scores.length, 0);
  await b.context().setOffline(false);
  await b.bringToFront();
  await b.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await b.locator('.connection').filter({hasText:/^Live$/}).waitFor();
  await b.getByRole('button', {name:'Confirm & lock round 1'}).waitFor();
  await score(b, 11, 50);
  await main.getByText('50', {exact:true}).first().waitFor();
  const publicMarkup = await main.locator('body').innerHTML();
  for (const secret of [host, alice.secret, bob.secret]) assert.ok(!publicMarkup.includes(secret));
  await action(main,'tab').filter({hasText:name}).first().click();
  await inspectMatrix(main);
  assert.equal(await main.locator('b').filter({hasText:/^Alice$/}).count(), 0);
  await submit(admin, 'advance').click();
  await a.locator('input[data-category="1"]:enabled').waitFor();
  assert.equal(await a.locator('input[data-category="0"]:enabled').count(), 0);
  assert.equal(await a.locator('input[data-category]:enabled').count(), 12);
  await verifyPrivateLinks(admin, api, id, host, bob.id);
  for (const [rounds, size] of [[6,2],[10,3],[13,4]]) {
    const fixture = await completedGame(rounds, size);
    await main.goto(site + '#main/' + fixture.game.id);
    const total = main.locator('output[aria-label="Final score"]').first();
    await total.waitFor();
    if (rounds === 13) {
      assert.equal(await total.textContent(), '509');
      await action(main,'tab').filter({hasText:'Player 1'}).click();
      assert.equal(await total.textContent(), '309');
      await a.goto(site + '#play/' + fixture.slots[0].secret);
      await a.locator('output[aria-label="Final score"]').waitFor();
      assert.equal(await a.locator('output[aria-label="Final score"]').first().textContent(), '309');
    } else {
      await main.getByText(/Tie:/).first().waitFor();
      await action(main,'tab').filter({hasText:'Player 1'}).click();
      assert.equal(await main.locator('td.locked').count(), rounds);
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS four isolated mobile sessions: creation, naming, MAIN, locking, polling, draft, lost reply, offline, reload, advancement, sticky matrix. Completed 6/10/13 rounds with 2/3/4 players, rotation, ties, short cards and totals 309/509.');
} finally {
  await browser.close();
}
