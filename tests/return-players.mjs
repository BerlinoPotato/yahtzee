import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin} from './live.mjs';

const site='http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--autoplay-policy=no-user-gesture-required']});
const phone={viewport:{width:390,height:844},hasTouch:true,isMobile:true};
const host=await browser.newPage(phone);
try{
  await host.goto(site+'#online');
  await loginAdmin(host);
  await host.fill('[name=gameName]','เล่นออนไลน์');
  await host.fill('[name=rounds]','15');
  await host.click('[data-online-form=create] button[type=submit]');
  await host.evaluate(()=>{navigator.share=async data=>{window.link=data.url}});
  const players=[];
  for(const [i,name] of ['Mom','Keng','Bee'].entries()){
    await host.fill('[name=playerName]',name);
    await host.click('[data-online-form=add] button[type=submit]');
    await host.locator('[data-online=share-player]').nth(i).click();
    await host.waitForFunction(()=>!!window.link);
    const link=await host.evaluate(()=>{const url=window.link;window.link=null;return url});
    assert.ok(link.startsWith(site+'#online/play/'));
    const guest=await browser.newPage(phone);
    await guest.goto(link);
    players.push(guest);
  }
  await host.waitForFunction(()=>[...document.querySelectorAll('.arrival')].every(x=>x.textContent==='Ready'));
  await host.click('[data-online=start]');
  await host.locator('[data-manage-opening]').waitFor();
  // Let the trusted draw choose the active seat, including ties.
  for(let attempt=0;attempt<100 && !await players[0].locator('.team-dice-row').count();attempt++){
    for(const p of players){
      const draw=p.locator('[data-draw]');
      if(await draw.count())await draw.click();
    }
    await host.waitForTimeout(200);
  }
  await Promise.all(players.map(p=>p.locator('.team-dice-row').waitFor({timeout:8000})));
  const active=(await Promise.all(players.map(p=>p.locator('.own-turn').count()))).findIndex(Boolean);
  assert.ok(active>=0);
  const originalNames=['Mom','Keng','Bee'];
  [players[0],players[active]]=[players[active],players[0]];
  [originalNames[0],originalNames[active]]=[originalNames[active],originalNames[0]];
  const url=players[2].url(),pass=url.replace('#','#pass/');
  await players[2].context().close();
  async function observer(policy){
    const page=await browser.newPage(phone);
    page.setDefaultTimeout(7000);
    await page.addInitScript(policy=>{
      window.clips=0;
      if(policy==='mute')localStorage.setItem('yahtzee.live.audio',JSON.stringify({enabled:false}));
      window.AudioContext=class extends AudioContext{
        constructor(){super();if(policy==='block')this.suspend()}
        resume(){return policy==='block'&&!window.allowed?new Promise(()=>{}):super.resume()}
        createBufferSource(){
          const node=super.createBufferSource(),start=node.start.bind(node);
          node.start=(...args)=>{if(node.buffer?.duration!==1)window.clips++;return start(...args)};
          return node;
        }
      };
      document.addEventListener('pointerdown',()=>window.allowed=true,true);
    },policy);
    await page.goto(url);
    await page.waitForSelector('.together-board');
    return page;
  }
  const [cold,blocked,muted]=await Promise.all(['auto','block','mute'].map(observer));
  const roll=players[0].locator('.rail-rolls:visible').first();
  await players[0].locator('.turn-badge [data-first-roll]').click();
  await cold.waitForTimeout(1600);
  const counts=()=>Promise.all([cold,blocked,muted].map(p=>p.evaluate(()=>window.clips)));
  assert.deepEqual(await counts(),[1,0,0],'first remote roll after a cold launch');
  await blocked.locator('[data-enable-audio]').tap();
  await blocked.waitForTimeout(200);
  assert.deepEqual(await counts(),[1,0,0],'unlock does not replay the previous roll');
  await roll.click();
  await blocked.waitForTimeout(1600);
  assert.deepEqual(await counts(),[2,1,0]);
  assert.equal(await muted.locator('[data-enable-audio]').count(),0);
  console.log('PASS remote playback after restart, blocked prompt, no replay and mute');
  const fresh=await browser.newPage(phone);
  fresh.setDefaultTimeout(8000);
  await fresh.goto(pass);
  await fresh.getByText('START GAME',{exact:true}).click();
  await fresh.locator('.together-board').waitFor();
  await fresh.goto(pass);
  await fresh.locator('.together-board').waitFor();
  assert.equal(await fresh.locator('.together-board thead th').nth(1).innerText(),originalNames[2]);
  await fresh.goto(players[1].url().replace('#','#pass/'));
  await fresh.getByText('You’ll play as '+originalNames[1]+'.').waitFor();
  await fresh.getByRole('button',{name:'Cancel'}).click();
  await fresh.waitForURL(u=>u.href===url);
  await fresh.locator('.together-board').waitFor();
  await fresh.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await fresh.goto('about:blank');
  await fresh.goto(site);
  await fresh.locator('.together-board').waitFor();
  assert.ok(fresh.url()===url);
  const transferred=await browser.newPage(phone);
  transferred.setDefaultTimeout(5500);
  await transferred.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await transferred.goto(site);
  await transferred.getByText('Join with invite',{exact:true}).click();
  await transferred.getByLabel('Private player link').fill(url);
  await transferred.getByRole('button',{name:'Join game'}).click();
  await transferred.locator('.together-board').waitFor();
  await transferred.getByLabel('Game menu',{exact:true}).click();
  await transferred.getByRole('link',{name:'Games',exact:true}).click();
  await transferred.getByText('Join with invite',{exact:true}).click();
  await transferred.getByLabel('Private player link').fill(players[1].url().replace('#','#pass/'));
  await transferred.getByRole('button',{name:'Join game'}).click();
  await transferred.getByText('You’ll play as '+originalNames[1]+'.').waitFor();
  await transferred.getByRole('button',{name:'Cancel'}).click();
  await transferred.waitForURL(u=>u.href===url);
  await transferred.goto('about:blank');
  await transferred.goto(site);
  await transferred.locator('.together-board').waitFor();
  assert.ok(transferred.url()===url);
  console.log('PASS manual transfer survives separate app restart');
  console.log('PASS same seat, changed player, dismissal, installed restart');
}finally{await browser.close()}
