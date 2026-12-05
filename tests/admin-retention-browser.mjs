import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {adminIdentity, databaseOrigin, loginAdmin} from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const creator = await adminIdentity();
const colleague = await adminIdentity();
const id = () => randomBytes(16).toString('hex');
const rooms = [];
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:390,height:820}});
  const anonymous = await browser.newPage();
  await page.goto(site);
  await loginAdmin(page, creator);
  for (const mode of ['physical','online']) {
    await page.goto(site + (mode === 'online' ? '#online' : '#'));
    const form = page.locator('form').filter({has:page.locator('[name=gameName]')});
    const name = 'Retention ' + mode + ' ' + id().slice(0,6);
    await form.locator('[name=gameName]').fill(name);
    await form.locator('button[type=submit]').click();
    await page.waitForURL(url => /admin\/[a-f0-9]{32}$/.test(url.hash));
    const gameId = page.url().slice(-32);
    const path = mode === 'physical' ? '/games/' + gameId : '/onlineGames/' + gameId + '/public';
    const row = {mode, gameId, name, path};
    rooms.push(row);
    for (const route of ['admin/'+gameId+'/'+id(), 'main/'+gameId]) {
      await anonymous.goto(site + '#' + (mode==='online'?'online/':'') + route);
      await anonymous.locator('[data-auth=login]').waitFor();
      assert.equal(await anonymous.getByText(name,{exact:true}).count(),0);
    }
  }
  const other = await browser.newPage();
  await other.goto(site);
  await loginAdmin(other,colleague);
  const rowFor = room => other.locator('[data-game="'+room.mode+'/'+room.gameId+'"]');
  for (const room of rooms) {
    const row = rowFor(room);
    await row.waitFor();
    assert.ok(await row.locator('[data-action=delete-game]').isDisabled());
    await row.getByRole('link',{name:'Open admin'}).click();
    await other.getByRole('heading',{name:room.name,exact:true}).waitFor();
    await other.goto(site);
    // Age only the isolated synthetic game created by this test.
    const seeded = await fetch(databaseOrigin+room.path+'/createdAt.json?ns=demo-yahtzee-default-rtdb',{
      method:'PUT',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},
      body:JSON.stringify(Date.now()-73*3600000)
    });
    assert.equal(seeded.status,200);
  }
  await other.reload();
  for (const room of rooms) {
    const button = rowFor(room).locator('[data-action=delete-game]');
    for (const confirm of [false,true]) {
      const dialog = other.waitForEvent('dialog');
      const click = button.click();
      const prompt = await dialog;
      assert.ok(prompt.message().includes(room.name));
      if (confirm) await prompt.accept(); else await prompt.dismiss();
      await click;
      if (!confirm) assert.ok(await button.isVisible());
    }
    await rowFor(room).waitFor({state:'detached'});
    const result = await fetch(databaseOrigin+room.path+'.json?ns=demo-yahtzee-default-rtdb',{
      headers:{Authorization:'Bearer owner'}
    });
    assert.equal(await result.json(),null);
  }
  console.log('PASS two admins, protected legacy routes, strict young-game controls, cancellation and confirmed deletion in both modes.');
} finally { await browser.close(); }
