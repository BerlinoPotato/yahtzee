import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {after,before,test} from 'node:test';
import {chromium} from 'playwright';

let browser;
before(async()=>{ browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined}); });
after(async()=>{ await browser?.close(); });
async function fixture(t) {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  t.after(()=>page.close());
  await page.route('https://dice.test/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if (!path) return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="dice-table.css"><link rel="stylesheet" href="dice-focus.css"><main id="app"><div data-player-rail><div id="table"></div></div></main>'});
    if (path==='dice-scene.js') return route.abort();
    const body=await readFile(new URL('../'+path,import.meta.url));
    await route.fulfill({contentType:path.endsWith('.css')?'text/css':path.endsWith('.mp3')?'audio/mpeg':path.endsWith('.wav')?'audio/wav':'text/javascript',body});
  });
  await page.goto('https://dice.test/');
  await page.evaluate(async()=>{
    window.rolls=window.settings=0;
    window.starts=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      starts.push({offset:args[1] || 0,duration:this.buffer.duration});
      return start.apply(this,args);
    };
    const {mountDiceTable}=await import('./dice-table.js');
    window.state={active:true,activeName:'Mia',turnId:'A',rollsRemaining:3,canRoll:false,dice:[],held:[]};
    window.widget=mountDiceTable(document.querySelector('#table'),{onSettings:()=>settings++,
      onThrow:()=>{
        rolls++;
        Object.assign(state,{version:rolls,rollId:'A/'+rolls,rollAt:Date.now(),settlesAt:Date.now()+80,
          rollsRemaining:3-rolls,canRoll:rolls<3,dice:[1,2,3,4,5]});
        widget.render({...state});
        setTimeout(()=>widget.render({...state}),90);
      }
    });
    widget.render({...state});
  });
  return page;
}
test('locked Roll opens Settings on hold and a short tap respects eligibility',async t=>{
  const page=await fixture(t);
  const roll=page.locator('.dice-throw-right');
  assert.match(await roll.innerText(),/Mia/);
  await roll.click();
  await roll.hover(); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>[rolls,settings]),[0,1]);
  await page.evaluate(()=>widget.render(Object.assign(state,{canRoll:true})));
  await roll.click();
  assert.deepEqual(await page.evaluate(()=>[rolls,settings]),[1,1]);
});
test('Show dice drag survives a remount and clamps after resizing without opening',async t=>{
  const page=await fixture(t);
  const opener=page.getByRole('button',{name:'Show dice'});
  const box=await opener.boundingBox();
  await page.mouse.move(box.x+10,box.y+10); await page.mouse.down();
  await page.mouse.move(30,180,{steps:5}); await page.mouse.up();
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.ok((await opener.boundingBox()).x<40);
  await page.evaluate(async()=>{
    widget.destroy();
    const {mountDiceTable}=await import('./dice-table.js');
    window.widget=mountDiceTable(document.querySelector('#table'),{onSettings:()=>{}});
    widget.render(state);
  });
  assert.ok((await opener.boundingBox()).x<40);
  await page.setViewportSize({width:320,height:185});
  await page.waitForFunction(()=>document.querySelector('.dice-focus-open').getBoundingClientRect().bottom<=185);
  await opener.click();
  assert.equal(await page.locator('dialog[open]').count(),1);
});
test('two accepted focus rolls start the recorded rattle at its beginning with reduced-motion timing',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>widget.render(Object.assign(state,{canRoll:true})));
  await page.getByRole('button',{name:'Show dice'}).click();
  const roll=page.locator('.dice-focus-grip');
  await roll.click(); await page.waitForTimeout(240); await roll.click(); await page.waitForTimeout(240);
  assert.equal(await page.evaluate(()=>rolls),2);
  assert.equal(await page.evaluate(()=>starts.filter(s=>s.duration>.3 && s.offset===0).length),2);
});


test('accepted score announcement plays the bundled voice at the selected volume and honors mute',async t=>{
  const page=await fixture(t);
  await page.getByRole('button',{name:'Show dice'}).click();
  await page.locator('.dice-focus-dismiss').click();
  const played = await page.evaluate(async()=>{
    const controls=widget.settingsControls;
    const volume=controls.querySelector('[name=dice-volume]');
    const sound=controls.querySelector('.dice-sound');
    volume.value='40';
    volume.dispatchEvent(new Event('input'));
    const recordedVolume = JSON.parse(localStorage.getItem('yahtzee.live.audio')).volume;
    await widget.announceYahtzee();
    const first=starts.length;
    sound.click();
    await widget.announceYahtzee();
    return [recordedVolume,first,starts.length,performance.getEntriesByType('resource').some(r=>r.name.endsWith('yahtzee-shout.wav'))];
  });
  assert.deepEqual(played,[0.4,1,1,true]);
});
