import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {readRoute} from '../client-state.js';

const root='https://berlinopotato.github.io/yahtzee/';
assert.equal(readRoute('#join/012345').code,'012345');
for(const link of ['#join/12345','#join/123456/1234','#join/123456?pin=1234'])
  assert.equal(readRoute(link).kind,'invalid');

const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:320,height:640}});
  page.setDefaultTimeout(4000);
  let code='012345';
  await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname.slice('/yahtzee/'.length);
    if(path==='health')return route.fulfill({json:{invitationCodes:true}});
    if(path==='invite/issue')return route.fulfill({json:{code,rounds:code==='012345'?6:undefined,pin:'0032',game:'Friday <Night>',player:'Bee & B',expires:Date.now()+86400000}});
    if(path==='config.js')return route.fulfill({contentType:'text/javascript',body:"export const ONLINE_ENDPOINT='/yahtzee'"});
    if(path==='admin-auth.js')return route.fulfill({contentType:'text/javascript',body:"export const getAdminUser=()=>({getIdToken:()=>''})"});
    if(path==='index.html'||!path)return route.fulfill({contentType:'text/html',body:(await readFile('index.html','utf8')).replace('./app.js','./invite-ui.js')});
    return route.fulfill({path});
  });
  await page.goto(root+'index.html?private=1#online/admin/'+'a'.repeat(32));
  await page.waitForSelector('html.invitation-codes');
  await page.evaluate(()=>{
    document.body.insertAdjacentHTML('beforeend','<button data-online="issue-code" data-id="1" data-rounds="3">Invite badge</button>');
    Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>window.copied=t}});
    navigator.canShare=()=>true;
    navigator.share=({files,text})=>window.shared=[files[0].type,text];
  });
  const issue=page.locator('[data-online="issue-code"]'),dialog=page.locator('#issued-invite');
  await issue.click();
  const badge=dialog.locator('a');
  await badge.waitFor();
  assert.equal(await badge.evaluate(a=>a.href),root+'#join/'+code);
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth));
  await dialog.getByText('Share badge').click();
  const [mime,text]=await page.evaluate(()=>window.shared);
  assert.equal(mime,'image/png');
  for(const part of ['Bee & B','Friday <Night>','Yahtzee Live','6 rounds','012 345','0032',root+'#join/'+code])assert.ok(text.includes(part),part);
  assert.doesNotMatch(text,/admin|private/);
  await dialog.getByText('Copy text').click();
  assert.equal(await page.evaluate(()=>window.copied),text);
  const download=page.waitForEvent('download');
  await dialog.getByText('Save PNG').click();
  assert.ok((await readFile(await (await download).path())).length>10000);
  if(process.env.JSQR_PATH){
    await page.addScriptTag({path:process.env.JSQR_PATH});
    assert.equal(await dialog.locator('canvas').evaluate(c=>window.jsQR(c.getContext('2d').getImageData(0,0,c.width,c.height).data,c.width,c.height).data),root+'#join/'+code);
    assert.equal(await dialog.locator('canvas').evaluate(source=>{
      const c=document.createElement('canvas');
      c.width=420;c.height=566;
      const ctx=c.getContext('2d');
      ctx.drawImage(source,0,0,c.width,c.height);
      return window.jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data;
    }),root+'#join/'+code);
  }
  await dialog.getByText('Close').click();
  await page.waitForFunction(()=>!document.querySelector('#issued-invite canvas'));
  assert.doesNotMatch(await dialog.innerHTML(),/012345|0032|Bee/);
  await page.evaluate(()=>{
    navigator.canShare=()=>false;
    navigator.clipboard.writeText=async()=>{throw Error('Denied')};
  });
  code='020033';
  await issue.click();
  await badge.waitFor();
  assert.equal(await badge.evaluate(a=>a.href),root+'#join/'+code);
  assert.ok(await dialog.getByText('Share badge').isHidden());
  await dialog.getByText('Copy text').click();
  await dialog.locator('textarea').waitFor();
  assert.ok((await dialog.locator('textarea').inputValue()).includes(root+'#join/'+code));
  await page.goto(root+'#join/'+code);
  await page.evaluate(async()=>{await (await import('./invite-ui.js')).updateCodeEntry(true)});
  assert.equal(await page.locator('#code-entry input[name=code]').inputValue(),'020 033');
  assert.equal(await page.locator('#code-entry input[name=pin]').inputValue(),'');
  console.log('PASS badge content, sharing, download, replacement, join prefill'+(process.env.JSQR_PATH?', QR decode':''));
}finally{await browser.close();}
