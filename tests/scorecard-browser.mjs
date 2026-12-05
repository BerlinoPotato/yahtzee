import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {identity, database, databaseOrigin} from './live.mjs';
import {transition} from '../server/turn-engine.mjs';

const site = 'http://127.0.0.1:'+(process.env.SITE_PORT || '4173')+'/yahtzee/';
const id = () => randomBytes(16).toString('hex');
const online = id(), physical = id();
const [host,...players] = await Promise.all([identity(),identity(),identity()]);
const faces = [1,1,2,2,3];
let record;
function move(actor,action,fields={},dice=faces) {
  const body = {action,gameId:online,requestId:id(),version:record?.public.version,turnId:record?.public.turn?.id,...fields};
  record = transition(record,actor.id,body,{now:Date.now()-60000,animationMs:0,dice},actor.id===host.id).record;
}
move(host,'create',{name:'Mobile scorecard',rounds:6,timerSeconds:0});
for (const [i,p] of players.entries()) move(host,'add',{name:['Alex','Bo'][i],playerUid:p.id});
move(host,'start');
// Advance deterministic, valid fixtures through five columns. The sixth starts at 62 upper points.
while (record.public.round < 6 || record.public.turn.ordinal <= 5) {
  const {ordinal,slot} = record.public.turn;
  const category = record.public.round < 6 ? ordinal-1 : ordinal;
  const dice = record.public.round < 6 ? [1,2,3,4,5] :
    [[2,2,2,1,1],[3,3,3,1,1],[4,4,4,1,1],[5,1,1,1,1],[6,6,6,6,6]][ordinal-1];
  move(players[slot],'roll',{},dice);
  move(players[slot],'select',{category});
  move(players[slot],'confirm');
}
move(players[0],'roll');
const cards = record.public.players.map(({name,scores})=>{
  const cards = {};
  for (const {round,...entry} of scores) (cards[round] ??= {})[entry.ordinal] = entry;
  return {name,cards};
});
const paths = {['onlineGames/'+online]:record,['hosts/'+physical]:host.id,['games/'+physical]:{
  meta:{name:'Physical card',round:6,max_rounds:6,status:'playing',ruleset:'column13'},players:cards
}};
for (const [i,p] of players.entries()) {
  paths['owners/'+physical+'/'+i] = p.id;
  paths['links/'+p.id] = {game:physical,slot:String(i)};
}
const seeded = await fetch(databaseOrigin+'/.json?ns=demo-yahtzee-default-rtdb&print=silent',{method:'PATCH',
  headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(paths)});
await seeded.text();
assert.equal(seeded.status,204,'local emulator fixture');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:360,height:780},hasTouch:true});
  for (const mode of ['online','physical']) {
    await page.goto(site+(mode==='online' ? '#online/play/'+online+'/' : '#play/')+players[0].secret);
    if (mode === 'physical') await page.locator('[name="faces"]').fill(faces.join(''));
    const card = page.locator('[data-score-review]');
    const best = card.locator('td[data-choice="0"][data-rank="best"]');
    await best.locator('button:enabled').waitFor();
    if (mode === 'online') {
      assert.equal(await page.locator('.online-turn ~ [data-score-review]').count(),1);
      assert.equal(await page.locator('.online-runners,.score-hero,.online-proposal').count(),0);
    }
    const sizes = await card.evaluate(el=>{
      const table = el.querySelector('.category-table'), frame = table.closest('.score-scroll');
      const header = table.querySelector('[aria-current="step"]').getBoundingClientRect();
      return {headers:[...table.tHead.rows[0].cells].map(c=>c.textContent), scroll:frame.scrollLeft,
        visible:header.left >= table.tHead.rows[0].cells[0].getBoundingClientRect().right-1 &&
          header.right <= frame.getBoundingClientRect().right+1, page:document.documentElement.scrollWidth<=innerWidth};
    });
    assert.deepEqual(sizes.headers.slice(1,-1),['R1','R2','R3','R4','R5','R6']);
    assert.ok(sizes.visible && sizes.scroll>0 && sizes.page,mode+' R6 initially visible beside sticky category');
    assert.equal(await card.locator('[data-rank="best"]').count(),1);
    assert.match(await best.locator('button').getAttribute('aria-label'),/2 points \+ 35 upper bonus/);
    const alternate = card.locator('[data-choice="12"][data-rank="positive"] button');
    const cross = card.locator('[data-choice="11"][data-rank="cross"] button');
    assert.equal(await cross.textContent(),'\u00d7');
    assert.equal(await card.locator('[data-choice="1"]').count(),0,'locked current category');
    const colors = new Set();
    for (const button of [best.locator('button'),alternate,cross]) {
      const box = await button.boundingBox();
      assert.equal(box.width,box.height); assert.ok(box.width>=48);
      colors.add(await button.evaluate(el=>getComputedStyle(el).backgroundColor));
    }
    assert.equal(colors.size,3);
    if (mode==='online' && process.env.CAPTURE_CARD) await card.locator('.score-scroll').screenshot({path:'.local/score-choices-mobile.png'});
    await card.locator('.score-scroll').evaluate(el=>{
      const current = el.querySelector('thead [aria-current="step"]');
      el.scrollLeft += current.getBoundingClientRect().right-el.getBoundingClientRect().right;
    });
    await alternate.click();
    const countdown = card.locator('[data-score-countdown]');
    await countdown.waitFor({timeout:2500});
    assert.ok(await countdown.getByRole('progressbar').count());
    await countdown.click();
    await countdown.waitFor({state:'detached'});
    await alternate.click();
    await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
    await countdown.waitFor({state:'detached'});
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.locator('.connection').filter({hasText:'Live'}).waitFor();
    await alternate.click();
    await countdown.waitFor();
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await countdown.waitFor({state:'detached'});
    await page.locator('.connection').filter({hasText:'Live'}).waitFor();
    await alternate.click();
    const chosen = mode === 'online' ? best.locator('.score-square') : cross;
    await chosen.press('Enter');
    if(mode === 'physical') {
      const confirm=card.locator('.inline-confirm');
      await confirm.waitFor();
      await page.waitForTimeout(3100);
      await confirm.click();
    } else {
      await card.locator('[data-choice="0"] [data-score-countdown]').waitFor();
      await page.waitForTimeout(800);
      assert.equal(await countdown.count(),1);
    }
    await card.locator('.score-square').first().waitFor({state:'detached'});
    assert.equal(await card.locator('.category-table').count(),1);
    await card.locator('summary').click();
    assert.equal(await card.getAttribute('open'),null);
  }
  const scored = await database('/onlineGames/'+online+'/public/players/0/scores',{account:players[0]});
  assert.equal(scored.at(-1).value,2);
  const crossed = await database('/games/'+physical+'/players/0/cards/6/6',{account:players[0]});
  assert.equal(crossed.crossed,true);
  console.log('PASS 360px Online and Physical full card, visible R6, 48px ranked squares, +35 bonus ranking, timed scoring, cancellation, switching, background and offline interruption, explicit cross-out and waiting review.');
} catch (error) {
  console.error(String(error.stack).replace(/[a-f0-9]{32}/gi,'[id]'));
  process.exitCode=1;
} finally { await browser.close(); }
