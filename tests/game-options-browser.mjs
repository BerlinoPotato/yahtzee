import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { adminIdentity, database, loginAdmin } from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const account = await adminIdentity();
const browser = await chromium.launch({channel:'chrome'});
try {
  const admin = await browser.newPage({viewport:{width:390,height:820}});
  await admin.goto(site);
  await loginAdmin(admin, account);
  for (const [mode, length] of [['physical',1],['online',50]]) {
    await admin.goto(site + (mode === 'online' ? '#online' : '#'));
    const form = admin.locator('form').filter({has:admin.locator('[name=gameName]')});
    const input = form.locator('[name=rounds]');
    for (const n of [5,10,15]) {
      const button = form.locator('[data-round-preset="'+n+'"]');
      await button.click();
      assert.equal(await input.inputValue(),String(n));
      const box = await button.boundingBox();
      assert.ok(Math.abs(box.width-box.height) <= 1, 'preset is square on mobile');
    }
    const name = 'Options ' + mode + ' ' + randomBytes(4).toString('hex');
    await input.fill(String(length));
    await form.locator('[name=gameName]').fill(name);
    await form.locator('button[type=submit]').click();
    await admin.waitForURL(url => /admin\/[a-f0-9]{32}$/.test(url.hash));
    const id = admin.url().slice(-32);
    const path = mode === 'physical' ? '/games/'+id+'/meta' : '/onlineGames/'+id+'/public';
    assert.equal((await database(path,{account})).max_rounds,length);
    const download = admin.waitForEvent('download');
    await admin.getByRole('button',{name:'Export HTML',exact:true}).click();
    const file = await download;
    assert.match(file.suggestedFilename(),/\.html$/i);
    assert.ok((await readFile(await file.path(),'utf8')).includes(name));
    await admin.goto(site+'#');
    const row = admin.locator('[data-game="'+mode+'/'+id+'"]');
    admin.once('dialog', async dialog => {
      assert.ok(dialog.message().includes(name));
      await dialog.accept();
    });
    await row.locator('[data-action=delete-game]').click();
    await row.waitFor({state:'detached'});
    assert.equal(await database(path,{account}),null);
    console.log('PASS '+mode+' mobile presets, '+length+' rounds saved, HTML download and immediate deletion');
  }
} finally { await browser.close(); }
