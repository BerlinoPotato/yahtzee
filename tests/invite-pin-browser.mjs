import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {capturePlayerLink} from './link-check.mjs';
import {loginAdmin} from './live.mjs';

const site='http://127.0.0.1:'+(Number(process.env.SITE_PORT)||4175)+'/yahtzee/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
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
  let pass;
  const badge=host.getByRole('button',{name:'Invite badge'}).first();
  await badge.click({timeout:7000});
  const issued=host.locator('#issued-invite');
  await issued.locator('[data-expiry]').filter({hasText:'Code expires'}).waitFor();
  {
    await issued.locator('canvas').waitFor();
    assert.ok((await issued.locator('a').getAttribute('aria-label')).includes('6 rounds'));
    const previous=site+'#join/'+(await issued.locator('[data-code]').textContent()).replace(' ','');
    pass=await issued.locator('a').getAttribute('href');
    assert.ok(pass.startsWith(site+'#pass/'));
    const actions=[];
    a.on('request',r=>{if(r.url().includes('/online/actions'))actions.push(r.method())});
    await a.goto(pass);
    await a.getByText('You’ll play as Beee.').waitFor({timeout:14000});
    assert.equal(await a.getByLabel('Verification PIN').isVisible(),false);
    assert.ok(a.url()===pass);
    assert.deepEqual(actions,[]);
    assert.ok(await a.locator('.guest-pass').evaluate(el=>el.getBoundingClientRect().right<=innerWidth && el.getBoundingClientRect().bottom<=innerHeight));
    await a.getByText('START GAME',{exact:true}).click();
    await a.waitForURL(/#(?:online\/)?play\//);
    if(!online){
      await a.click('.turn-badge [data-dismiss]');
      await a.getByLabel('Game menu',{exact:true}).click();
    }
    await a.locator('#app').getByText('Sunday Table',{exact:false}).first().waitFor();
    if(!online){
      assert.ok(a.url().endsWith(oldLink.secret));
      await a.goto(pass);
      await a.locator('.together-board').waitFor({timeout:5000});
      assert.equal(await a.getByText('Play in Home Screen app').isVisible(),false);
      await a.getByLabel('Game menu',{exact:true}).click();
      await a.getByRole('button',{name:'Add to Home Screen',exact:true}).click();
      await a.locator('#install-guide').getByText('Close').click();
      assert.ok(a.url().endsWith(oldLink.secret));
    }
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
      await page.goto(site+'#join/'+code.replace(' ',''));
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
    if(winner===b)await winner.locator('.turn-badge [data-dismiss]').click();
    await winner.getByLabel('Game menu',{exact:true}).click();
    await issued.getByText('Close').click();
    assert.ok((await savedLink()).secret===oldLink.secret,'Issuing a badge preserves the existing player link');
  }
  await winner.locator('#app').getByText('Sunday Table',{exact:false}).first().waitFor();
  const previous=winner.url();
  await winner.goto(site);await winner.getByText('Return to my game').click();
  await winner.waitForURL(url=>url.href===previous);
  {
    if(online)await issued.getByText('Close').click();
    host.once('dialog',d=>d.accept());
    await host.locator(online?'[data-online=rotate]':'[data-action=rotate]').first().click();
    await host.getByText(online?'Link replaced.':'Private link replaced.',{exact:false}).waitFor({timeout:5000});
    await other.goto(pass);
    await other.getByText('This player link is no longer available.',{exact:false}).waitFor({timeout:7000});
  }
  console.log('PASS player pass, issued code + PIN, rejected incorrect PIN, confirmed the seat, single winner in race, reopened claimed seat.');
}finally{await browser.close();}

