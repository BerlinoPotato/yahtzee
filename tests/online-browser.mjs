import { loginAdmin } from './live.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || '4173') + '/yahtzee/';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined,
  executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  args: process.env.TEST_WEBGL ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] : []});
const errors = [];
const action = (p,a) => p.locator('[data-online="'+a+'"]');
const form = (p,a) => p.locator('[data-online-form="'+a+'"]');
const submit = (p,a) => form(p,a).locator('[type=submit]');
const pageFor = async width => {
  const ctx = await browser.newContext({viewport:{width,height:820}, hasTouch:true});
  if (process.env.TEST_API_PORT) await ctx.route('**/config.js', async route => {
    const response = await route.fetch();
    const api = 'http://127.0.0.1:' + Number(process.env.TEST_API_PORT);
    await route.fulfill({response,body:(await response.text()).replace('http://127.0.0.1:8790',api)});
  });
  await ctx.addInitScript(() => Object.defineProperty(navigator,'share',{value:async data => {window.invite=data.url;}}));
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror',error=>errors.push(error.name));
  p.on('dialog',dialog=>dialog.accept());
  return p;
};
async function add(host, name, slot) {
  await form(host,'add').locator('input').fill(name);
  await submit(host,'add').click();
  await host.evaluate(()=>{window.invite='';});
  await action(host,'share-player').filter({visible:true}).nth(slot).click();
  await host.waitForFunction(()=>Boolean(window.invite));
  return host.evaluate(()=>window.invite);
}
const active = p => p.locator('.online-together.own-turn');
const watcher = (p,name) => p.locator('.team-menu summary').filter({hasText:name+' · Menu'}).or(p.getByRole('heading',{name:name+'’s turn',exact:true}));
async function fits(p) {
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
}
const rollButton = p => p.locator('[data-dice-action="roll"]');
const die = (p,index) => p.locator('[data-dice-index="'+index+'"]');
async function synchronizedDice(pages) {
  const states = await Promise.all(pages.map(p => p.locator('[data-dice-index]').evaluateAll(dice =>
    dice.map(d => [d.dataset.diceFace,d.dataset.diceHeld]))));
  assert.equal(states[0].length,5);
  for (const state of states) assert.deepEqual(state,states[0]);
  return states[0];
}
async function verifyTableTurn(a,b,main) {
  const pages = [a,b,main];
  const waitSettled = async rollCount => {
    await Promise.all(pages.map(async p => {
      await p.waitForFunction(() => document.querySelectorAll('[data-dice-index][data-dice-face]').length===5 &&
        !document.querySelector('[data-dice-rolling="true"]') &&
        Array.from(document.querySelectorAll('[data-dice-index]')).every(d=>Number(d.dataset.diceFace)>=1));
    }));
    // Score selection is enabled only after the service's settlement deadline.
    await a.locator('[data-online="select"]:enabled').first().waitFor();
    const held = await synchronizedDice(pages);
    if(rollCount===3) assert.equal(await rollButton(a).isDisabled(),true);
    return held;
  };
  for(const p of [b,main]) assert.equal(await rollButton(p).isDisabled(),true);
  await rollButton(a).click();
  const first = await waitSettled(1);
  for(const width of [345,430,690]){
    await a.setViewportSize({width,height:932});
    await a.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const checks=await a.locator('[data-dice-index]').evaluateAll(nodes=>nodes.map(node=>{
      const r=node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert.deepEqual(checks,Array(5).fill(true),'All five dice can be tapped at '+width+'px');
    assert.equal(await a.locator('.dice-play-area').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(212, 229, 239)');
  }
  await a.setViewportSize({width:360,height:820});
  assert.equal(await b.locator('[data-dice-action=roll]').isVisible(),false);
  if(process.env.CAPTURE_TABLE) await a.locator('[data-online-table]').screenshot({path:'.local/online-table.png'});
  const hitbox = await die(a,0).evaluate(el => {
    const {width,height} = el.getBoundingClientRect();
    return {width,height,tray:el.parentElement.clientWidth,scene:el.parentElement.dataset.diceScene};
  });
  assert.ok(hitbox.width >= 48 && hitbox.height >= 48, JSON.stringify(hitbox));
  for (const p of [b,main]) assert.equal(await die(p,0).isDisabled(),true);
  await die(a,0).click();
  for(const p of pages) await p.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
  if(process.env.CAPTURE_TABLE) await a.locator('[data-online-table]').screenshot({path:'.local/held-table.png'});
  await die(a,0).click();
  for(const p of pages) await p.locator('[data-dice-index="0"][data-dice-held="false"]').waitFor();
  await die(a,0).click();
  for(const p of pages) await p.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
  await rollButton(a).click();
  const second = await waitSettled(2);
  assert.equal(first[0][0],second[0][0]);
  await rollButton(a).click();
  const third = await waitSettled(3);
  assert.equal(first[0][0],third[0][0]);
  const seconds = await Promise.all(pages.map(async p => {
    const [min,sec] = (await p.locator('[data-online-clock]').textContent()).split(':').map(Number);
    return min*60+sec;
  }));
  assert.ok(Math.max(...seconds)-Math.min(...seconds)<=2);
}
const rounds=Number(process.env.TEST_ROUNDS||6);
let stage = 'create';
try {
  let [host,a,b,main] = await Promise.all([390,360,390,360].map(pageFor));
  await host.goto(site);
  await loginAdmin(host);
  await host.getByRole('link',{name:'Online dice'}).click();
  await form(host,'create').locator('[name=gameName]').fill('Friday online table');
  await form(host,'create').locator('[name=rounds]').fill(String(rounds));
  assert.equal(await form(host,'create').locator('[name=rollDurationMs]').inputValue(),'1000');
  await submit(host,'create').click();
  await form(host,'add').waitFor();
  const invites = [await add(host,'Alice',0),await add(host,'Bo',1)];
  const mainHash = await host.getByRole('link',{name:'View MAIN'}).getAttribute('href');
  stage = 'automatic readiness';
  const readyCalls = new Map();
  for (const page of [host,a,b,main]) {
    const calls=[];
    readyCalls.set(page,calls);
    page.on('request',req=>{
      if(req.url().endsWith('/online/actions') && req.method()==='POST'){
        const body=req.postDataJSON();
        if(body.action==='ready')calls.push(body.round);
      }
    });
  }
  let failures=2;
  await a.route('**/online/actions',route=>{
    if(failures && route.request().method()==='POST' && route.request().postDataJSON().action==='ready'){
      failures--;
      return route.fulfill({status:503,json:{error:'Test retry'},headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.continue();
  });
  await b.addInitScript(()=>{
    if (!sessionStorage.getItem('foreground')) Object.defineProperty(document,'hidden',{configurable:true,value:true});
  });
  await Promise.all([a.goto(invites[0]),b.goto(invites[1]),main.goto(site+mainHash)]);
  await loginAdmin(main);
  await action(a,'retry-ready').click();
  await a.locator('[data-online="retry-ready"]:enabled').waitFor();
  assert.equal(readyCalls.get(a).length,2);
  await action(a,'profiles').click();
  await a.context().setOffline(true);
  await a.locator('.connection').filter({hasText:/Offline|Reconnecting/}).waitFor({state:'attached'});
  await a.context().setOffline(false);
  await a.locator('.connection.live').waitFor({state:'attached'});
  await a.locator('.profiles-dialog [data-close]').click();
  const seats=host.locator('.arrival');
  await seats.first().filter({hasText:'Ready'}).waitFor();
  assert.deepEqual(await seats.allTextContents(),['Ready','Waiting']);
  assert.deepEqual(readyCalls.get(b),[]);
  await b.evaluate(()=>{sessionStorage.setItem('foreground','yes');delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await seats.last().filter({hasText:'Ready'}).waitFor();
  await b.reload();
  await b.getByText('Ready · Waiting for the host').waitFor();
  assert.deepEqual(readyCalls.get(b),[0]);
  assert.deepEqual(readyCalls.get(a),[0,0,0]);
  assert.deepEqual(readyCalls.get(host),[]);
  assert.deepEqual(readyCalls.get(main),[]);
  await action(host,'start').click();
  async function drawStarter(){
    for(let i=0;i<16;i++){
      await b.locator('[data-draw]').click();
      await main.locator('.gridroll .rolling').waitFor();
      assert.equal(await main.locator('[data-draw]').count(),0);
      await a.locator('[data-draw]').click();
      await a.locator('.opening-layer h2').filter({hasText:/starts!|Deuce!/}).waitFor();
      if((await a.locator('.opening-layer h2').innerText()).includes('Deuce')) continue;
      await a.locator('.opening-layer').waitFor({state:'detached'});
      await a.locator('.online-turn').waitFor();
      if(!await active(a).count()) [a,b]=[b,a];
      await active(a).waitFor();
      return;
    }
    throw Error('Too many redraws');
  }
  stage='shared opening';
  await host.click('[data-manage-opening]');
  await action(host,'rotate').first().waitFor();
  await action(host,'show-opening').click();
  await host.locator('.opening-layer').waitFor();
  await drawStarter();
  await a.locator('.turn-badge [data-dismiss]').click();
  assert.equal(await b.locator('.turn-badge').count(),0);
  assert.equal(await main.locator('.turn-badge').count(),0);
  const nextName=(await b.locator('.together-board thead th').nth(1).innerText()).includes('Alice')?'Alice':'Bo';
  await a.locator('[data-profile-seat]').first().click();
  await a.locator('.profiles-dialog [data-close]').click();
  await Promise.all([fits(a),fits(b),fits(main)]);
  const reviewOpen = () => b.locator('[data-score-review]').getAttribute('open');
  assert.equal(await reviewOpen(),null);
  assert.equal(await b.locator('.together-board thead th').count(),3);
  assert.equal(await b.locator('.category-table thead th').count(),rounds+2);
  stage = 'live roll and holds';
  assert.equal(await rollButton(a).locator('.rail-rolls').textContent(),'3');
  await verifyTableTurn(a,b,main);
  assert.equal(await reviewOpen(),null);
  await b.getByLabel('Game menu',{exact:true}).click();
  await b.locator('[data-score-review] summary').click();
  await b.getByLabel('Game menu',{exact:true}).click();
  await b.context().setOffline(true);
  await b.locator('.connection').filter({hasText:/Offline|Reconnecting/}).waitFor();
  const chance = a.locator('td [data-online="select"][data-id="12"]');
  await chance.click();
  await a.locator('.confirm-layer').waitFor();
  assert.equal(await main.locator('.confirm-layer').count(),0);
  await a.click('.confirm-layer [data-back]');
  await chance.click();
  await b.context().setOffline(false);
  await b.locator('.connection').filter({hasText:'Live'}).waitFor({state:'attached'});
  await main.reload();
  await a.click('.confirm-layer [data-online=confirm]');
  await Promise.all([watcher(a,nextName).waitFor(),active(b).waitFor(),watcher(main,nextName).waitFor()]);
  console.log('PASS setup, rejected request retry, profile close, foreground player, host start, explicit confirmation and live controls');
  stage = 'complete rounds';
  await b.locator('.turn-badge [data-dismiss]').click();
  for (const p of [a,b]) {
    if(p===b)await rollButton(p).click({delay:600});
    else await p.locator('.team-menu > details > summary').click();
    await p.locator('.team-menu [data-one-tap-scoring]').check();
    await p.locator('.team-menu > details > summary').click();
  }
  for(let turn=1;turn<2*rounds*13;turn++) {
    if (turn % 26 === 0) {
      const round=turn/26;
      stage='readiness after round '+round;
      await a.locator('[data-podium-action="continue"]').waitFor();
      assert.ok(!readyCalls.get(a).includes(round));
      if(round===1){
        await b.locator('[data-podium-action="continue"]').waitFor();
        await b.context().setOffline(true);
        await a.locator('[data-podium-action="continue"]').click();
        await a.locator('.ready-panel li strong').filter({hasText:'Ready'}).waitFor();
        await action(a,'round-results').click();
        await a.locator('[data-podium-action="continue"]').click();
        assert.equal(readyCalls.get(a).filter(n=>n===1).length,1);
        await b.context().setOffline(false);
      }
      if(round!==1)await a.locator('[data-podium-action="continue"]').click();
      await b.locator('[data-podium-action="continue"]').click();
      await drawStarter();
      for(const page of [a,b])assert.equal(readyCalls.get(page).filter(n=>n===round).length,1);
      for(const page of [host,main])assert.deepEqual(readyCalls.get(page),[]);
    }
    stage='turn '+turn;
    const p = turn%2 ? b : a;
    await active(p).waitFor();
    if(turn===1)await rollButton(p).click();
    else await p.locator('.turn-badge [data-first-roll]').click();
    const choice = p.locator('[data-online="select"]:enabled').first();
    await choice.click();
  }
  await main.locator('[data-podium-action="dismiss"]').click();
  await main.getByRole('heading',{name:'Game complete'}).waitFor();
  const total = await main.locator('output[aria-label="Final score"]').first().textContent();
  assert.match(total,/^\d+$/);
  for(const p of [host,a,b,main]) await fits(p);
  assert.deepEqual(errors,[]);
  console.log('PASS Online game creation, two private invitations, three independent table views, holds, rerolls, timer, score review, snapshot restoration, automatic progression and '+rounds+'-round finish.');
} catch(error) {
  // Private invitation hashes can be included in Playwright errors. Keep logs public-safe.
  console.error(stage, String(error.message).replace(/#[^\s"']+\/[0-9a-f]{32}[^\s"']*/gi,'[private route]'));
  process.exitCode=1;
} finally {await browser.close();}
