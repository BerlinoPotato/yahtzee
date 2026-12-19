import {startAsHuman,openPreferences} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage({viewport:{width:430,height:932}});
  await page.goto(process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html');
  await page.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(page);
  const settings = page.locator('#offline-settings');
  const setup = page.locator('#offline-setup');
  async function restartSetup() {
    await openPreferences(page);
    await settings.getByRole('button',{name:'Restart game'}).click({timeout:3500});
    await setup.waitFor();
  }
  const saved = () => page.evaluate(async()=> (await import('./offline-game.js')).loadOfflineGame());
  await page.locator('.dice-throw-right').click();
  await page.locator('[data-online=select]').first().waitFor();
  const prior = await saved();
  await restartSetup();
  await setup.getByRole('button',{name:'Resume current game'}).click();
  assert.deepEqual(await saved(),prior);
  await restartSetup();
  await page.evaluate(async()=>{
    const model = await import('./offline-game.js');
    await model.applyOfflineAction(await model.loadOfflineGame(),{type:'hold',index:0});
  });
  await setup.getByRole('button',{name:'Start new match'}).click();
  await page.getByText(/changed in another tab/).waitFor();
  assert.equal((await saved()).id,prior.id);
  await setup.getByRole('button',{name:'Resume current game'}).click();
  await restartSetup();
  await setup.getByLabel('Your name').fill('River');
  await setup.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'2'}).check();
  await setup.getByRole('button',{name:'Start new match'}).click();
  await startAsHuman(page);
  await page.locator('#offline-card th[title="River"]').first().waitFor();
  await page.reload();
  const next = await saved();
  assert.notEqual(next.id,prior.id);
  assert.equal(next.players.length,3);
  assert.equal(next.turn.rolls,0);
  assert.ok(next.players.every(p=>p.scores.length===0));
  console.log('PASS restart an unfinished match, resume the rolled hand, reject stale replacement, and persist a fresh match');
  await openPreferences(page);
  await settings.getByLabel('Roll speed').selectOption('3000');
  await page.evaluate(()=>{
    const start = AudioBufferSourceNode.prototype.start;
    window.recordingDurations = [];
    AudioBufferSourceNode.prototype.start = function(...args) {
      recordingDurations.push(this.buffer.duration);
      return start.apply(this,args);
    };
    crypto.getRandomValues = bytes => bytes.fill(0);
  });
  await settings.getByRole('button',{name:'Play Yahtzee!'}).click();
  await page.waitForFunction(()=>recordingDurations.length);
  const shoutDuration = await page.evaluate(()=>recordingDurations.pop());
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('.dice-throw-right').click();
  await page.waitForFunction(()=>document.querySelector('.dice-tap[data-dice-moving=true]'));
  await restartSetup();
  await page.waitForTimeout(2600);
  assert.equal(await page.evaluate(duration=>recordingDurations.includes(duration),shoutDuration),false);
  await setup.getByRole('button',{name:'Resume current game'}).click();
  assert.deepEqual((await saved()).turn.dice,[1,1,1,1,1]);
  assert.equal(await page.locator('[data-online=select]').first().isVisible(),true);
  console.log('PASS restart during a slow Yahtzee suppresses the pending call and resumes the settled hand');
} finally { await browser.close(); }
