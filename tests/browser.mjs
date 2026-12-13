import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { completedGame, readGame, loginAdmin, identity, seedLegacyRoom } from './live.mjs';
import { capturePlayerLink, verifyPrivateLinks } from './link-check.mjs';
import { verifyDisposedWrite } from './disposed-write.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const databaseSocket = /^ws:\/\/127\.0\.0\.1:9000\/\.ws(?:\?|$)/;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const errors = [];
const action = (page, name) => page.locator('[data-action="' + name + '"]');
const submit = (page, name) => action(page, name).locator('button[type=submit]');
const field = (page, name) => page.locator('[name="' + name + '"]');

async function openReview(page) {
  const menu=page.locator('.team-menu > details');
  await menu.waitFor({state:'attached'});
  if (await menu.getAttribute('open')===null) await menu.locator(':scope > summary').click();
  const review=menu.locator('[data-score-review]');
  if (await review.getAttribute('open')===null) await review.locator(':scope > summary').click();
}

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
  const scroller = page.locator('.score-scroll:has(.category-table)').last();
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

async function rosterSlot(admin, id, slot, name) {
  await field(admin, 'playerName').fill(name);
  await submit(admin, 'add').click();
  return capturePlayerLink(admin, id, slot);
}

async function score(player, category, value) {
  await player.locator('input[data-category="' + category + '"]').fill(String(value));
  await submit(player, 'score').click();
}

