import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const browser = await chromium.launch({channel:'chrome'});
const folder = await mkdtemp(join(tmpdir(),'yahtzee-result-'));
try {
  const page = await browser.newPage();
  await page.route('http://localhost/**',async route=>{
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({contentType:'text/html',body:'<button>Save</button>'});
    const modules = ['/result-export.js','/client-state.js','/views.js','/js/dice-scoring.mjs'];
    if (!modules.includes(path)) return route.abort();
    await route.fulfill({contentType:'text/javascript',body:await readFile(new URL('..'+path,import.meta.url),'utf8')});
  });
  await page.goto('http://localhost/');
  await page.evaluate(async ()=>{
    const {deliverResult} = await import('./result-export.js');
    const game = {name:'Offline <game>',round:50,max_rounds:50,status:'finished',ruleset:'column13',uid:'PRIVATE-UID'};
    const player = {name:'<img src=x onerror=alert(1)>',scores:[{category:12,value:25,round:50}],invite:'PRIVATE-INVITE'};
    document.querySelector('button').onclick = ()=>deliverResult('share-result',game,[player],'online',{});
  });
  const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button').click()]);
  const path = join(folder,download.suggestedFilename());
  await download.saveAs(path);
  const offline = await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:390,height:780}});
  const file = await offline.newPage(), requests=[];
  file.on('request',request=>requests.push(request.url()));
  await file.goto(pathToFileURL(path).href);
  assert.equal(await file.title(),'Offline <game> · Final results');
  assert.equal(await file.getByRole('columnheader',{name:'Round 50',exact:true}).count(),1);
  assert.equal(await file.locator('table.detail').last().getByRole('row',{name:/Chance/}).locator('td').last().innerText(),'25');
  assert.equal(await file.locator('img,script,a,iframe,form,object').count(),0);
  assert.equal(await file.getByRole('heading',{name:'<img src=x onerror=alert(1)>'}).count(),1);
  assert.doesNotMatch(await file.content(),/PRIVATE-/);
  assert.deepEqual(requests,[pathToFileURL(path).href]);
  assert.equal(await file.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth),true);
  console.log('PASS unsupported file sharing downloads standalone HTML; offline 50-round detail, escaping, mobile layout and zero subrequests');
} finally {
  await browser.close();
  await rm(folder,{recursive:true,force:true});
}
