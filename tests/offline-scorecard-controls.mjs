import {startAsHuman} from './offline-draw.mjs';
﻿import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  for (const [width,height] of [[430,932],[440,956],[744,1133]]) {
    const context = await browser.newContext({viewport:{width,height},hasTouch:true,reducedMotion:'reduce'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    // Deterministic dice only in this isolated browser context.
    await context.addInitScript(()=>{
      const random = Crypto.prototype.getRandomValues;
      Crypto.prototype.getRandomValues = function(bytes) {
        if (bytes instanceof Uint8Array && bytes.length===1) { bytes[0]=3; return bytes; }
        return random.call(this,bytes);
      };
      window.spokenScores = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (this.buffer && Math.abs(this.buffer.duration - window.shoutDuration) < .001) window.spokenScores++;
        return start.apply(this,args);
      };
    });
    await page.goto(site);
    await page.getByText('Ready for offline play',{exact:true}).waitFor();
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.evaluate(async()=>{
      const audio = new AudioContext();
      const bytes = await (await fetch('./yahtzee-shout.wav')).arrayBuffer();
      window.shoutDuration = (await audio.decodeAudioData(bytes)).duration;
      await audio.close();
    });
    assert.equal(await page.getByLabel('Rounds',{exact:true}).inputValue(),'100');
    await page.getByLabel('Your name').fill('Bee');
    await page.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'3'}).check();
    await page.getByRole('button',{name:'Start match'}).click();
    await startAsHuman(page);
    const roll = page.locator('.dice-throw-right');
    await roll.filter({hasText:'Bee'}).waitFor();
    const table = page.locator('.solo-score-table');
    assert.equal(await table.locator('thead th').count(),5);
    const activeHeading = table.locator('thead [aria-current="true"]');
    assert.equal(await activeHeading.innerText(),'Bee');
    assert.equal(await table.locator('col.rolling-column').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
    assert.equal(await table.locator('col').nth(2).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(240, 239, 236)');
    const categoryButton = table.locator('.category-help').first();
    assert.equal(await categoryButton.locator('.category').evaluate(el=>getComputedStyle(el).color),'rgb(48, 48, 48)');
    const face = await categoryButton.locator('.die').first().evaluate(el=>{
      const style=getComputedStyle(el);
      return [style.width,style.height,style.backgroundColor,style.boxShadow];
    });
    assert.equal(face[0],face[1]);
    assert.equal(face[2],'rgb(255, 255, 255)');
    assert.ok((face[3].match(/rgba?\(/g) || []).length>=3,face[3]);
    assert.equal(await categoryButton.locator('.pip').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(0, 0, 0)');
    assert.ok(await table.locator('.category-help').evaluateAll(buttons=>buttons.every(button=>
      [...button.querySelectorAll('.die')].every(die=>die.getBoundingClientRect().right<=button.getBoundingClientRect().right+1))));
    const wrapped = await table.locator('.category,.sum th,thead th:first-child').evaluateAll(labels=>labels.filter(el=>{
      const range=document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map(rect=>Math.round(rect.top))).size>1;
    }).map(el=>el.textContent));
    assert.deepEqual(wrapped,[]);
    const bounds = await table.boundingBox();
    assert.ok(bounds.y + bounds.height <= height + 1, JSON.stringify({width,height,bounds}));
    assert.ok(bounds.x + bounds.width <= width + 1);
    async function settings() {
      const position = await roll.boundingBox();
      await page.mouse.move(position.x+position.width/2,position.y+position.height/2);
      await page.mouse.down();
      await page.locator('#offline-settings[open]').waitFor();
      await page.mouse.up();
    }
    await settings();
    const s = page.locator('#offline-settings');
    assert.match(await s.locator('#offline-progress').innerText(),/Round 1 of 100/);
    await s.getByRole('button',{name:'Bottom',exact:true}).click();
    await s.getByLabel('Player',{exact:true}).selectOption('1');
    await s.getByLabel('Name',{exact:true}).fill('River <B>');
    await s.getByRole('button',{name:'Mint',exact:true}).click();
    await s.getByRole('button',{name:'Save player'}).click();
    await s.getByText('Saved',{exact:true}).waitFor();
    assert.equal(await s.locator('[name="score-recap"]').isVisible(),false);
    if (width===430) {
      await s.getByLabel('Name',{exact:true}).fill('Uncommitted draft');
      const other = await context.newPage();
      await other.goto(site);
      await other.evaluate(async()=>{
        const {loadOfflineGame,applyOfflineAction} = await import('./offline-game.js');
        await applyOfflineAction(await loadOfflineGame(),{type:'robot-profile',id:'1',name:'River <B>',diceSet:'navy'});
      });
      await other.close();
      await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      await page.waitForFunction(()=>document.querySelector('thead th:nth-child(3) .dice-set-icon')?.getAttribute('aria-label')==='Navy dice');
      await s.getByRole('button',{name:'Save player'}).click();
      await s.getByText(/changed in another tab/).waitFor();
      assert.equal(await s.getByLabel('Name',{exact:true}).inputValue(),'River <B>');
    }
    await s.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(await page.locator('body').getAttribute('data-dock'),'bottom');
    await page.reload();
    await roll.waitFor();
    assert.match(await table.locator('thead').innerText(),/River <B>/);
    assert.equal(await table.locator('thead th').nth(2).locator('b').count(),0);
    const profile = await page.evaluate(async()=>(await (await import('./offline-game.js')).loadOfflineGame()).players[1]);
    assert.equal(profile.diceSet,width===430?'navy':'offline:mint:none');
    await page.evaluate(async()=>{
      const ac=new AudioContext();window.shoutDuration=(await ac.decodeAudioData(await (await fetch('./yahtzee-shout.wav')).arrayBuffer())).duration;await ac.close();
    });
    const category = page.locator('.category-help').first();
    await category.focus();
    assert.equal(await page.locator('[role=tooltip]:visible').count(),1);
    const tip=await page.locator('[role=tooltip]:visible').boundingBox();
    const target=await category.boundingBox();
    assert.ok(Math.abs(tip.y-target.y-target.height)<5,JSON.stringify({tip,target}));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[role=tooltip]:visible').count(),0);
    await roll.tap();
    const y = table.locator('[data-online="select"][data-id="11"]');
    await y.waitFor();
    assert.equal(await y.innerText(),'50');
    assert.equal(await table.locator('[data-choice="1"] button').innerText(),'0');
    await page.waitForFunction(()=>window.spokenScores===1);
    if(width===430) await page.locator('[data-dice-index="0"]').tap();
    await y.tap();
    await page.getByRole('heading',{name:'Yahtzee!'}).waitFor();
    if(width===430) {
      const heldDie=page.locator('[data-dice-index="0"]');

      await page.setViewportSize({width:932,height:430});
      await page.locator('.split-card table').nth(1).waitFor();
      assert.equal(await table.count(),2);
      assert.equal(await heldDie.getAttribute('data-dice-held'),'true');
      assert.equal(await page.locator('.confirm-layer [data-online="confirm"]').getAttribute('data-id'),'11');
      await page.setViewportSize({width,height});
      await page.waitForFunction(()=>document.querySelectorAll('#offline-card table').length===1);
      assert.equal(await heldDie.getAttribute('data-dice-held'),'true');
      assert.equal(await page.locator('.confirm-layer [data-online="confirm"]').getAttribute('data-id'),'11');
    }
    assert.equal(await page.evaluate(()=>window.spokenScores),1);
    await page.locator('.confirm-layer [data-online="confirm"]').tap();
    await page.waitForFunction(()=>window.spokenScores===1);
    await table.locator('[data-score-key="0/1/11"]').waitFor();
    assert.match(await table.locator('[data-score-key="0/1/11"]').innerText(),/50/);
    const latest = table.locator('[data-score-key="0/1/11"] .locked-mark');
    assert.equal(await latest.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(52, 121, 82)');
    await page.waitForFunction(()=>window.spokenScores===4);
    await roll.filter({hasText:'Bee'}).tap();
    const bonus = table.locator('[data-online="select"][data-id="3"]');
    await bonus.tap();
    await page.locator('.confirm-layer [data-online="confirm"]').tap();
    await page.waitForFunction(()=>window.spokenScores>=5);
    await page.waitForFunction(()=>document.querySelector('#offline-progress').textContent.includes('Turn 3 of 13'));
    await page.waitForFunction(()=>window.spokenScores===8);
    assert.equal(await latest.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(172, 243, 174)');
    if (width===430) {
      // Advance this disposable match through its public local commands up to
      // the final robot score, then let the live UI perform that confirmation.
      await page.evaluate(async()=>{
        const api=await import('./offline-game.js');
        let game=await api.loadOfflineGame();
        while (!(game.ordinal===13 && game.turn.slot==='3' && game.turn.rolls===1)) {
          const action=game.turn.slot!=='0' ? {type:'robot'} : game.turn.rolls===0 ? {type:'roll'} :
            {type:'score',category:api.offlineScoreOptions(game)[0].category};
          game=await api.applyOfflineAction(game,action);
        }
        dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      });
      await page.locator('.result-layer').waitFor();
      assert.equal(await page.evaluate(()=>window.spokenScores),8,'loading the last settled robot hand does not announce it');
      assert.equal(await table.locator('col.rolling-column').count(),0);
    }
    await page.reload();
    assert.equal(await page.evaluate(()=>window.spokenScores),0);
    if (width===430) {
      await page.locator('.result-layer').waitFor();await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Settings',exact:true}).click();
      assert.equal(await s.getByRole('button',{name:'Bottom',exact:true}).getAttribute('aria-pressed'),'true');
      await s.getByRole('button',{name:'Top',exact:true}).click();
      assert.equal(await page.locator('body').getAttribute('data-dock'),'top');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS '+width+'x'+height+' offline layout, Settings hold, saved robot, guided choices and one cue per settled five-of-a-kind roll');
    await context.close();
  }
  const six = await browser.newPage({viewport:{width:360,height:780},hasTouch:true,reducedMotion:'reduce'});
  await six.goto(site);
  await six.getByText('Ready for offline play',{exact:true}).waitFor();
  const longName='River <North> and the rather long family name';
  await six.getByLabel('Your name').fill(longName);
  await six.getByRole('group',{name:'Robot opponents'}).getByRole('radio',{name:'5'}).check();
  await six.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(six);
  await six.locator('.dice-throw-right').click();
  await six.locator('[data-online="select"]').first().click();
  for (const [width,height] of [[360,780],[780,360],[932,430]]) {
    await six.setViewportSize({width,height});
    await six.waitForFunction(n=>document.querySelectorAll('#offline-card table').length===n,width>height?2:1);
    const card=six.locator('#offline-card');
    assert.equal(await card.locator('thead:visible').first().locator('th').count(),7);
    const human=card.locator('thead th').nth(1);
    assert.equal(await human.getAttribute('title'),longName);
    assert.ok(await human.evaluate(node=>node.scrollWidth>node.clientWidth));
    assert.equal(await card.locator('[data-category-help]').count(),13);
    const bounds=await card.boundingBox();
    assert.ok(bounds.x+bounds.width<=width+1 && bounds.y+bounds.height<=height+1,JSON.stringify({width,height,bounds}));
    assert.equal(await six.locator('.confirm-layer [data-online="confirm"]').count(),1);
  }
  await six.close();
  console.log('PASS 360x780, 780x360 and 932x430 six-player live local scorecard, selected score survives rotation');
} finally { await browser.close(); }
