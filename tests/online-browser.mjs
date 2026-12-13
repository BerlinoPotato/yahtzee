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
let stage = 'create';
try {
  const [host,a,b,main] = await Promise.all([390,360,390,360].map(pageFor));
  await host.goto(site);
  await loginAdmin(host);
  await host.getByRole('link',{name:'Online dice'}).click();
  await form(host,'create').locator('[name=gameName]').fill('Friday online table');
  await form(host,'create').locator('[name=rounds]').fill('6');
  assert.equal(await form(host,'create').locator('[name=rollDurationMs]').count(),0);
  await submit(host,'create').click();
  await form(host,'add').waitFor();
  const invites = [await add(host,'Alice',0),await add(host,'Bo',1)];
  const mainHash = await host.getByRole('link',{name:'View MAIN'}).getAttribute('href');
  await Promise.all([a.goto(invites[0]),b.goto(invites[1]),main.goto(site+mainHash)]);
  await loginAdmin(main);
  await action(host,'start').click();
  await Promise.all([active(a).waitFor(),watcher(b,'Alice').waitFor(),watcher(main,'Alice').waitFor()]);
  await Promise.all([fits(a),fits(b),fits(main)]);
  const reviewOpen = () => b.locator('[data-score-review]').getAttribute('open');
  assert.equal(await reviewOpen(),null);
  assert.equal(await b.locator('.together-board thead th').count(),3);
  assert.equal(await b.locator('.category-table thead th').count(),8);
  stage = 'live roll and holds';
  await verifyTableTurn(a,b,main);
  assert.equal(await reviewOpen(),null);
  await b.getByLabel('Game menu',{exact:true}).click();
  await b.locator('[data-score-review] summary').click();
  await b.getByLabel('Game menu',{exact:true}).click();
  await b.context().setOffline(true);
  await b.locator('.connection').filter({hasText:/Offline|Reconnecting/}).waitFor();
  const chance = a.locator('td [data-online="select"][data-id="12"]');
  await chance.click();
  await action(a,'confirm').waitFor();
  await b.context().setOffline(false);
  await b.locator('.connection').filter({hasText:'Live'}).waitFor({state:'attached'});
  await main.reload();
  await action(a,'confirm').click();
  await Promise.all([watcher(a,'Bo').waitFor(),active(b).waitFor(),watcher(main,'Bo').waitFor()]);
  stage = 'complete six rounds';
  for (const p of [a,b]) {
    await p.locator('.team-menu > details > summary').click();
    await p.locator('.team-menu [data-one-tap-scoring]').check();
    await p.locator('.team-menu > details > summary').click();
  }
  for(let turn=1;turn<2*6*13;turn++) {
    if (turn % 26 === 0) {
      await Promise.all([a,b].map(page=>action(page,'ready').click()));
    }
    const p = turn%2 ? b : a;
    await active(p).waitFor();
    await rollButton(p).click();
    const choice = p.locator('[data-online="select"]:enabled').first();
    await choice.click();
  }
  await main.locator('[data-podium-action="dismiss"]').click();
  await main.getByRole('heading',{name:'Game complete'}).waitFor();
  const total = await main.locator('output[aria-label="Final score"]').first().textContent();
  assert.match(total,/^\d+$/);
  for(const p of [host,a,b,main]) await fits(p);
  assert.deepEqual(errors,[]);
  console.log('PASS Online game creation, two private invitations, three independent table views, holds, rerolls, timer, score review, snapshot restoration, automatic progression and six-round finish.');
} catch(error) {
  // Private invitation hashes can be included in Playwright errors. Keep logs public-safe.
  console.error(stage, String(error.message).replace(/#[^\s"']+\/[0-9a-f]{32}[^\s"']*/gi,'[private route]'));
  process.exitCode=1;
} finally {await browser.close();}
