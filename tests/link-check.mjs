import assert from 'node:assert/strict';
import { identity, readPlayerCapability, rotateAsHost } from './live.mjs';

function playerButton(admin, action, slot) {
  return admin.locator('button[data-action="' + action + '"][data-id="' + slot + '"]');
}

export async function capturePlayerLink(admin, id, slot) {
  const sharePlayer = playerButton(admin, 'share-player', slot);
  // Stand in for the OS share sheet. Verify the actual application-generated link against RTDB.
  await admin.evaluate(() => {
    window.sharedLink = '';
    Object.defineProperty(navigator, 'share', {
      configurable: true, value: async ({ url }) => { window.sharedLink = url; }
    });
  });
  await sharePlayer.click();
  await admin.waitForFunction(() => Boolean(window.sharedLink));
  const original = new URL(await admin.evaluate(() => window.sharedLink));
  const token = original.hash.slice('#play/'.length);
  assert.ok(!original.search && /^#play\/[0-9a-f]{32}$/.test(original.hash));
  assert.deepEqual(await readPlayerCapability(token), { game: id, slot });
  return { url: original, secret: token, slot };
}

export async function verifyPrivateLinks(admin, id, host, slot, revokedPlayer) {
  const sharePlayer = playerButton(admin, 'share-player', slot);
  const rotate = playerButton(admin, 'rotate', slot);
  const { url: original, secret: token } = await capturePlayerLink(admin, id, slot);
  const stored = await admin.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert.ok(!stored.includes(host) && !stored.includes(token), 'browser storage contains only public game history');

  await admin.evaluate(() => {
    window.copiedLink = '';
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
      throw new DOMException('No share target selected', 'AbortError');
    } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async url => { window.copiedLink = url; }
    } });
  });
  const copy = admin.getByRole('button', { name: 'Copy link', exact: true });
  await sharePlayer.click();
  await copy.waitFor({timeout: 4000});
  assert.equal(await admin.evaluate(() => Boolean(window.copiedLink)), false, 'cancel leaves the clipboard unchanged');
  assert.ok(!(await admin.locator('body').innerHTML()).includes(token), 'Copy link carries no capability in the DOM');
  await copy.click();
  await admin.waitForFunction(() => Boolean(window.copiedLink));
  assert.ok((await admin.evaluate(() => window.copiedLink)) === original.href);
  await admin.evaluate(() => { window.copiedLink = ''; });
  await sharePlayer.click();
  await copy.waitFor();
  const hostAccount = await identity(host, 'signInWithPassword');
  await rotateAsHost(id, slot, hostAccount);
  await readPlayerCapability(token, true);
  await revokedPlayer.getByRole('heading', { name: 'This link is unavailable' }).waitFor();
  assert.equal(await revokedPlayer.locator('input[data-category]').count(), 0);
  await admin.evaluate(() => { window.sharedLink = ''; });
  // A live owner listener may already have invalidated the Copy action.
  if (await copy.isVisible()) {
    try {
      await copy.click({ timeout: 2000 });
    } catch (error) {
      if (await copy.isVisible()) throw error;
    }
  }
  await sharePlayer.waitFor({ state: 'detached' });
  assert.equal(await admin.evaluate(() => Boolean(window.sharedLink || window.copiedLink)), false,
    'revoked capability never reaches sharing or copying');

  await admin.reload();
  await rotate.waitFor();
  assert.equal(await admin.locator('[data-action="share-player"]').count(), 0, 'reloading forgets all issued player capabilities');
  await rotate.click();
  await sharePlayer.waitFor();
  await admin.evaluate(() => {
    window.copiedLink = '';
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new Error('Share unavailable'); } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async url => { window.copiedLink = url; }
    } });
  });
  await sharePlayer.click();
  await admin.waitForFunction(() => Boolean(window.copiedLink));
  const replacement = new URL(await admin.evaluate(() => window.copiedLink)).hash.slice('#play/'.length);
  assert.ok(replacement !== token);
  assert.deepEqual(await readPlayerCapability(replacement), { game: id, slot });
  console.log('PASS private sharing, explicit copy after cancellation, revoked-link check, ephemeral credentials, reload and clipboard fallback.');
}
