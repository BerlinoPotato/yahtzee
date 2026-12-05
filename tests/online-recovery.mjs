import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { identity, adminIdentity, loginAdmin } from './live.mjs';

const id = () => randomBytes(16).toString('hex');
const gameId = id();
const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const endpoint = 'http://127.0.0.1:8790/online';
const [host, player, other] = await Promise.all([adminIdentity(),identity(),identity()]);
let version;
async function hostAction(action, details) {
  const response = await fetch(endpoint+'/actions',{method:'POST',headers:{
    Authorization:'Bearer '+host.token,'Content-Type':'application/json'
  },body:JSON.stringify({gameId,action,version,requestId:id(),...details})});
  assert.equal(response.status,200,action);
  version = (await response.json()).public.version;
}
await hostAction('create',{name:'Recovery check',rounds:6});
await hostAction('add',{playerUid:player.id,name:'First'});
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage();
  const rosterFrame = new Promise(resolve => page.on('websocket',socket => {
    socket.on('framereceived',frame => { if (String(frame.payload).includes('Second')) resolve(); });
  }));
  await page.goto(site+'#online/play/'+gameId+'/'+player.secret);
  const field = page.getByLabel('Display name');
  await field.waitFor();
  await field.focus();
  await field.evaluate(el => {
    window.composingField = el;
    el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
    el.value = 'ผู้เล่น';
    el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  });
  await hostAction('add',{playerUid:other.id,name:'Second'});
  // Wait for the realtime SDK update; the editable node must survive while IME owns it.
  let deadline;
  try {
    await Promise.race([rosterFrame,new Promise((_,reject)=>{ deadline = setTimeout(()=>reject(new Error('Missing roster event')),10000); })]);
  } finally { clearTimeout(deadline); }
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await field.evaluate(el => el === window.composingField),true);
  await field.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  assert.equal(await page.getByText('Second',{exact:true}).count(),0,'private player view omits other players');
  assert.equal(await field.inputValue(),'ผู้เล่น');
  const requests = [];
  await page.route(endpoint+'/actions',async route => {
    const body = route.request().postDataJSON();
    requests.push(body.requestId);
    if (requests.length === 1) {
      const committed = await route.fetch(); assert.equal(committed.status(),200);
      await route.abort('failed');
    } else await route.continue();
  });
  await page.getByRole('button',{name:'Save name'}).click();
  await page.getByText('The server has not confirmed this action.',{exact:false}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.connection')?.textContent === 'Live' &&
    !document.querySelector('[data-online="retry"]'),undefined,{timeout:20000});
  const result = await (await fetch(endpoint+'/session',{method:'POST',headers:{
    Authorization:'Bearer '+host.token,'Content-Type':'application/json'},body:JSON.stringify({gameId})})).json();
  assert.equal(requests.length,2);
  assert.equal(requests[0],requests[1]);
  assert.equal(result.public.version,version+1);
  assert.equal(result.public.players[0].name,'ผู้เล่น');
  const archive = await browser.newPage();
  await archive.route('**/config.js',async route => {
    const response = await route.fetch();
    const script = (await response.text()).replace(/export const ONLINE_ENDPOINT[^;]+;/,"export const ONLINE_ENDPOINT = '';");
    await route.fulfill({response,body:script});
  });
  await archive.goto(site+'#online/main/'+gameId);
  await loginAdmin(archive,host);
  await archive.getByRole('heading',{name:'Recovery check'}).waitFor();
  await archive.getByText('The game server is unavailable on this site.',{exact:false}).waitFor();
  assert.equal(await archive.locator('[data-online="start"],[data-online="confirm"]').count(),0);
  console.log('PASS Online realtime IME draft, committed response loss with automatic same-receipt retry, and authenticated read-only MAIN without a service endpoint.');
} catch (error) {
  console.error(String(error.message).replace(/[a-f0-9]{32}/gi,'[id]'));
  process.exitCode = 1;
} finally { await browser.close(); }