async function setHidden(page, hidden) {
  await page.evaluate(value => {
    if (value) Object.defineProperty(document, 'hidden', { configurable: true, value });
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

function frameData(message) {
  return typeof message === 'string' && message.startsWith('{') ? JSON.parse(message).d : null;
}

async function dropScoreAcknowledgement(page, id, slot, round) {
  const target = '/games/' + id + '/players/' + slot + '/scores/' + round;
  const lost = { committed: false };
  await page.routeWebSocket(databaseSocket, socket => {
    const server = socket.connectToServer();
    let write;
    socket.onMessage(message => {
      const frame = frameData(message);
      if (frame?.a === 'p' && frame.b?.p === target) write = frame.r;
      server.send(message);
    });
    server.onMessage(message => {
      const frame = frameData(message);
      if (write !== undefined && frame?.r === write && frame.b?.s === 'ok') {
        lost.committed = true;
      } else socket.send(message);
    });
  });
  return lost;
}

try {
  const [admin, a, b, main] = await Promise.all([390, 360, 390, 360].map(session));
  await admin.goto(site);
  await loginAdmin(admin);
  await field(admin, 'gameName').fill('Saturday dice');
  await field(admin, 'rounds').fill('6');
  await submit(admin, 'create').click();
  await admin.waitForURL(/#admin\/[0-9a-f]{32}(?:\/[0-9a-f]{32})?$/);
  const [, columnId] = new URL(admin.url()).hash.split('/');
  const p0 = await rosterSlot(admin,columnId,'0','Alice');
  const p1 = await rosterSlot(admin,columnId,'1','Bo');
  await Promise.all([a.goto(p0.url.href), b.goto(p1.url.href), main.goto(site+'#main/'+columnId)]);
  await loginAdmin(main);
  await submit(admin,'advance').click();
  await a.getByLabel('Game menu',{exact:true}).click();
  await a.locator('.profile-editor summary').click();
  assert.equal(await a.locator('[data-profile-slot]').count(),1);
  assert.equal(await main.locator('[data-profile-slot]').count(),0);
  const ownProfile = a.locator('[data-profile-slot="0"]');
  const png = await a.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]);
  await ownProfile.locator('[name=profilePicture]').setInputFiles({
    name:'player.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')
  });
  await a.getByRole('button',{name:'Save all changes'}).click();
  await main.locator('.standings-table img.player-avatar').waitFor();
  await a.reload();
  await Promise.all([a,b].map(openReview));
  await a.locator('.score-hero img.player-avatar').waitFor();
  await admin.locator('.profile-editor summary').click();
  const hostProfile = admin.locator('[data-profile-slot="0"]');
  await hostProfile.locator('[name=profileName]').fill('Alice at table');
  await hostProfile.locator('[name=removePicture]').check();
  const secondProfile=admin.locator('[data-profile-slot="1"]');
  await secondProfile.locator('label').filter({has:admin.getByRole('radio',{name:'Glacier ice',exact:true})}).click();
  await admin.getByRole('button',{name:'Save all changes'}).click();
  await main.getByRole('img',{name:'Glacier ice dice'}).first().waitFor();
  await a.locator('.score-hero h2').filter({hasText:'Alice at table'}).waitFor();
  await main.locator('.standings-table img.player-avatar').waitFor({state:'detached'});
  console.log('PASS Physical profile image upload, propagation, reload, host rename and image removal in independent sessions.');
  await a.locator('input[data-category="8"]').fill('0');
  await submit(a,'score').click();
  await b.locator('input[data-category="0"]').fill('3');
  await submit(b,'score').click();
  await a.locator('input[data-category="12"]').waitFor();
  assert.equal(await a.locator('input[data-category="8"]').count(),0);
  await field(a,'faces').fill('66666');
  const choice = a.locator('td[data-choice="11"][data-rank="best"]');
  const square = choice.locator('[data-action="assisted"]');
  assert.equal(await a.locator('.category-table thead th').count(),8);
  assert.ok(await square.evaluate(el=>el.offsetWidth >= 48 && el.offsetWidth === el.offsetHeight));
  await square.click();
  const confirmAssisted = a.locator('[data-choice="11"] .inline-confirm');
  await confirmAssisted.waitFor();
  await a.waitForTimeout(3200);
  assert.equal((await readGame(columnId)).players[0].cards[1][2], undefined);
  await confirmAssisted.click();
  await b.locator('input[data-category="12"]').waitFor();
  const firstCard = (await readGame(columnId)).players[0].cards[1];
  assert.equal(firstCard[1].crossed,true);
  assert.equal(firstCard[2].value,50);
  await b.locator('[data-one-tap-scoring]').check();
  await field(b,'faces').fill('12345');
  await b.locator('td [data-action="assisted"][data-id="11"]').click();
  await a.locator('input[data-category="12"]').waitFor();
  assert.equal((await readGame(columnId)).players[1].cards[1][2].crossed,true);
  assert.equal(await submit(admin,'advance').count(),0);
  console.log('PASS new Physical columns: Alice and Bo alternate, a crossed box locks, the next score stays in R1, assisted scoring works.');

  // Continue the original recovery and link-rotation regression on an actual legacy room.
  await Promise.all([a,b,main].map(page=>page.goto('about:blank')));
  const account = await identity();
  const id = randomBytes(16).toString('hex'), host=account.secret;
  await seedLegacyRoom(id,account.id,{name:'Legacy table',max_rounds:6,round:1,status:'setup'});
  await admin.goto(site+'#admin/'+id+'/'+host);
  const alice = await rosterSlot(admin, id, '0', '');
  const bob = await rosterSlot(admin, id, '1', 'Bo');
  assert.ok(alice.secret !== bob.secret);
  const lost = await dropScoreAcknowledgement(a, id, alice.slot, 1);
  await main.goto(site + '#play/' + randomBytes(16).toString('hex'));
  await main.getByRole('heading', { name: 'This link is unavailable' }).waitFor();
  await Promise.all([a.goto(alice.url.href), b.goto(bob.url.href), main.goto(site + '#main/' + id)]);
  const name = '<b>Alice</b>';
  await a.locator('.profile-editor summary').click();
  await field(a, 'profileName').fill(name);
  await a.getByRole('button', {name:'Save all changes'}).click();
  await main.getByRole('button', { name, exact: false }).first().waitFor();
  await submit(admin, 'advance').click();
  await Promise.all([a,b].map(openReview));
  const input = a.locator('input[data-category="0"]');
  await input.fill('0');
  assert.equal(await submit(admin, 'advance').isEnabled(), false);
  await ensureFits(admin);
  await ensureFits(b);
  await action(a, 'scope').filter({hasText:/all/i}).first().click();
  await inspectMatrix(a);

  await b.context().setOffline(true);
  const bobScore = b.locator('input[data-category="11"]');
  await bobScore.fill('50');
  if (await submit(b, 'score').isEnabled()) {
    await submit(b, 'score').click();
    await b.getByRole('button', { name: 'Check saved score' }).waitFor();
  }
  assert.equal((await readGame(id)).players[bob.slot].scores, undefined, 'disconnected action did not write a score');
  await b.context().setOffline(false);
  await b.bringToFront();
  await b.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await b.locator('.connection').filter({hasText:/^Live$/}).waitFor();
  await b.getByRole('button', {name:'Confirm & lock round 1'}).waitFor();
  await field(b, 'faces').fill('44444');
  await b.getByText('Yahtzee!', {exact:true}).waitFor();
  await b.locator('td [data-action="assisted"][data-id="11"]').click();
  await main.getByText('50', {exact:true}).first().waitFor();
  assert.equal(await input.inputValue(), '0', 'zero draft survived another player’s live update and switching views');

  // Drop only the committed writer's acknowledgement. Reconciliation must use real provider state.
  await submit(a, 'score').click();
  await action(a, 'score').waitFor({ state: 'detached', timeout: 30000 });
  assert.equal(lost.committed, true, 'the write acknowledgement was intercepted and withheld');
  assert.deepEqual((await readGame(id)).players[alice.slot].scores[1], { category: 0, value: 0, extra: 0 });
  await a.reload();
  await openReview(a);
  await a.locator('output').first().waitFor();
  assert.equal(await a.locator('input[data-category]:enabled').count(), 0);
  const publicMarkup = await main.locator('body').innerHTML();
  for (const secret of [host, alice.secret, bob.secret]) assert.ok(!publicMarkup.includes(secret));
  await main.locator('.round-podium [data-podium-action="dismiss"]').click();
  await action(main,'tab').filter({hasText:name}).first().click();
  await inspectMatrix(main);
  assert.equal(await main.locator('b').filter({hasText:/^Alice$/}).count(), 0);
  await setHidden(a, true);
  await admin.locator('.round-podium [data-podium-action="continue"]').click();
  await admin.getByRole('button', { name: 'Open round 3', exact: true }).waitFor();
  assert.equal((await readGame(id)).meta.round, 2);
  assert.equal(await a.locator('input[data-category]').count(), 0, 'hidden player does not reload the scorecard');
  await setHidden(a, false);
  await a.locator('input[data-category="1"]:enabled').waitFor();
  assert.equal(await a.locator('input[data-category="0"]:enabled').count(), 0);
  assert.equal(await a.locator('input[data-category]:enabled').count(), 12);
  await verifyDisposedWrite(a, id, alice.slot);
  await verifyPrivateLinks(admin, id, bob.slot, b, host);
  for (const [rounds, size] of [[6,2],[10,3],[13,4]]) {
    const fixture = await completedGame(rounds, size);
    await main.goto(site + '#main/' + fixture.game.id);
    await main.locator('.round-podium [data-podium-action="dismiss"]').click();
    const total = main.locator('output[aria-label="Final score"]').first();
    await total.waitFor();
    if (rounds === 13) {
      assert.equal(await total.textContent(), '509');
      for (const [index, expected] of [[0, '309'], [1, '509']]) {
        await main.getByRole('button', { name: 'Player ' + (index + 1), exact: true }).click();
        assert.equal(await total.textContent(), expected);
        await a.goto(site + '#play/' + fixture.slots[index].secret);
        const ownTotal = a.locator('output[aria-label="Final score"]');
        await ownTotal.waitFor();
        assert.equal(await ownTotal.textContent(), expected);
      }
    } else {
      await main.getByText(/Tie:/).first().waitFor();
      await action(main,'tab').filter({hasText:'Player 1'}).click();
      assert.equal(await main.locator('td.locked').count(), rounds);
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS four isolated mobile sessions on the Firebase emulators: creation, naming, MAIN, live updates, locking, draft, lost reply, offline, reload, advancement and sticky matrix. Completed 6/10/13 rounds with 2/3/4 players, rotation, ties, short cards and totals 309/509.');
} finally {
  await browser.close();
}
