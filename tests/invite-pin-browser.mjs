import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin} from './live.mjs';

const site='http://127.0.0.1:4175/yahtzee/';
const browser=await chromium.launch({channel:'chrome'});
try {
  const [host,a,b]=await Promise.all(Array.from({length:3},()=>browser.newPage({viewport:{width:390,height:844}})));
  const online=process.env.INVITE_MODE==='online';
  const attr=online?'data-online-form':'data-action';
  await host.goto(site+(online?'#online':''));await loginAdmin(host);
  await host.locator('[name=gameName]').fill('Sunday Table');
  await host.locator('form['+attr+'=create] button[type=submit]').click();
  await host.locator('[name=playerName]').fill('Beee');
  await host.locator('form['+attr+'=add] button[type=submit]').click();
  await host.getByRole('button',{name:'Get new code'}).click();
  const issued=host.locator('#issued-invite');
  await issued.locator('[data-expiry]').filter({hasText:'Expires'}).waitFor();
  const code=await issued.locator('[data-code]').innerText(),pin=await issued.locator('[data-pin]').innerText();
  for(const page of [a,b]) {
    await page.goto(site);await page.getByText('Join with code',{exact:true}).click();
    await page.getByLabel('Invitation code').fill(code);
    await page.getByLabel('Verification PIN').fill(pin==='9999'?'0000':'9999');
    await page.getByRole('button',{name:'Find my seat'}).click();
    await page.getByText('Check the invitation details',{exact:false}).waitFor();
    await page.getByLabel('Verification PIN').fill(pin);
    await page.getByRole('button',{name:'Find my seat'}).click();
    await page.getByText('Join as Beee?').waitFor();
  }
  await Promise.all([a,b].map(p=>p.locator('[data-claim]').click()));
  await Promise.any([a,b].map(p=>p.waitForURL(/#(?:online\/)?play\//)));
  const winner=a.url().includes('/play/')||a.url().includes('#play/')?a:b, other=winner===a?b:a;
  await other.getByText('Check the invitation details',{exact:false}).waitFor();
  await winner.locator('#app').getByText('Sunday Table',{exact:false}).first().waitFor();
  const previous=winner.url();
  await winner.goto(site);await winner.getByText('Return to my game').click();
  await winner.waitForURL(url=>url.href===previous);
  console.log('PASS issued code + PIN, rejected incorrect PIN, confirmed the seat, single winner in race, reopened claimed seat.');
}finally{await browser.close();}

