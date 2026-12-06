import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {identity,databaseOrigin} from './live.mjs';
import {transition} from '../server/turn-engine.mjs';

const id=()=>randomBytes(16).toString('hex');
const gameId=id(), human=await identity();
const url=databaseOrigin+'/onlineGames/'+gameId+'.json?ns=demo-yahtzee-default-rtdb';
const site='http://127.0.0.1:'+(process.env.SITE_PORT || 4175)+'/yahtzee/';
const record=transition(null,'fixture-host',{action:'create-solo',gameId,requestId:id(),name:'Pictures',
  playerName:'Sam',robotCount:1,playerUid:human.id,rounds:1,rollDurationMs:900},{now:Date.now()},true).record;
const headers={Authorization:'Bearer owner','Content-Type':'application/json'};
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
try {
  const seed=await fetch(url+'&print=silent',{method:'PUT',headers,body:JSON.stringify(record)});
  assert.equal(seed.status,204);
  const [player,peer]=await Promise.all([390,1100].map(async width=>{
    const page=await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    if(process.env.PROFILE_TEST_API_PORT) await page.route('**/config.js',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace('127.0.0.1:8790','127.0.0.1:'+Number(process.env.PROFILE_TEST_API_PORT))});
    });
    await page.goto(site+'#online/play/'+gameId+'/'+human.secret);
    await page.locator('.solo-scorecards').waitFor();
    return page;
  }));
  async function open(slot = '1'){
    const scores=player.locator('.rail-scores');
    if(!await scores.evaluate(el=>el.open)) await scores.locator('summary').first().click();
    await scores.getByRole('button',{name:'Player profiles'}).click();
    return player.locator('dialog[open] form[data-profile-slot="'+slot+'"]');
  }
  const form=await open();
  for (const width of [360,1100,390]) {
    await player.setViewportSize({width,height:820});
    const gallery=form.locator('.dice-gallery');
    assert.equal(await gallery.getByRole('radio').count(),18);
    assert.equal(await gallery.locator('svg:visible').count(),18);
    assert.ok(await gallery.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  const image=await player.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=250;canvas.height=170;
    const c=canvas.getContext('2d');c.fillStyle='#276947';c.fillRect(0,0,250,170);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await form.locator('[name=profileName]').fill('Wanda');
  const ownerForm=player.locator('dialog form[data-profile-slot="0"]');
  await ownerForm.locator('[name=profileName]').fill('');
  await player.getByRole('button',{name:'Save all changes'}).click();
  await player.locator('.profile-status').filter({hasText:'Enter a name'}).waitFor();
  assert.equal(await form.locator('[name=profileName]').inputValue(),'Wanda');
  await ownerForm.locator('[name=profileName]').fill('Alex');
  await ownerForm.locator('label').filter({has:player.getByRole('radio',{name:'Pikachu',exact:true})}).click();
  await form.locator('label').filter({has:player.getByRole('radio',{name:'Tabby Cat',exact:true})}).click();
  await form.locator('input[type=file]').setInputFiles({name:'robot.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await player.getByRole('button',{name:'Save all changes'}).click();
  await peer.locator('.solo-score-table th').filter({hasText:'Alex'}).waitFor();
  const heading=peer.locator('.solo-score-table th').filter({hasText:'Wanda'});
  const thumb=heading.locator('img');
  await thumb.waitFor();
  await heading.getByRole('img',{name:'Tabby Cat dice'}).waitFor();
  await peer.waitForFunction(()=>[...document.querySelectorAll('.solo-score-table img')].some(img=>img.complete&&img.naturalWidth===96));
  assert.ok((await thumb.getAttribute('src')).startsWith('data:image/jpeg;base64,'));
  await player.reload();
  const again=await open();
  assert.equal(await again.locator('[name=profileName]').inputValue(),'Wanda');
  assert.equal(await again.locator('[name=diceSet]:checked').inputValue(),'tabby');
  await again.locator('[name=removePicture]').check();
  await player.getByRole('button',{name:'Save all changes'}).click();
  await thumb.waitFor({state:'detached'});
  await peer.locator('.dice-table[data-dice-set="pikachu"]').waitFor();
  const openScores=player.locator('details.rail-scores[open] > summary');
  if (await openScores.count()) await openScores.click();
  await player.locator('[data-dice-action="roll"]').click();
  await player.locator('[data-rank="cross"] .score-square:enabled').first().waitFor();
  const choiceColors=await player.locator('.score-square:enabled').evaluateAll(
    choices=>[...new Set(choices.map(choice=>getComputedStyle(choice).backgroundColor))]);
  assert.deepEqual(choiceColors,['rgb(101, 162, 228)']);
  console.log('PASS game-scoped robot rename, PNG to 96px JPEG upload/removal, robot and human dice sets, peer scorecard and tray synchronization, reload.');
} catch(error) {
  console.error(String(error.message).replace(/[a-f0-9]{32}/gi,'[private ID]'));process.exitCode=1;
} finally {
  await browser.close();
  await fetch(url+'&print=silent',{method:'DELETE',headers});
}
