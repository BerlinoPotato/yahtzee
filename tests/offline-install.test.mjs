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
  assert.equal(manifest.scope,manifest.start_url);
  assert.equal(manifest.display, 'standalone');
  for (const file of [manifest.start_url, ...manifest.icons.map(icon => icon.src)]) {
    assert.ok(assets.includes(file.replace(/^\.\//, '')), file);
  }
});

test('offline installation and bookmarks advertise the supplied artwork and exact app name', async()=>{
  const load = name=>readFile(new URL('../'+name,import.meta.url),'utf8');
  const manifest=JSON.parse(await load('offline.webmanifest'));
  assert.equal(manifest.name,'Yahtzee (offline)');
  assert.equal(manifest.short_name,manifest.name);
  assert.equal(manifest.id,manifest.start_url);
  const html=await load('offline.html'), main=await load('index.html'), worker=await load('offline-sw.js');
  assert.ok(html.includes('<meta name="apple-mobile-web-app-title" content="Yahtzee (offline)">'));
  assert.ok(html.includes('<title>Yahtzee (offline)</title>'));
  for(const [page,touch,icon] of [[html,"yahtzee-touch-180.png","yahtzee-favicon-32.png"],[main,"yahtzee-online-180.png","yahtzee-online-32.png"]]){
    assert.ok(page.includes('rel="apple-touch-icon" sizes="180x180" href="./'+touch+'"'));
    assert.ok(page.includes('rel="icon" type="image/png" sizes="32x32" href="./'+icon+'"'));
  }
  assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'));
  for(const {src,sizes} of [...manifest.icons,{src:'./yahtzee-touch-180.png',sizes:'180x180'},{src:'./yahtzee-favicon-32.png',sizes:'32x32'}]){
    const name=src.slice(2);
    assert.ok(assets.includes(name) && worker.includes("'"+name+"'"),name);
    const png=await readFile(new URL('../'+name,import.meta.url));
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
  }
});
