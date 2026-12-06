import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {assets} from '../scripts/assets.js';
import {loginView, modeMenu} from '../views.js';

test('Offline Solo is available directly without an authenticated cloud session', () => {
  for (const markup of [loginView('signed-out'), modeMenu(false, false)]) {
    assert.match(markup, /href="\.\/offline\.html"/);
  }
});

test('the installable app launches directly into device-only Solo', async () => {
  const manifest = JSON.parse(await readFile(new URL('../offline.webmanifest', import.meta.url)));
  assert.equal(manifest.start_url, './offline.html');
  assert.equal(manifest.display, 'standalone');
  for (const file of [manifest.start_url, ...manifest.icons.map(icon => icon.src)]) {
    assert.ok(assets.includes(file.replace(/^\.\//, '')), file);
  }
});
