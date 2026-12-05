import assert from 'node:assert/strict';

export async function verifyPrivateLinks(admin, api, id, host, playerId) {
  const sharePlayer = admin.locator('button[data-action="share-player"][data-id="' + playerId + '"]');
  const rotate = admin.locator('button[data-action="rotate"][data-id="' + playerId + '"]');
  // Stand in for the operating-system share sheet and clipboard. Verify the real link against D1.
  async function interceptSharing() {
    await admin.evaluate(() => {
      window.sharedLink = '';
      Object.defineProperty(navigator, 'share', {
        configurable: true, value: async ({ url }) => { window.sharedLink = url; }
      });
    });
  }
  await interceptSharing();
  await sharePlayer.click();
  await admin.waitForFunction(() => Boolean(window.sharedLink));
  const original = new URL(await admin.evaluate(() => window.sharedLink));
  const token = original.hash.slice('#play/'.length);
  assert.ok(!original.search && /^[0-9a-f]{32}$/.test(token));
  const readPlayer = async secret => fetch(api + '/play', { headers: { Authorization: 'Bearer ' + secret } });
  assert.equal((await (await readPlayer(token)).json()).player.id, playerId);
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
  const checked = admin.waitForResponse(response => response.url() === api + '/play');
  await copy.click();
  assert.equal((await checked).status(), 200);
  await admin.waitForFunction(() => Boolean(window.copiedLink));
  assert.ok((await admin.evaluate(() => window.copiedLink)) === original.href);
  await admin.evaluate(() => { window.copiedLink = ''; });
  await sharePlayer.click();
  await copy.waitFor();
  const changed = await fetch(api + '/rotate', { method: 'POST',
    headers: { Authorization: 'Bearer ' + host, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, player: playerId }) });
  assert.equal(changed.status, 200);
  await admin.evaluate(() => { window.sharedLink = ''; });
  await copy.click();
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
  assert.equal((await (await readPlayer(replacement)).json()).player.id, playerId);
  console.log('PASS private sharing, explicit copy after cancellation, revoked-link check, ephemeral credentials, reload and clipboard fallback.');
}
