import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {identity, databaseOrigin} from './live.mjs';
import {transition, elapse} from '../server/turn-engine.mjs';

const id = () => randomBytes(16).toString('hex');
const gameId = id(), human = await identity();
const gameUrl = databaseOrigin + '/onlineGames/' + gameId + '.json?ns=demo-yahtzee-default-rtdb';
const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4175) + '/yahtzee/';
const headers = {Authorization:'Bearer owner','Content-Type':'application/json'};
let now = Date.now() - 3600000, record;
function context() { return {now,dice:[1,2,3,4,5],animationMs:900}; }
function humanAction(action, fields = {}) {
  record = transition(record,human.id,{gameId,requestId:id(),action,turnId:record.public.turn.id,
    version:record.public.version,...fields},context()).record;
}
record = transition(null,'fixture-host',{gameId,requestId:id(),action:'create-solo',
  name:'Comparison',playerName:'Sam',robotCount:3,playerUid:human.id,rounds:2,rollDurationMs:900},context(),true).record;
while (record.public.round === 1) {
  if (record.public.turn.slot === '0') {
    const category = record.public.turn.ordinal - 1;
    humanAction('roll');
    now += 900;
    humanAction('select',{category});
    humanAction('confirm');
  } else {
    now = record.nextDeadlineAt;
    record = elapse(record,context());
  }
}
humanAction('roll');
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const seeded = await fetch(gameUrl + '&print=silent',{method:'PUT',headers,body:JSON.stringify(record)});
  assert.equal(seeded.status,204);
  async function open(width) {
    const page = await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'});
    await page.addInitScript(() => {
      localStorage.setItem('yahtzee.live.audio',JSON.stringify({enabled:true,volume:0.4,ticks:'off'}));
      window.playedTones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.playedTones.push(this.frequency.value);
        return start.apply(this,args);
      };
    });
    await page.goto(site + '#online/play/' + gameId + '/' + human.secret);
    const card = page.locator('.solo-scorecards');
    await card.locator('[data-online="select"]:enabled').first().waitFor();
    return {page,card,frame:card.locator('.score-scroll')};
  }
  const [mobile,desktop] = await Promise.all([open(360),open(1200)]);
  for (const {card,page,frame} of [mobile,desktop]) {
    const header = card.locator('thead th');
    assert.equal(await header.count(),5);
    assert.deepEqual(await header.allTextContents(),['Category / dice',...record.public.players.map(player =>
      player.name + (player.robot ? 'Robot' : 'You'))]);
    assert.equal(await card.locator('tr:has(.category)').count(),13);
    assert.equal(await card.locator('tr:has(.category) td:not(:nth-child(2)) button').count(),0);
    const dimensions = await frame.evaluate(el=>({scroll:el.scrollWidth-el.clientWidth,
      page:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(dimensions.page <= dimensions.viewport);
    assert.equal(dimensions.scroll > 1,dimensions.viewport === 360);
    await page.getByRole('button',{name:'Previous round'}).click();
    await card.getByText('Round 1 of 2').waitFor();
    assert.equal(await card.locator('td.locked').count(),52);
    assert.equal(await card.locator('[data-online="select"],[data-online="confirm"]').count(),0);
    await page.getByRole('button',{name:'Current round'}).click();
    await card.locator('[data-online="select"]:enabled').first().waitFor();
  }
  const left = await mobile.frame.evaluate(el=>{
    el.scrollLeft = el.scrollWidth;
    const heading = el.querySelector('th').getBoundingClientRect();
    if (Math.abs(heading.left - el.getBoundingClientRect().left)>2) throw Error('Sticky heading moved');
    return el.scrollLeft;
  });
  assert.ok(left>0);
  await desktop.card.locator('[data-online="select"][data-id="12"]').click();
  const selected = '[data-online="confirm"][data-id="12"]:enabled';
  await mobile.card.locator(selected).waitFor();
  await desktop.page.waitForTimeout(3200);
  assert.ok(await desktop.card.locator(selected).isVisible(),'default selection waits for explicit confirmation');
  assert.equal(await mobile.frame.evaluate(el=>el.scrollLeft),left);
  await desktop.card.locator(selected).click();
  for (const {page,card} of [mobile,desktop]) {
    await card.locator('tr:has(.category:text-is("Chance")) td.locked').first().waitFor();
    assert.equal(await card.locator('[data-online="select"],[data-online="confirm"]').count(),0);
    assert.deepEqual(await page.evaluate(() => window.playedTones.slice(0,4)),[440,587,330,392],
      'score confirmation and next robot turn chimes');
  }
  console.log('PASS solo comparison at 360px and desktop with three robots, complete prior round, current-round scoring, sticky category and scroll retention during peer updates.');
} catch (error) {
  console.error(String(error.message).replace(/[a-f0-9]{32}/gi,'[private ID]'));
  process.exitCode = 1;
} finally {
  await browser.close();
  const cleaned = await fetch(gameUrl,{method:'DELETE',headers});
  assert.equal(cleaned.status,200);
}
