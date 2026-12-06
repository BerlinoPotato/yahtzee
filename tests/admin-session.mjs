import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { adminIdentity, loginAdmin } from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4173) + '/yahtzee/';
const account = await adminIdentity();
const emulatorEntry = new URL('/adminEmails/' + encodeURIComponent(account.email.replaceAll('.',',')) +
  '.json?ns=demo-yahtzee-default-rtdb','http://127.0.0.1:9000');
async function setMembership(value) {
  const response = await fetch(emulatorEntry,{method:'PUT',headers:{
    Authorization:'Bearer owner','Content-Type':'application/json'
  },body:JSON.stringify(value)});
  assert.equal(response.status,200);
}
const profile = await mkdtemp(join(tmpdir(),'yahtzee-admin-session-'));
const options = {
  executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  viewport:{width:360,height:780}
};
let context;
try {
  context = await chromium.launchPersistentContext(profile,options);
  let first = await context.newPage();
  let second = await context.newPage();
  const errors = [];
  for (const page of [first,second]) {
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(15000);
  }
  await Promise.all([first.goto(site),second.goto(site+'#online')]);
  for (const page of [first,second]) {
    await page.locator('[data-auth="login"]').waitFor();
    assert.equal(await page.getByRole('heading',{name:'All games'}).count(),0);
    assert.equal(await page.locator('input[name="gameName"]').count(),0);
  }
  await loginAdmin(first,account);
  for (const page of [first,second]) {
    await page.getByRole('heading',{name:'All games'}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await first.reload();
  await first.locator('input[name="gameName"]').waitFor();
  await context.close();
  context = await chromium.launchPersistentContext(profile,options);
  first = context.pages()[0];
  second = await context.newPage();
  for (const page of [first,second]) {
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(15000);
  }
  await Promise.all([first.goto(site),second.goto(site+'#solo')]);
  await first.getByRole('heading',{name:'All games'}).waitFor();
  await second.locator('[data-online-form="create-solo"]').waitFor();
  await second.goto(site+'#online');
  await second.getByRole('heading',{name:'All games'}).waitFor();
  await setMembership(null);
  for (const page of [first,second]) {
    await page.getByText('This Google account does not have admin access.').waitFor();
    assert.equal(await page.locator('input[name="gameName"]').count(),0);
    assert.equal(await page.getByRole('heading',{name:'All games'}).count(),0);
  }
  await setMembership(true);
  for (const page of [first,second]) await page.getByRole('heading',{name:'All games'}).waitFor();
  await context.setOffline(true);
  await first.getByRole('heading',{name:'Admin sign-in'}).waitFor();
  await setMembership(null);
  await first.evaluate(() => {
    window.exposedWhileRevoked = false;
    new MutationObserver(() => {
      if (document.querySelector('input[name="gameName"]')) window.exposedWhileRevoked = true;
    }).observe(document.body,{subtree:true,childList:true});
  });
  await context.setOffline(false);
  await first.getByText('This Google account does not have admin access.').waitFor();
  assert.equal(await first.evaluate(()=>window.exposedWhileRevoked),false,
    'reconnect must verify membership before restoring protected views');
  await setMembership(true);
  for (const page of [first,second]) await page.getByRole('heading',{name:'All games'}).waitFor();
  await second.getByRole('button',{name:'Sign out'}).click();
  for (const page of [first,second]) {
    await page.locator('[data-auth="login"]').waitFor();
    assert.equal(await page.locator('input[name="gameName"]').count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('Passed: shared Google session across tabs, full browser restart into admin and Solo, revocation and reapproval, offline revocation without a protected-view flash, sign-out and mobile width.');
} finally {
  await context?.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3});
  await setMembership(null);
}
