import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin,databaseOrigin} from './live.mjs';
import {capturePlayerLink} from './link-check.mjs';
const site='http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']});
try{
 const host=await browser.newPage(),player=await browser.newPage();
 for(const p of [host,player])p.setDefaultTimeout(8500);
 await host.goto(site);await loginAdmin(host);
 const submit=name=>host.click('form[data-action="'+name+'"] button[type=submit]');
 await host.fill('[name=gameName]','Return test');
 await submit('create');await host.waitForURL(/#admin\//);
 const id=new URL(host.url()).hash.split('/')[1];
 for(const name of ['Mini','Sky']){
  await host.fill('[name=playerName]',name);await submit('add');
 }
 const link=(await capturePlayerLink(host,id,'1')).url.href;
 await submit('advance');
 await player.goto(link);
 await player.waitForSelector('.together-board');
 await player.waitForTimeout(250);
 assert.ok(await player.evaluate(async()=>await (await import('./invite-ui.js')).savedPlayerHash()===location.hash),'direct verified seat saved');
 await player.evaluate(async id=>{
  const {rememberSeat}=await import('./invite-ui.js');
  await rememberSeat(location.href,'alerts');
  localStorage.setItem('yahtzee.turnDevice','physical/'+id+'/1');
 },id);
 await player.goto('about:blank');
 await player.goto(site+'#return/physical/'+id+'/1');
 await player.waitForSelector('.together-board');
 assert.ok(player.url()===link);
 await player.goto('about:blank');
 await player.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
 await player.goto(site);
 await player.waitForSelector('.together-board');
 assert.ok(player.url()===link);
 await player.getByLabel('Game menu',{exact:true}).click();
 await player.getByRole('link',{name:'Games',exact:true}).click();
 await player.locator('#resume-invite').click();
 await player.waitForSelector('.together-board');
 assert.ok(player.url()===link);
 await player.getByLabel('Game menu',{exact:true}).click();
 await player.getByRole('link',{name:'Games',exact:true}).click();
 await player.locator('#resume-invite').waitFor();
 const finish=await fetch(databaseOrigin+'/games/'+id+'/meta/status.json?ns=demo-yahtzee-default-rtdb',{
   method:'PUT',headers:{Authorization:'Bearer owner'},body:JSON.stringify('finished')
 });
 assert.ok(finish.ok);
 await player.locator('#resume-invite').click();
 await player.waitForFunction(()=>!location.hash&&document.querySelector('#resume-invite').hidden,null,{timeout:3000});
 assert.ok(await player.evaluate(async()=>!(await (await import('./invite-ui.js')).savedPlayerHash())));
 console.log('PASS finished seat cleared');
 console.log('PASS direct link, standalone launch and Games return');
}finally{await browser.close()}
