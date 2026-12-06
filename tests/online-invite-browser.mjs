import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { adminIdentity, loginAdmin } from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4175) + '/yahtzee/';
const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
const admin = await adminIdentity();
async function page() {
  const context = await browser.newContext({viewport:{width:390,height:840}});
  await context.addInitScript(()=>Object.defineProperty(navigator,'share',{value:async data=>{window.sharedLink=data.url;}}));
  if (process.env.TEST_API_PORT) await context.route('**/config.js',async route=>{
    const response = await route.fetch();
    const body = (await response.text()).replace('http://127.0.0.1:8790','http://127.0.0.1:'+Number(process.env.TEST_API_PORT));
    await route.fulfill({response,body});
  });
  return context.newPage();
}
async function share(tab) {
  await tab.evaluate(()=>{window.sharedLink=null;});
  await tab.locator('[data-online="share-player"]').click();
  await tab.waitForFunction(()=>Boolean(window.sharedLink));
  return tab.evaluate(()=>window.sharedLink);
}
try {
  const first = await page(), second = await page();
  await first.goto(site+'#online');
  await loginAdmin(first,admin);
  const create = first.locator('[data-online-form="create"]');
  await create.locator('[name=gameName]').fill('Invitation browser');
  await create.locator('[type=submit]').click();
  const add = first.locator('[data-online-form="add"]');
  await add.locator('input').fill('Guest');
  await add.locator('[type=submit]').click();
  const original = await share(first), room = first.url();
  await second.goto(room);
  await loginAdmin(second,admin);
  assert.ok(await share(second) === original);
  await second.reload();
  assert.ok(await share(second) === original);
  second.once('dialog',dialog=>dialog.accept());
  await second.locator('[data-online="rotate"]').click();
  await second.getByText('Link replaced. Share the new invitation.').waitFor();
  const replacement = await share(second);
  assert.ok(replacement !== original);
  assert.ok(await share(first) === replacement);
  await first.goto(site);
  await first.getByRole('button',{name:'Sign out'}).click();
  await first.goto(room);
  await first.locator('[data-auth="login"]').waitFor();
  assert.equal(await first.locator('[data-online="share-player"]').count(),0);
  console.log('Passed: invitation re-sharing after reload and independent login, replacement across devices, signed-out gate.');
} finally {
  await browser.close();
}
