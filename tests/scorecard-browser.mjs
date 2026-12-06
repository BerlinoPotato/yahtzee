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
  for (const mode of ['online','physical']) {
    const openPlayer = async slot => {
      const page = await browser.newPage({viewport:{width:360,height:780},hasTouch:true});
      if (process.env.PROFILE_TEST_API_PORT) await page.route('**/config.js',async route=>{
        const response=await route.fetch();
        await route.fulfill({response,body:(await response.text()).replace('127.0.0.1:8790','127.0.0.1:'+Number(process.env.PROFILE_TEST_API_PORT))});
      });
      await page.goto(site+(mode==='online' ? '#online/play/'+online+'/' : '#play/')+players[slot].secret);
      return page;
    };
    const savedScore = async slot => {
      const account = players[slot];
      if (mode === 'physical') return database('/games/'+physical+'/players/'+slot+'/cards/6/6',{account});
      const scores = await database('/onlineGames/'+online+'/public/players/'+slot+'/scores',{account});
      return scores.find(entry=>entry.round === 6 && entry.ordinal === 6) ?? null;
    };
    const page = await openPlayer(0);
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
    assert.deepEqual([...colors],['rgb(198, 228, 251)']);
    assert.equal(await cross.evaluate(el=>getComputedStyle(el).color),'rgb(174, 32, 54)');
    if (mode==='online' && process.env.CAPTURE_CARD) await card.locator('.score-scroll').screenshot({path:'.local/score-choices-mobile.png'});
    await card.locator('.score-scroll').evaluate(el=>{
      const current = el.querySelector('thead [aria-current="step"]');
      el.scrollLeft += current.getBoundingClientRect().right-el.getBoundingClientRect().right;
    });
    const heights=()=>card.locator('tr:has(> th .category)').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height));
    const beforeSelection=await heights();
    await alternate.click();
    const preview = card.locator('[data-choice="12"] .inline-confirm');
    await preview.waitFor({timeout:2500});
    assert.equal(await preview.locator('..').innerText(),'CONFIRM');
    assert.deepEqual(await heights(),beforeSelection);
    // The superseded three-second deadline must never commit a preview.
    await page.waitForTimeout(3300);
    assert.equal(await savedScore(0),null,mode+' leaves the selected score uncommitted');
    assert.ok(await preview.isVisible());
    const finalCategory = mode === 'online' ? 0 : 11;
    const finalSquare = mode === 'online' ? best.locator('.score-square') : cross;
    await finalSquare.press('Enter');
    const oldKey = await card.locator('[data-latest-score]').getAttribute('data-score-key');
    await card.locator('[data-choice="'+finalCategory+'"] .inline-confirm').click();
    await card.locator('.score-square').first().waitFor({state:'detached'});
    const previous = card.locator('[data-score-key="'+oldKey+'"] .locked-mark');
    assert.ok(await previous.evaluate(mark=>mark.getAnimations().length > 0),mode+' fades the previous confirmation');
    const manual = await savedScore(0);
    assert.equal(manual.category,finalCategory);
    assert.equal(manual.value,mode === 'online' ? 2 : 0);
    if (mode === 'physical') assert.equal(manual.crossed,true);
    assert.equal(await card.locator('.category-table').count(),1);
    await card.locator('summary').click();
    assert.equal(await card.getAttribute('open'),null);
    await page.close();

    const second = await openPlayer(1);
    const toggle = second.locator('[data-one-tap-scoring]');
    await toggle.waitFor({state:'attached'});
    const settings = toggle.locator('xpath=ancestor::details[1]');
    assert.equal(await settings.getAttribute('open'),null,mode+' Settings initially collapsed');
    await settings.locator('summary').click();
    assert.equal(await toggle.isChecked(),false);
    await toggle.check();
    await second.reload();
    await toggle.waitFor({state:'attached'});
    assert.ok(await toggle.isChecked(),mode+' keeps one-tap choice across reload');
    if (mode === 'online') {
      await second.locator('[data-dice-action="roll"]:visible').first().click();
    } else {
      await second.locator('[name="faces"]').fill(faces.join(''));
    }
    const chance = second.locator('[data-score-review] [data-choice="12"] .score-square:enabled');
    await chance.waitFor();
    const value = Number(await chance.textContent());
    assert.ok(value >= 5 && value <= 30);
    await chance.click();
    await second.locator('[data-score-review] .score-square').first().waitFor({state:'detached'});
    const oneTap = await savedScore(1);
    assert.equal(oneTap.category,12);
    assert.equal(oneTap.value,value);
    await second.close();
  }
  console.log('PASS 360px Online and Physical scorecards: visible R6, 48px ranked squares, +35 bonus, durable manual confirmation, switching choices, collapsed Settings, remembered one-tap scoring, and persisted scores.');
} catch (error) {
  console.error(String(error.stack).replace(/[a-f0-9]{32}/gi,'[id]'));
  process.exitCode=1;
} finally { await browser.close(); }
