import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {adminIdentity,databaseOrigin,loginAdmin} from './live.mjs';

const ns='demo-physical-compat-'+randomUUID();
const site='http://127.0.0.1:'+(process.env.SITE_PORT || 4173)+'/yahtzee/';
const headers={Authorization:'Bearer owner','Content-Type':'application/json'};
const url=path=>databaseOrigin+path+'.json?ns='+ns;
const previous=execFileSync('git',['show','b37b7d1:firebase/database.rules.json'],{maxBuffer:2*1024*1024});
assert.equal((await fetch(url('/.settings/rules'),{method:'PUT',headers,body:previous})).status,200);
const host=await adminIdentity(), key=encodeURIComponent(host.email.replaceAll('.',','));
assert.equal((await fetch(url('/adminEmails/'+key),{method:'PUT',headers,body:'true'})).status,200);
const browser=await chromium.launch();
async function device() {
  const page=await browser.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog',prompt=>prompt.accept());
  await page.route('**/config.js',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('https://demo-yahtzee-default-rtdb.firebaseio.com','https://'+ns+'.firebaseio.com');
    await route.fulfill({response,body});
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:async ({url})=>{window.shared=url;}});
  });
  return page;
}
try {
  const admin=await device();
  await admin.goto(site);
  await loginAdmin(admin,host);
  await admin.locator('[name=gameName]').fill('Previous rules');
  await admin.locator('form[data-action="create"] [type=submit]').click();
  const add=admin.locator('form[data-action="add"]');
  await add.waitFor();
  const adminUrl=admin.url(), room=new URL(adminUrl).hash.split('/')[1];
  assert.equal(await (await fetch(url('/games/'+room+'/readyGate'),{headers})).json(),null);
  for(const name of ['Alice','Bob']) {
    await add.locator('[name=playerName]').fill(name);
    await add.locator('[type=submit]').click();
    await admin.locator('[data-action="share-player"]').nth(name==='Alice'?0:1).waitFor();
  }
  const share=admin.locator('[data-action="share-player"][data-id="0"]');
  await share.click();
  await admin.waitForFunction(()=>Boolean(window.shared));
  const old=await admin.evaluate(()=>window.shared);
  const player=await device();
  await player.goto(old);
  await player.locator('.profile-editor').waitFor();
  assert.equal(await admin.locator('[data-action="enable-ready"],[name=diceSet]').count(),0);
  assert.equal(await player.locator('[name=diceSet]').count(),0);
  const other=await device();
  await other.goto(adminUrl);
  await loginAdmin(other,host);
  const rotate=other.locator('[data-action="rotate"][data-id="0"]');
  await rotate.waitFor();
  assert.equal(await other.locator('[data-action="share-player"]').count(),0);
  await rotate.click();
  await other.locator('[data-action="share-player"]').waitFor();
  await player.getByRole('heading',{name:'This link is unavailable'}).waitFor();
  await admin.evaluate(()=>window.shared='');
  await share.click();
  await share.waitFor({state:'detached'});
  assert.ok(!await admin.evaluate(()=>window.shared),'revoked cached link could not be shared');
  await other.reload();
  await rotate.waitFor();
  assert.equal(await other.locator('[data-action="share-player"]').count(),0);
  await other.getByRole('button',{name:'Start game',exact:true}).click();
  await other.getByRole('button',{name:'Open round 2',exact:true}).waitFor();
  assert.equal(await (await fetch(url('/physicalInvites/'+room),{headers})).json(),null);
  console.log('PASS previous published rules: create, add, checked in-memory sharing, private player open, rotate/revoke, reload, and original admin advancement; gated controls absent.');
} finally {
  await browser.close();
  await fetch(url('/'),{method:'DELETE',headers});
}
