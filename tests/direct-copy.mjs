import assert from 'node:assert/strict';
import {loginAdmin} from './live.mjs';
import {chromium} from 'playwright';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const browser = await chromium.launch();
try {
  for (const mode of (process.env.TEST_MODE ? [process.env.TEST_MODE] : ['physical','online'])) {
    const ctx = await browser.newContext({viewport:{width:390,height:820}});
    await ctx.addInitScript(() => {
      window.copied = ''; window.shareCalls=0;
      Object.defineProperty(navigator,'share',{value:async () => {window.shareCalls++; throw Error('Copy opened the share sheet');}});
      Object.defineProperty(navigator,'clipboard',{value:{
        write: async ([item]) => {window.copied=await (await item.getType('text/plain')).text();},
        writeText: async value => {window.copied=value;}
      }});
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(7000);
    const attribute = mode === 'online' ? 'data-online' : 'data-action';
    const formAttr = mode === 'online' ? 'data-online-form' : 'data-action';
    const button = action => page.locator('button['+attribute+'="'+action+'"]');
    const form = name => page.locator('form['+formAttr+'="'+name+'"]');
    await page.goto(site + (mode==='online'?'#online':''));
    await loginAdmin(page);
    await form('create').locator('[name=gameName]').fill('Copy acceptance');
    await form('create').locator('[type=submit]').click();
    await form('add').waitFor();
    const host = page.url();
    await button('copy-admin').click();
    await page.waitForFunction(()=>window.copied===location.href);
    await button('copy-main').click();
    await page.waitForFunction(()=>window.copied.includes('/main/') || window.copied.includes('#main/'));
    const publicUrl = await page.evaluate(()=>window.copied);
    await form('add').locator('[name=playerName]').fill('Alice');
    await form('add').locator('[type=submit]').click();
    await button('copy-player').click();
    await page.waitForFunction(()=>window.copied.includes('/play/') || window.copied.includes('#play/'));
    const playerUrl = await page.evaluate(()=>window.copied);
    const player = await ctx.newPage();
    await player.goto(playerUrl);
    await player.locator(mode === 'physical' ? '.profile-editor' : '[name=displayName]').waitFor();
    const viewer = await ctx.newPage();
    await viewer.goto(publicUrl);
    await viewer.locator('button['+attribute+'="copy-main"]').click();
    await viewer.waitForFunction(()=>window.copied===location.href);
    assert.equal(await viewer.locator('button['+attribute+'="copy-admin"],button['+attribute+'="copy-player"]').count(),0);
    assert.ok(!(await viewer.locator('body').innerHTML()).includes(playerUrl.split('/').pop()));
    assert.equal(await page.evaluate(()=>window.shareCalls),0);
    assert.equal(await viewer.evaluate(()=>window.shareCalls),0);
    const secondHost = await ctx.newPage();
    secondHost.on('dialog',dialog=>dialog.accept());
    await secondHost.goto(host);
    await secondHost.locator('button['+attribute+'="rotate"]').click();
    await secondHost.waitForFunction(() => /replaced|rotated/i.test(document.body.textContent));
    await secondHost.locator('button['+attribute+'="copy-player"]:enabled').waitFor();
    await page.evaluate(()=>{window.copied='unchanged';});
    if(await button('copy-player').count()) await button('copy-player').click();
    await page.waitForFunction(() => window.copied.includes('/play/'));
    assert.ok(await page.evaluate(previous => window.copied !== previous,playerUrl),'rotated invitation is current');
    await ctx.close();
    console.log('PASS '+mode+' direct copy for host, MAIN and working private player invitation');
  }
} catch(error) {
  console.error('Direct copy verification failed: '+error.name+' '+String(error.message).split('\n')[0].replace(/#[^ ]+/g,'[route]'));
  process.exitCode=1;
} finally {await browser.close();}
