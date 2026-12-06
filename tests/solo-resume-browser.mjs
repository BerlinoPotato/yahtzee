import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {adminIdentity,loginAdmin,databaseOrigin} from './live.mjs';

const site='http://127.0.0.1:'+(process.env.SITE_PORT || 4176)+'/yahtzee/';
const owner=await adminIdentity(), other=await adminIdentity();
const browser=await chromium.launch();
let gameId;
async function device(){
  const page=await browser.newPage({viewport:{width:390,height:840}});
  if(process.env.TEST_API_PORT) await page.route('**/config.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace('127.0.0.1:8790','127.0.0.1:'+Number(process.env.TEST_API_PORT))});
  });
  page.setDefaultTimeout(10000);
  return page;
}
try {
  const first=await device(),second=await device();
  await first.goto(site+'#solo');
  await loginAdmin(first,owner);
  const form=first.locator('[data-online-form="create-solo"]');
  await form.locator('[name=playerName]').fill('Bee');
  await form.locator('[type=submit]').click();
  await first.getByRole('heading',{name:'Your turn'}).waitFor();
  const link=first.url();
  gameId=new URL(link).hash.slice(6);
  await second.goto(link);
  await loginAdmin(second,other);
  await second.getByRole('button',{name:'Switch Google account'}).waitFor();
  assert.ok((await second.locator('main').innerText()).includes(other.email));
  assert.ok(!(await second.locator('main').innerText()).includes(owner.email));
  await second.getByRole('button',{name:'Switch Google account'}).click();
  await loginAdmin(second,owner);
  await second.getByRole('heading',{name:'Your turn'}).waitFor();
  assert.equal(second.url(),link);
  await second.locator('[data-dice-action="roll"]').click();
  await first.locator('.score-square:enabled').first().waitFor();
  console.log('PASS two-device Solo resume: wrong account identified, owner private, switch on same URL, roll synchronized.');
} finally {
  await browser.close();
  if(/^[a-f0-9]{32}$/.test(gameId)) await fetch(databaseOrigin+'/onlineGames/'+gameId+'.json?ns=demo-yahtzee-default-rtdb',{method:'DELETE',headers:{Authorization:'Bearer owner'}});
}
