import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {capturePlayerLink} from './link-check.mjs';
import {loginAdmin} from './live.mjs';

const site='http://127.0.0.1:'+(Number(process.env.SITE_PORT)||4175)+'/yahtzee/';
const browser=await chromium.launch({channel:'chrome'});
try {
  const [host,a,b]=await Promise.all(Array.from({length:3},()=>browser.newPage({viewport:{width:390,height:844}})));
  if(process.env.TEST_API_PORT)for(const page of [host,a,b])await page.route('**/config.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace('127.0.0.1:8790','127.0.0.1:'+Number(process.env.TEST_API_PORT))});
  });
  const online=process.env.INVITE_MODE==='online';
  const attr=online?'data-online-form':'data-action';
  await host.goto(site+(online?'#online':''));await loginAdmin(host);
  await host.locator('[name=rounds]').fill('6');
  await host.locator('[name=gameName]').fill('Sunday Table');
  await host.locator('form['+attr+'=create] button[type=submit]').click();
  await host.locator('[name=playerName]').fill('Beee');
  await host.locator('form['+attr+'=add] button[type=submit]').click();
  let oldLink;
  const savedLink=()=>capturePlayerLink(host,new URL(host.url()).hash.split('/')[1],'0');
  if(!online){
    await host.locator('[data-action=rotate]').waitFor();
    await host.locator('[name=playerName]').fill('Mom');
    await host.locator('form[data-action=add] button[type=submit]').click();
    await host.getByRole('button',{name:'Start game'}).click();
    await host.getByText('0/13 categories').first().waitFor();
    oldLink=await savedLink();
    await host.reload();
    await host.getByText('0/13 categories').first().waitFor();
  }
  const badge=host.getByRole('button',{name:'Invite badge'}).first();
  await badge.click({timeout:7000});
  const issued=host.locator('#issued-invite');
  await issued.locator('[data-expiry]').filter({hasText:'Expires'}).waitFor();
  {
    await issued.locator('canvas').waitFor();
    assert.ok((await issued.locator('a').getAttribute('aria-label')).includes('6 rounds'));
    const previous=await issued.locator('a').getAttribute('href');
    const pin=await issued.locator('[data-pin]').textContent();
    await issued.getByText('Close').click();
    await badge.click();
    await issued.locator('canvas').waitFor();
    await a.goto(previous);
    await a.getByLabel('Verification PIN').fill(pin);
    await a.getByRole('button',{name:'Find my seat'}).click();
    await a.getByText('Check the invitation details',{exact:false}).waitFor();
  }
  const code=await issued.locator('[data-code]').textContent(),pin=await issued.locator('[data-pin]').textContent();
  for(const page of [a,b]) {
    if(online||page===a){
      await page.goto(await issued.locator('a').getAttribute('href'));
      await page.getByLabel('Invitation code').waitFor();
      assert.equal(await page.getByLabel('Invitation code').inputValue(),code);
    }else{
      await page.goto(site);await page.getByText('Join with code',{exact:true}).click();
      await page.getByLabel('Invitation code').fill(code);
    }
    await page.getByLabel('Verification PIN').fill(pin==='9999'?'0000':'9999');
    await page.getByRole('button',{name:'Find my seat'}).click();
    await page.getByText('Check the invitation details',{exact:false}).waitFor();
    await page.getByLabel('Verification PIN').fill(pin);
    await page.getByRole('button',{name:'Find my seat'}).click();
    await page.getByText('Join as Beee?').waitFor();
    if(online&&process.env.TEST_API_PORT)await page.getByText(/\d+ rounds? · Join as Beee/).waitFor();
  }
  await Promise.all([a,b].map(p=>p.locator('[data-claim]').click()));
  await Promise.any([a,b].map(p=>p.waitForURL(/#(?:online\/)?play\//)));
  const winner=a.url().includes('/play/')||a.url().includes('#play/')?a:b, other=winner===a?b:a;
  await other.getByText('Check the invitation details',{exact:false}).waitFor();
  if(!online){
    await winner.getByLabel('Game menu',{exact:true}).click();
    await issued.getByText('Close').click();
    assert.ok((await savedLink()).secret===oldLink.secret,'Issuing a badge preserves the existing player link');
  }
  await winner.locator('#app').getByText('Sunday Table',{exact:false}).first().waitFor();
  const previous=winner.url();
  await winner.goto(site);await winner.getByText('Return to my game').click();
  await winner.waitForURL(url=>url.href===previous);
  console.log('PASS issued code + PIN, rejected incorrect PIN, confirmed the seat, single winner in race, reopened claimed seat.');
}finally{await browser.close();}

