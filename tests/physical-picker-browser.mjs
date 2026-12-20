import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin} from './live.mjs';
import {capturePlayerLink} from './link-check.mjs';

const site='http://127.0.0.1:'+(process.env.SITE_PORT||4173)+'/yahtzee/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']});
const newPage=()=>browser.newPage({viewport:{width:390,height:844},hasTouch:true});
try{
  const [host,a,b,main]=await Promise.all(Array.from({length:4},newPage));
  const submit=(p,name)=>p.locator('form[data-action="'+name+'"] button[type=submit]');
  await host.goto(site);await loginAdmin(host);
  await host.locator('[name=gameName]').fill('Physical picker acceptance');
  await submit(host,'create').click();await host.waitForURL(/#admin\//);
  const id=new URL(host.url()).hash.split('/')[1];
  const links=[];
  for(const [i,name] of ['Alice','Bo'].entries()){
    await host.locator('[name=playerName]').fill(name);await submit(host,'add').click();
    links.push((await capturePlayerLink(host,id,String(i))).url.href);
  }
  const line = await browser.newPage({userAgent:'Mobile Line/14.0'});
  await line.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}));
  await line.goto(links[0]);
  await line.locator('#transfer-seat[open] button').click();
  const copied = await line.evaluate(()=>window.copied);
  assert.ok(copied === links[0]);
  await a.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await Promise.all([a.goto(site),b.goto(links[1]),main.goto(site+'#main/'+id)]);
  await a.getByText('Join with invite',{exact:true}).click();
  await a.getByLabel('Private player link').fill(copied);
  await a.getByRole('button',{name:'Join game'}).click();
  await a.waitForURL(url=>url.href===copied);
  assert.ok(await a.locator('#transfer-seat').isHidden());
  await loginAdmin(main);await submit(host,'advance').click();
  await a.locator('.turn-badge [data-dismiss]').click();
  assert.equal(await b.locator('.turn-badge').count(),0);
  assert.equal(await main.locator('.turn-badge').count(),0);
  const dock=a.locator('.team-menu [data-tray-position]');
  await a.locator('.team-menu summary').first().click();
  await dock.selectOption('bottom');
  await a.locator('.team-menu summary').first().click();
  for(const [width,height] of [[744,1101],[1133,712],[390,844]]){
    await a.setViewportSize({width,height});
    const end=await a.locator('.together-board .grand-total').boundingBox();
    const tray=await a.locator('.physical-tray').boundingBox();
    assert.ok(end.y+end.height<=tray.y+1 && tray.y+tray.height<=height+1,JSON.stringify({width,end,tray}));
  }
  const geometry=await a.locator('.together-game').evaluate(el=>({
    tray:el.querySelector('.physical-tray').getBoundingClientRect().top,
    board:el.querySelector('.physical-board').getBoundingClientRect().bottom,
    dice:el.querySelectorAll('.unknown-die').length
  }));
  assert.equal(geometry.dice,5);
  assert.ok(geometry.tray>=geometry.board-1);
  await a.getByLabel('Game menu',{exact:true}).click();
  await a.locator('[data-action=physical-settings]').click();
  await a.getByRole('button',{name:'Sky',exact:true}).click();
  await a.getByRole('button',{name:'Cute cat',exact:true}).click();
  await a.locator('.physical-picker button.primary').click();
  await a.getByLabel('Game menu',{exact:true}).click();
  await a.getByRole('button',{name:'Enter Chance score',exact:true}).click();
  for(const [i,face] of [2,2,4,6,3].entries()){
    await a.locator('.physical-picker .hand button').nth(i).tap();
    await a.getByRole('button',{name:'Face '+face,exact:true}).tap();
    assert.equal(await a.locator('#physical-points').inputValue(),String([2,4,8,14,17][i]));
  }
  await a.locator('#physical-points').fill('6654646');
  assert.equal(await a.locator('#physical-points').inputValue(),'30');
  await a.locator('#physical-points').fill('17');
  await a.getByRole('button',{name:'Confirm 17 points',exact:true}).click();
  for(const p of [a,b,host,main]){
    const board=p.locator('.physical-board');await board.locator('[data-score-player="0"] .locked-mark').filter({hasText:'17'}).waitFor();
    assert.equal(await board.locator('thead th').count(),3);
  }
  await b.locator('.turn-badge [data-dismiss]').click();
  await b.getByRole('button',{name:'Enter Fives score',exact:true}).click();
  const die=b.locator('.physical-picker .hand button').nth(1);
  await die.tap();assert.equal(await b.locator('#physical-points').inputValue(),'5');
  await die.tap();assert.equal(await b.locator('#physical-points').inputValue(),'0');
  await b.getByRole('button',{name:'Confirm 0 points',exact:true}).click();
  await a.reload();await a.locator('.physical-board [data-score-player="1"]').waitFor();
  assert.equal(await a.locator('.physical-board [data-score-player="0"] .locked-mark').innerText(),'17');
  assert.equal(await dock.inputValue(),'bottom');
  console.log('PASS two human seats, settings, running Chance, manual cap, zero, immutable score handoff, admin and MAIN, reload.');
} finally {await browser.close();}
