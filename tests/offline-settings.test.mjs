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

test('Offline Solo keeps history and table preferences inside Settings',async()=>{
  const html=await readFile(new URL('../offline.html',import.meta.url),'utf8');
  const dialog=html.match(/<dialog[^>]*id="offline-settings"[\s\S]*?<\/dialog>/)[0];
  for(const id of ['offline-history','offline-tray-tone','offline-roll-speed','offline-center-dice','offline-focus-scale','offline-play-call']) {
    assert.ok(dialog.includes('id="'+id+'"'),id+' belongs inside Settings');
  }
  assert.ok(!dialog.includes('id="offline-compare"'));
});
test('the offline shout matches the approved audio sample',async()=>{
  const review=await readFile(new URL('../docs/superpowers/specs/2026-12-13-offline-roll-celebration.html',import.meta.url),'utf8');
  const sample=JSON.parse(review.match(/const sounds=(\[[^;]+\]);/)[1])[0];
  assert.ok((await readFile(new URL('../yahtzee-shout.wav',import.meta.url))).equals(Buffer.from(sample,'base64')));
});

test('the Home Screen game uses the default iOS status bar above its controls',async()=>{
  const html=await readFile(new URL('../offline.html',import.meta.url),'utf8');
  const status=html.match(/<meta name="apple-mobile-web-app-status-bar-style" content="([^"]+)"/);
  assert.equal(status?.[1] ?? 'default','default');
});
