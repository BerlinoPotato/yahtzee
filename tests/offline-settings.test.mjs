import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {assets} from '../scripts/assets.js';

test('new offline matches offer 100 rounds and turn details are inside Settings', async () => {
  const html = await readFile(new URL('../offline.html', import.meta.url),'utf8');
  assert.match(html, /name="rounds"[^>]+max="100"[^>]+value="100"/);
  assert.match(html, /<dialog[^>]+id="offline-settings"[\s\S]+id="offline-progress"[\s\S]+<\/dialog>/);
});

test('the spoken score cue ships and installs for offline use', async () => {
  assert.ok(assets.includes('yahtzee-shout.wav'));
  const worker = await readFile(new URL('../offline-sw.js', import.meta.url),'utf8');
  assert.ok(worker.includes("'yahtzee-shout.wav'"));
  const bytes = await readFile(new URL('../yahtzee-shout.wav', import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
});
