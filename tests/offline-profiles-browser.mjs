import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const page = await context.newPage();
  await page.goto(process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html');
  await page.getByText('Ready for offline play',{exact:true}).waitFor();
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(page);
  await page.locator('.solo-score-table thead th').nth(1).click();
  const form = page.locator('#robot-form');
  assert.equal(await form.locator('[name=robot] option').count(),2,'human and robot are editable');
  assert.equal(await form.locator('[name=robot]').inputValue(),'0');
  const dots=form.getByRole('group',{name:'Dots',exact:true});
  assert.equal(await dots.getByRole('button').count(),3);
  const light=form.getByRole('slider',{name:'Light',exact:true});
  assert.equal(await dots.getByRole('button',{name:'Raised'}).getAttribute('aria-pressed'),'true');
  await dots.getByRole('button',{name:'Classic'}).click();
  assert.ok(await light.isDisabled());
  await dots.getByRole('button',{name:'Recessed'}).click();
  await light.fill('12');
  assert.equal(await dots.locator('button svg').count(),3);
  const result = form.getByRole('group',{name:'Result'});
  assert.deepEqual(await result.locator('svg').evaluateAll(faces=>
    faces.map(face=>face.querySelectorAll('ellipse').length)),[2,6,2,2,1,5]);
  for (const color of ['Navy','Burgundy']) {
    await form.getByRole('button',{name:color,exact:true}).click();
    assert.equal(await result.locator('stop').first().getAttribute('stop-color'),'#fff');
  }
  const choices = form.locator('[data-finish]');
  assert.ok(await choices.evaluateAll(buttons=>buttons.every(button=>
    !button.textContent.trim() && button.title === button.getAttribute('aria-label'))));
  for (const name of ['Burgundy','Dark green','Yellow','Pink','Black','Fire','Gold','Purple','Dark grey','Brown','Silver']) {
    const swatch = form.getByRole('button',{name,exact:true});
    await swatch.click();
    assert.equal(await swatch.getAttribute('aria-pressed'),'true');
  }
  assert.ok(await form.getByRole('button',{name:'Panda',exact:true}).locator('svg path').count() > 2);
  await form.getByRole('button',{name:'Sky',exact:true}).click();
  await form.getByRole('button',{name:'Panda',exact:true}).click();
  const pips = await result.locator('svg').evaluateAll(dice=>dice.map(die=>die.querySelectorAll('circle').length));
  assert.deepEqual(pips,[1,2,3,4,5,6]);
  assert.equal(await result.locator('g[opacity] path').count()>5,true);
  await form.getByRole('button',{name:'Save player'}).click();
  await form.waitFor({state:'hidden'});
  await page.reload();
  await page.locator('.solo-score-table thead th').nth(1).click();
  assert.equal(await form.getByRole('button',{name:'Panda',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await form.getByRole('button',{name:'Sky',exact:true}).getAttribute('aria-pressed'),'true');
  const before = await page.evaluate(async()=>(await (await import('./offline-game.js')).loadOfflineGame()));
  assert.equal(before.players[0].diceSet,'offline:sky:panda');
  assert.equal(before.players[0].dotStyle,'recessed');
  assert.equal(before.players[0].light,12);
  assert.equal(before.players[1].light,-7);
  assert.equal(await light.inputValue(),'12');
  assert.equal(before.players[1].diceSet,'offline:white:none');
  // A stale editor must reload the durable profile after another tab commits.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.evaluate(async()=>{
    const api=await import('./offline-game.js');
    await api.applyOfflineAction(await api.loadOfflineGame(),{type:'player-profile',id:'0',name:'Winner',color:'mint',print:'daisy'});
  });
  await other.close();
  await form.getByRole('button',{name:'Save player'}).click();
  await form.getByText(/changed in another tab/).waitFor();
  assert.equal(await form.getByLabel('Name',{exact:true}).inputValue(),'Winner');
  assert.equal(await form.getByRole('button',{name:'Daisy',exact:true}).getAttribute('aria-pressed'),'true');
  await light.fill('0');
  await page.locator('#close-settings').click();
  await page.locator('[data-dice-action=roll]').click();
  await page.locator('.dice-tap').first().click();
  await page.locator('.dice-tap[aria-pressed=true]').first().waitFor();
  const savedGame=()=>page.evaluate(async()=>(await import('./offline-game.js')).loadOfflineGame());
  const held=await savedGame();
  assert.equal(held.players[0].light,12,'closing discards the unsaved light adjustment');
  await page.locator('.solo-score-table thead th').nth(2).click();
  await light.fill('-12');
  await form.getByRole('button',{name:'Save player'}).click();
  await form.waitFor({state:'hidden'});
  await page.reload();
  const edited=await savedGame();
  assert.deepEqual(edited.turn,held.turn);
  assert.deepEqual(edited.players[0],held.players[0]);
  assert.equal(edited.players[1].light,-12);
  await page.locator('.dice-table[data-dot-style="recessed"]').waitFor();
  await page.locator('.grand-total th').last().tap();
  await page.getByRole('button',{name:'Show dice'}).tap();
  await page.locator('.dice-focus-stage[data-dot-style="recessed"]').waitFor();
  await context.close();
  console.log('Offline profile controls, six numbered faces, saved finishes and stale writes passed.');
} finally { await browser.close(); }
