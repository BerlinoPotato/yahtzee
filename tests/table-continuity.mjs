import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { adminIdentity, databaseOrigin, loginAdmin } from './live.mjs';

const account = await adminIdentity();
const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4175) + '/yahtzee/';
const browser = await chromium.launch();
let gameId;
try {
  const embedded = await browser.newPage({userAgent:'Mozilla/5.0 (iPhone) Mobile Line/15.0'});
  await embedded.goto(site+'#solo');
  const handoff = embedded.getByRole('link',{name:'Open in browser'});
  await handoff.waitFor();
  const start = new URL(await handoff.getAttribute('href'));
  assert.equal(start.hash,'#solo');
  assert.equal(start.searchParams.get('openExternalBrowser'),'1');
  assert.equal(await embedded.locator('[data-auth="login"]').count(),0);
  await embedded.close();
  const phone = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const desktop = await browser.newPage({viewport:{width:1262,height:1023}});
  await phone.goto(start.href);
  await loginAdmin(phone,account);
  const setup=phone.locator('[data-online-form="create-solo"]');
  await setup.locator('[name=gameName]').fill('Table layout test');
  await setup.locator('[name=playerName]').fill('Sam');
  assert.equal(await setup.locator('[name=rollDurationMs]').count(),0);
  await setup.locator('[name=robotCount]').selectOption('2');
  await setup.locator('[type=submit]').click();
  await phone.waitForURL(url=>/^#solo\/[0-9a-f]{32}$/.test(url.hash));
  gameId=phone.url().slice(-32);
  await desktop.goto(phone.url());
  await loginAdmin(desktop,account);
  await desktop.getByRole('heading',{name:'Your turn',exact:true}).waitFor();
  const desktopTurn=desktop.locator('[data-player-rail]');
  await desktopTurn.locator('.dice-tray').waitFor();
  assert.equal(await desktopTurn.locator('.dice-throw-left').isVisible(),false,'desktop uses one Roll button');
  assert.ok((await desktopTurn.boundingBox()).height<200,'desktop board leaves room for scoring');
  await desktopTurn.locator('.rail-scores summary').click();
  await desktopTurn.locator('.online-runners').waitFor();
  await desktopTurn.locator('.rail-scores summary').click();
  if (process.env.DESKTOP_TABLE_PREVIEW) await desktop.screenshot({path:process.env.DESKTOP_TABLE_PREVIEW});
  const tray=phone.locator('.dice-tray');
  await tray.waitFor();
  const rail=phone.locator('.dice-throw-right');
  await phone.locator('.solo-scorecards').scrollIntoViewIfNeeded();
  await phone.evaluate(()=>scrollTo(0, document.body.scrollHeight));
  const bounds=await phone.evaluate(()=>{
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    const area=rect('.dice-play-area'), dice=rect('.dice-tray'), roll=rect('.dice-throw-right');
    return {pinned:Math.abs(rect('.online-turn').top)<2, inside:roll.right<=area.right && roll.left>=dice.right-1,
      tall:roll.height>=dice.height-2, leftVisible:rect('.dice-throw-left').width>0};
  });
  assert.deepEqual(bounds,{pinned:true,inside:true,tall:true,leftVisible:false});
  await phone.locator('.rail-scores summary').click();
  await phone.locator('.rail-scores .online-runners').waitFor();
  await phone.locator('.rail-scores summary').click();
  await phone.evaluate(()=>scrollTo(0,180));
  await phone.evaluate(()=>{
    const tray=document.querySelector('.dice-tray');
    window.trayProbe={removed:false,min:Infinity,max:-Infinity};
    const sample=()=>{
      const y=tray.getBoundingClientRect().top-tray.closest(".online-turn").getBoundingClientRect().top;
      window.trayProbe.min=Math.min(window.trayProbe.min,y);
      window.trayProbe.max=Math.max(window.trayProbe.max,y);
      requestAnimationFrame(sample);
    };
    sample();
    new MutationObserver(events=>{
      if(events.some(e=>Array.from(e.removedNodes).some(el=>el===tray || el.contains?.(tray)))) window.trayProbe.removed=true;
    }).observe(document.querySelector('#app'),{subtree:true,childList:true});
  });
  const settings = phone.locator('.dice-settings');
  await settings.locator('summary').click();
  await settings.getByRole('button',{name:'XL',exact:true}).click();
  await settings.locator('summary').click();
  await rail.click();
  const choice=phone.locator('[data-rank="best"] [data-online="select"]:enabled').first();
  await choice.waitFor();
  const first=phone.locator('[data-dice-index="0"]');
  assert.ok(await tray.locator('.dice-canvas').isVisible(), 'phone shows the 3D roll');
  assert.equal(await first.getAttribute('data-dice-rendered-face'), await first.getAttribute('data-dice-face'));
  await first.click();
  await desktop.locator('[data-dice-index="0"][data-dice-held="true"]').waitFor();
  assert.equal(await desktop.locator('[data-dice-index="0"]').getAttribute('data-dice-face'),await first.getAttribute('data-dice-face'));
  await choice.click();
  await phone.locator('[data-online="confirm"]:enabled').waitFor();
  await desktop.locator('[data-online="confirm"]:enabled').waitFor();
  if (process.env.TABLE_MOBILE_PREVIEW) {
    await phone.evaluate(()=>scrollTo(0,0));
    await phone.screenshot({path:process.env.TABLE_MOBILE_PREVIEW});
    await desktop.locator('.solo-score-table').screenshot({path:process.env.TABLE_MOBILE_PREVIEW.replace(/\.png$/, '-scorecard.png')});
  }
  const probe=await phone.evaluate(()=>window.trayProbe);
  assert.equal(probe.removed,false,'live update detached the dice table');
  assert.ok(probe.max-probe.min<=1,'board moved '+(probe.max-probe.min)+' pixels');
  await desktop.route('**/dice-table.js', route=>route.abort());
  await desktop.goto(site+'#online/main/'+gameId);
  await desktop.reload();
  const fallback=desktop.locator('.online-fallback [data-online="roll"]');
  await fallback.waitFor();
  assert.equal(await fallback.isDisabled(),true);
  await fallback.evaluate(el=>{ window.previousFallbackButton=el; });
  await desktop.waitForTimeout(650);
  assert.equal(await fallback.evaluate(el=>el===window.previousFallbackButton),true,'Fallback controls survive clock ticks');
  console.log('PASS mobile board remains attached and stable during roll, hold and score selection. Two independent sessions for one Google emulator account share the same held die.');
} finally {
  await browser.close();
  if(gameId) await fetch(databaseOrigin+'/onlineGames/'+gameId+'.json?ns=demo-yahtzee-default-rtdb',{method:'DELETE',headers:{Authorization:'Bearer owner'}});
}
