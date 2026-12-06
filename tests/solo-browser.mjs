import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { adminIdentity, databaseOrigin, loginAdmin } from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4175) + '/yahtzee/';
const owner = await adminIdentity(undefined, false);
const admin = await adminIdentity();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const errors = [];
const form = page => page.locator('[data-online-form="create-solo"]');
const humanTurn = page => page.getByRole('heading', { name: 'Your turn', exact: true });
const runners = page => page.locator('[aria-label="Player scores"] li');
const roll = page => page.locator('[data-dice-action="roll"]');

async function setApproval(membership, value) {
  const key = encodeURIComponent(owner.email.toLowerCase().replaceAll('.', ','));
  const res = await fetch(databaseOrigin + '/' + membership + '/' + key + '.json?ns=demo-yahtzee-default-rtdb', {
    method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
  assert.equal(res.status, 200);
}
const approveSolo = value => setApproval('soloPlayerEmails', value);

async function pageFor() {
  const context = await browser.newContext({ viewport: { width: 390, height: 830 }, reducedMotion:'reduce' });
  await context.addInitScript(() => Object.defineProperty(navigator, 'share', {
    value: async ({ url }) => { window.sharedInvitation = url; }
  }));
  const page = await context.newPage();
  if (process.env.TEST_API_PORT) await page.route('**/config.js',async route => {
    const response = await route.fetch();
    const api = 'http://127.0.0.1:' + Number(process.env.TEST_API_PORT);
    await route.fulfill({response,body:(await response.text()).replace('http://127.0.0.1:8790',api)});
  });
  page.setDefaultTimeout(25000);
  page.on('pageerror', error => errors.push(error.name));
  return page;
}

async function create(page, robots, invitation = false) {
  const setup = form(page);
  await setup.locator('[name=gameName]').fill('Solo browser ' + robots);
  await setup.locator('[name=playerName]').fill('Sam');
  await setup.locator('[name=robotCount]').selectOption(String(robots));
  assert.equal(await setup.locator('[name=rollDurationMs]').count(),0);
  await setup.locator('[name=rounds]').fill('1');
  await setup.locator('[type=submit]').click();
  await page.waitForURL(url => (invitation ? /^#online\/admin\/[a-f0-9]{32}$/ : /^#solo\/[a-f0-9]{32}$/).test(url.hash));
  if (invitation) await page.getByRole('heading', {name:'Player links'}).waitFor();
  else {
    await humanTurn(page).waitFor();
    const card = page.locator('.solo-score-table');
    assert.equal(await card.locator('thead th small').filter({hasText:'Robot'}).count(),robots);
    assert.equal(await card.locator('tbody td:not(:nth-child(2)) button').count(),0);
  }
  assert.equal(await runners(page).filter({ hasText: 'Robot' }).count(), robots);
  return page.url();
}

async function lockScore(page, hold = false) {
  await humanTurn(page).waitFor();
  await roll(page).click();
  const choice = page.locator('[data-online="select"]:enabled').first();
  await choice.waitFor();
  if (hold) {
    const die = page.locator('[data-dice-index="0"]');
    const face = await die.getAttribute('data-dice-face');
    await die.click();
    await page.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
    await roll(page).click();
    await choice.waitFor();
    assert.equal(await die.getAttribute('data-dice-face'), face);
  }
  await choice.click();
  await page.locator('[data-online="confirm"]:enabled').click();
  await humanTurn(page).waitFor({state:'hidden'});
}

const roomIds = new Set();
let stage = 'solo approval';
try {
  const [player, manager, guest] = await Promise.all([pageFor(), pageFor(), pageFor()]);
  await player.goto(site + '#solo');
  await loginAdmin(player, owner);
  const denied = player.getByText('This Google account does not have solo access.');
  await denied.waitFor();
  await approveSolo(true);
  stage = 'one robot and refresh';
  const original = await create(player, 1);
  roomIds.add(original.slice(-32));
  await lockScore(player, true);
  await player.getByRole('heading', { name: 'Pip’s turn', exact:true }).waitFor();
  assert.equal(await roll(player).isDisabled(), true);
  await roll(player).getByText('2 left', {exact:true}).waitFor();
  await player.locator('[data-dice-index][data-dice-face]').first().waitFor();
  await player.reload();
  await humanTurn(player).waitFor();
  await runners(player).filter({ hasText: 'Pip' }).getByText('1/13 categories').waitFor({state:'attached'});
  await player.locator('.online-last').filter({ hasText: /Pip (locked|crossed out)/ }).waitFor({state:'attached'});
  stage = 'repeat game with three robots';
  await player.getByRole('link', { name: 'Start another game' }).click();
  const second = await create(player, 3);
  roomIds.add(second.slice(-32));
  assert.notEqual(original, second);
  await player.evaluate(() => {
    window.observedConfirmations = [];
    const overlay = document.querySelector('.dice-confirmed');
    new MutationObserver(() => {
      if (!overlay.hidden && overlay.getAttribute('aria-label')?.startsWith('Confirmed dice:')) window.observedConfirmations.push({
        text:document.querySelector('.online-last')?.textContent,
        faces:overlay.getAttribute('aria-label')
      });
    }).observe(overlay,{attributes:true,attributeFilter:['hidden']});
  });
  await lockScore(player);
  await humanTurn(player).waitFor({timeout:60000});
  assert.equal(await runners(player).filter({ hasText: '1/13 categories' }).count(), 4);
  const confirmations = await player.evaluate(() => window.observedConfirmations);
  assert.deepEqual(confirmations.map(event => event.text?.split(' ')[0]),['Sam','Pip','Dot','Ace']);
  for (const event of confirmations) assert.match(event.faces,/^Confirmed dice: [1-6](, [1-6]){4}$/);
  stage = 'live revocation and restoration';
  await approveSolo(null);
  await denied.waitFor();
  assert.equal(await roll(player).count(), 0);
  await approveSolo(true);
  await humanTurn(player).waitFor();
  stage = 'admin invitation';
  await manager.goto(site + '#online');
  await loginAdmin(manager, admin);
  await manager.getByRole('link', { name: 'Create a solo invitation' }).click();
  const inviteRoom = await create(manager, 1, true);
  roomIds.add(inviteRoom.slice(-32));
  await manager.locator('[data-online="share-player"]').click();
  await manager.waitForFunction(() => Boolean(window.sharedInvitation));
  const invite = await manager.evaluate(() => window.sharedInvitation);
  await guest.goto(invite);
  await humanTurn(guest).waitFor();
  await lockScore(guest);
  await manager.getByRole('heading', { name: 'Pip’s turn', exact:true }).waitFor();
  await guest.goto(site + '#solo');
  await guest.locator('[data-auth="login"]').waitFor();
  assert.equal(await form(guest).count(), 0);
  stage = 'dual-approved player and admin routes';
  await setApproval('adminEmails', true);
  await player.goto(site + '#online/admin/' + second.slice(-32));
  await player.getByRole('heading', {name:'Player links'}).waitFor();
  assert.equal(await roll(player).isDisabled(), true);
  await player.getByRole('link', {name:'View MAIN'}).click();
  await player.getByRole('heading', {name:'Standings'}).waitFor();
  assert.equal(await roll(player).isDisabled(), true);
  await player.goto(second);
  await humanTurn(player).waitFor();
  assert.equal(await roll(player).isEnabled(), true);
  stage = 'admin-only solo game';
  await manager.goto(site + '#');
  await manager.getByRole('link',{name:'Play alone'}).click();
  const adminGame = await create(manager,2);
  roomIds.add(adminGame.slice(-32));
  await lockScore(manager);
  await humanTurn(manager).waitFor({timeout:60000});
  stage = 'complete one-robot round';
  await player.goto(original);
  await humanTurn(player).waitFor();
  for (let i = 1; i < 13; i++) await lockScore(player);
  await player.locator('[data-podium-action="dismiss"]').click();
  await player.getByRole('heading', { name: 'Game complete' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS Solo browser: approval and revocation, repeat games, independent invitation, visible robot turn, saved scores after refresh, held die, one-robot full round and three-robot rotation.');
} catch (error) {
  console.error(stage, String(error.message).replace(/#[^\s"']*\/[a-f0-9]{32}[^\s"']*/gi, '[private route]'));
  process.exitCode = 1;
} finally {
  await browser.close();
  await approveSolo(null);
  await setApproval('adminEmails', null);
  for (const id of roomIds) await fetch(databaseOrigin + '/onlineGames/' + id + '.json?ns=demo-yahtzee-default-rtdb', {
    method:'DELETE', headers:{Authorization:'Bearer owner'}
  });
}
