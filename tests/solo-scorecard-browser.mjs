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
while (record.public.round === 1 || record.public.turn.ordinal === 1) {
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
    const page = await browser.newPage({viewport:{width,height:800},hasTouch:width < 720,reducedMotion:'reduce'});
    await page.addInitScript(() => {
      localStorage.setItem('yahtzee.oneTapScoring','true');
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
  const opener = mobile.page.locator('[data-open-dice]');
  const tray = mobile.page.getByRole('dialog',{name:'Dice tray'});
  const floating = tray.getByRole('button',{name:/Roll dice/});
  await opener.waitFor();
  assert.equal(await desktop.page.locator('[data-open-dice]').isVisible(),false);
  await mobile.page.setViewportSize({width:980,height:1450});
  await mobile.page.evaluate(()=>window.scrollTo(0,450));
  const wideTouch = await opener.boundingBox();
  assert.ok(wideTouch && wideTouch.x + wideTouch.width >= 948 && wideTouch.y + wideTouch.height >= 1418 &&
    wideTouch.x + wideTouch.width <= 980 && wideTouch.y + wideTouch.height <= 1450,
    'Dice opener stays at the visible bottom right in a wide touch layout');
  await mobile.page.setViewportSize({width:360,height:800});
  const phoneEntry = await opener.boundingBox();
  assert.ok(phoneEntry.width>=112 && phoneEntry.height>=64 && phoneEntry.y+phoneEntry.height<=800,
    'Expected a large phone opener inside the viewport, measured ' + JSON.stringify(phoneEntry));
  const fallback = await browser.newPage({viewport:{width:360,height:800}});
  await fallback.route('**/dice-table.js',request=>request.abort());
  await fallback.goto(mobile.page.url());
  await fallback.locator('.online-fallback [data-online="roll"]:enabled').waitFor();
  await fallback.getByRole('button',{name:'Show dice'}).click();
  await fallback.getByRole('dialog').getByRole('button',{name:/Roll dice/}).waitFor();
  await fallback.close();
  await opener.tap();
  await tray.waitFor();
  const back = tray.getByRole('button',{name:/^Back\b/i});
  const backBox = await back.boundingBox();
  assert.ok(backBox && backBox.width>=44 && backBox.height>=44);
  await back.tap();
  await tray.waitFor({state:'hidden'});
  await opener.tap();
  const initial = await floating.boundingBox();
  const touch = await mobile.page.context().newCDPSession(mobile.page);
  const touchEvent = (type,x,y) => touch.send('Input.dispatchTouchEvent',{type,
    touchPoints:x == null ? [] : [{x,y}]});
  await touchEvent('touchStart',initial.x+30,initial.y+30);
  await touchEvent('touchMove',130,490);
  await touchEvent('touchEnd');
  assert.ok(Math.abs((await floating.boundingBox()).x-100) < 2);
  await touchEvent('touchStart',130,490);
  await touchEvent('touchCancel');
  const readGame = async () => (await (await fetch(gameUrl,{headers})).json()).public;
  assert.equal((await readGame()).turn.rolls,1);
  await mobile.page.setViewportSize({width:320,height:450});
  await mobile.page.waitForFunction(()=>{
    const bounds=document.querySelector('.dice-focus-grip').getBoundingClientRect();
    return bounds.left>=0 && bounds.top>=0 && bounds.right<=innerWidth && bounds.bottom<=innerHeight;
  });
  await mobile.page.setViewportSize({width:360,height:800});
  const cross = mobile.card.locator('[data-cross-out] .score-square').first();
  assert.equal(await cross.evaluate(el=>getComputedStyle(el).color),'rgb(174, 32, 54)');
  const hold = tray.getByRole('button',{name:'Hold die 2, 2'});
  await hold.tap();
  await tray.getByRole('button',{name:'Release die 2, 2'}).waitFor();
  await desktop.page.waitForFunction(()=>document.querySelector('[data-dice-index="1"]')?.dataset.diceHeld === 'true');
  await floating.tap();
  await desktop.page.waitForFunction(()=>document.querySelector('.rail-rolls')?.textContent.includes('1'));
  await touchEvent('touchStart',10,220); await touchEvent('touchMove',10,330); await touchEvent('touchEnd');
  assert.ok(await tray.isVisible(),'downward swipe leaves the hosted hand open');
  await touchEvent('touchStart',10,330); await touchEvent('touchMove',10,220); await touchEvent('touchEnd');
  await tray.waitFor({state:'hidden'});
  await opener.tap();
  await tray.waitFor({timeout:2000});
  await back.tap();
  await desktop.card.locator('[data-online="select"]:enabled').first().waitFor();
  assert.equal((await readGame()).turn.rolls,2);
  for (const {card,page,frame} of [mobile,desktop]) {
    const header = card.locator('thead th');
    assert.equal(await page.locator('[data-one-tap-scoring]').count(),0);
    assert.equal(await header.count(),5);
    assert.deepEqual(await header.allTextContents(),['Category / dice',...record.public.players.map(player =>
      'Ivory dice' + player.name + (player.robot ? 'Robot' : 'You'))]);
    assert.equal(await card.locator('tr:has(.category)').count(),13);
    assert.equal(await card.locator('tr:has(.category) td:not(:nth-child(2)) button').count(),0);
    const dimensions = await frame.evaluate(el=>({scroll:el.scrollWidth-el.clientWidth,
      page:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(dimensions.page <= dimensions.viewport);
    assert.equal(dimensions.scroll > 1,dimensions.viewport === 360);
    const history = page.getByRole('combobox',{name:'Round history',exact:true});
    await history.selectOption('round-1');
    await card.getByRole('region',{name:'Table scorecards, round 1',exact:true}).waitFor();
    assert.equal(await card.locator('td.locked').count(),52);
    assert.equal(await card.locator('[data-online="select"],[data-online="confirm"]').count(),0);
    await history.selectOption('results');
    const podium = page.getByRole('dialog');
    await podium.getByText('Round 1 results',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await history.inputValue(),'round-1');
    await history.selectOption('main');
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
  const picker = desktop.page.getByRole('combobox',{name:'Round history'});
  await picker.selectOption('round-1');
  assert.equal(await desktop.card.locator(selected).count(),0);
  await picker.selectOption('main');
  await desktop.card.locator(selected).waitFor();
  await desktop.page.waitForTimeout(3200);
  assert.ok(await desktop.card.locator(selected).isVisible(),'Solo waits for explicit confirmation despite saved one-tap preference');
  assert.equal(await mobile.frame.evaluate(el=>el.scrollLeft),left);
  for (const {page,card} of [mobile,desktop]) {
    assert.equal(await card.locator('tr:has(.category:text-is("Ones")) td:nth-child(2)[data-latest-score]').count(),1);
    await page.evaluate(()=>{ window.playedTones.length=0; });
  }
  const confirm = desktop.card.getByRole('button',{name:/^CONFIRM Chance,/});
  assert.equal(await confirm.innerText(),'CONFIRM');
  const box = await confirm.boundingBox();
  assert.ok(box.width>=44 && box.height>=44,'Confirm is a full touch target in the selected cell');
  assert.equal((await readGame()).turn.selection.category,12);
  assert.equal(await desktop.page.evaluate(()=>localStorage.getItem('yahtzee.oneTapScoring')),'true');
  await desktop.card.locator(selected).click();
  for (const {page,card} of [mobile,desktop]) {
    await card.locator('tr:has(.category:text-is("Chance")) td:nth-child(2)[data-latest-score]').waitFor();
    assert.equal(await card.locator('tr:has(.category:text-is("Ones")) td:nth-child(2)[data-latest-score]').count(),0);
    assert.equal(await card.locator('.locked-mark').evaluateAll(marks=>marks.flatMap(mark=>mark.getAnimations()).length),0);
    assert.equal(await card.locator('[data-online="select"],[data-online="confirm"]').count(),0);
    assert.deepEqual(await page.evaluate(() => window.playedTones.slice(0,5)),[523,659,784,330,392],
      'score confirmation and next robot turn chimes');
  }
  await mobile.page.reload();
  await mobile.card.locator('tr:has(.category:text-is("Chance")) td:nth-child(2)[data-latest-score]').waitFor();
  console.log('PASS phone and desktop scorecards, fallback control, touch drag/cancel/tap, resize, per-player highlights, reduced motion, peer updates and reload.');
} catch (error) {
  console.error(String(error.message).replace(/[a-f0-9]{32}/gi,'[private ID]'));
  process.exitCode = 1;
} finally {
  await browser.close();
  const cleaned = await fetch(gameUrl,{method:'DELETE',headers});
  assert.equal(cleaned.status,200);
}
