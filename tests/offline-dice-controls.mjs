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
    window.menus=window.holds=window.rolls=window.settings=0;
    window.starts=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      starts.push({offset:args[1] || 0,duration:this.buffer.duration});
      return start.apply(this,args);
    };
    const {mountDiceTable}=await import('./dice-table.js');
    window.state={active:true,activeName:'Mia',turnId:'A',rollsRemaining:3,canRoll:false,dice:[],held:[]};
    window.widget=mountDiceTable(document.querySelector('#table'),{onSettings:()=>settings++,onOpenerMenu:()=>menus++,onSelect:()=>holds++,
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
test('Solo Roll shows count above player and keeps its full accessible name at zero',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>{
    document.body.dataset.dock='top';
    document.querySelector('[data-player-rail]').id='offline-rail';
  });
  const roll=page.locator('.dice-throw-right');
  assert.deepEqual((await roll.innerText()).split(/\s+/),['3','Mia']);
  assert.deepEqual(await roll.evaluate(el=>Array.from(el.children,c=>getComputedStyle(c).fontSize)),['39px','15px']);
  assert.equal(await roll.getAttribute('aria-label'),'Roll dice, Mia, 3 rolls left');
  await page.evaluate(()=>widget.render({...state,activeName:'Mia and Jasper',rollsRemaining:0}));
  assert.equal(await roll.getAttribute('aria-label'),'Roll dice, Mia and Jasper, 0 rolls left');
  assert.equal(await roll.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(217, 230, 239)');
});
test('Offline floating and expanded Roll match both responsive docks',async t=>{
  const page=await fixture(t);
  await page.addStyleTag({url:'/offline-ui.css'});
  await page.evaluate(()=>{
    document.querySelector('[data-player-rail]').id='offline-rail';
    widget.render(Object.assign(state,{activeName:'Bee',rollsRemaining:2}));
  });
  const roll=page.locator('.dice-throw-right'), grip=page.locator('.dice-focus-grip');
  const size=el=>el.evaluate(b=>[b.offsetWidth,b.offsetHeight]);
  for(const [dock,layout,width,height] of [['top','totals',430,874],['bottom','tray',390,844],['bottom','totals',844,390]]){
    await page.setViewportSize({width,height});
    await page.evaluate(({dock,layout})=>{
      Object.assign(document.body.dataset,{dock,layout});
      document.querySelector('.dice-play-area').dataset.slot='right';
      document.querySelector('.dice-throw-right').toggleAttribute('data-snapped',true);
    },{dock,layout});
    const docked=await size(roll);
    await roll.evaluate(b=>{b.removeAttribute('data-snapped');b.parentElement.dataset.slot=''});
    assert.deepEqual(await size(roll),docked);
    await page.locator('.dice-focus-open').evaluate(b=>b.click());
    assert.deepEqual(await size(grip),docked);
    assert.deepEqual((await grip.innerText()).split(/\s+/),['2','Bee']);
    assert.equal(await grip.getAttribute('aria-label'),'Roll dice, Bee, 2 rolls left');
    await page.locator('.dice-focus-dismiss').click();
  }
  await page.locator('.dice-focus-open').evaluate(b=>b.click());
  await page.evaluate(()=>widget.render({...state,rollsRemaining:0,activeName:'Very long player name'}));
  assert.equal(await grip.getAttribute('aria-label'),'Roll dice, Very long player name, 0 rolls left');
  assert.equal(await grip.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(217, 230, 239)');
  await grip.click();
  assert.equal(await page.evaluate(()=>rolls),0);
});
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

test('offline opener is square and opens its menu with hold or keyboard',async t=>{
  const page=await fixture(t);
  const opener=page.getByRole('button',{name:'Show dice'});
  const {width,height}=await opener.boundingBox();
  assert.deepEqual([width,height],[66,66]);
  const color = button => button.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).backgroundImage]);
  const blue = ['rgb(169, 214, 255)','none'];
  assert.deepEqual(await color(opener),blue);
  assert.deepEqual(await color(page.locator('.dice-throw-right')),blue);
  await opener.focus(); await page.keyboard.press('Shift+F10');
  await opener.hover(); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>[menus,document.querySelectorAll('dialog[open]').length]),[2,0]);
  await opener.click();
  assert.equal(await page.locator('dialog[open]').count(),1);
  assert.deepEqual(await color(page.locator('.dice-focus-grip')),blue);
  assert.deepEqual(await color(page.locator('.dice-focus-dismiss')),blue);
});
test('dragging a die moves the group and Roll, dragging Roll moves it alone',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>widget.render(Object.assign(state,{dice:[1,2,3,4,5],canHold:true,rollsRemaining:2,focusSize:60})));
  await page.getByRole('button',{name:'Show dice'}).click();
  const die=page.locator('.dice-focus-die').first(), other=page.locator('.dice-focus-die').nth(2), grip=page.locator('.dice-focus-grip');
  const before=await other.boundingBox(),rollBox=await grip.boundingBox(),box=await die.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2); await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+25,box.y+box.height/2+45,{steps:5}); await page.mouse.up();
  const after=await other.boundingBox();
  assert.ok(after.y-before.y>30);
  const movedGrip=await grip.boundingBox();
  assert.equal(movedGrip.y-rollBox.y,Math.round(after.y-before.y));
  assert.deepEqual(await page.evaluate(()=>[holds,rolls]),[0,0]);
  const gripX=movedGrip.x+movedGrip.width/2, gripY=movedGrip.y+movedGrip.height/2;
  await page.mouse.move(gripX,gripY); await page.mouse.down();
  await page.mouse.move(gripX-60,gripY+24,{steps:4}); await page.mouse.up();
  assert.ok((await grip.boundingBox()).x<rollBox.x-40);
  assert.deepEqual(await other.boundingBox(),after);
  const individual=await grip.boundingBox();
  await die.press('ArrowUp');
  assert.equal((await grip.boundingBox()).y,individual.y-12);
  const group=await other.boundingBox();
  await grip.press('ArrowLeft');
  assert.deepEqual(await other.boundingBox(),group);
  await die.click();
  assert.equal(await page.evaluate(()=>holds),1);
  assert.doesNotMatch(await page.locator('.dice-focus-caption').innerText(),/swipe/i);
});
test('automatic robot focus follows the roll, manual focus survives settlement',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>widget.render(Object.assign(state,{active:false,focusAvailable:true,autoFocus:true,focusSize:60,rollId:'robot/1',rollAt:Date.now(),settlesAt:Date.now()+700,dice:[1,2,3,4,5],rollsRemaining:2})));
  await page.locator('dialog.dice-focus[open]').waitFor({timeout:1500});
  await page.locator('.dice-focus-grip').click();
  assert.equal(await page.evaluate(()=>rolls),0);
  await page.locator('dialog.dice-focus[open]').waitFor({state:'hidden',timeout:2000});
  await page.getByRole('button',{name:'Show dice'}).click();
  await page.evaluate(()=>widget.render(Object.assign(state,{rollId:'robot/2',settlesAt:Date.now()+100})));
  await page.waitForTimeout(160);
  assert.equal(await page.locator('dialog.dice-focus[open]').count(),1);
});

test('touch cancellation restores both the opener and dice group without activating them',async t=>{
  const page=await fixture(t);
  const touch=await page.context().newCDPSession(page);
  async function cancelDrag(element) {
    const rect=await element.boundingBox();
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-27,y:y-42}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    return rect;
  }
  const opener=page.getByRole('button',{name:'Show dice'});
  assert.deepEqual(await cancelDrag(opener),await opener.boundingBox());
  assert.equal(await page.locator('.dice-focus[open]').count(),0);
  await page.evaluate(()=>widget.render(Object.assign(state,{canHold:true,rollsRemaining:2,dice:[1,2,3,4,5]})));
  await opener.tap();
  const die=page.locator('.dice-focus-die').nth(2);
  const grip=page.locator('.dice-focus-grip'),originalGrip=await grip.boundingBox();
  assert.deepEqual(await cancelDrag(die),await die.boundingBox());
  assert.deepEqual(await grip.boundingBox(),originalGrip);
  assert.deepEqual(await page.evaluate(()=>[rolls,holds,menus]),[0,0,0]);
  await page.evaluate(()=>widget.render(Object.assign(state,{focusSize:100})));
  const full=await die.boundingBox();
  await page.evaluate(()=>widget.render(Object.assign(state,{focusSize:10})));
  assert.ok(Math.abs((await die.boundingBox()).width/full.width-.10)<.01);
});

test('expanded dice keep the scorecard clear of instructions throughout a turn',async t=>{
  const page=await fixture(t);
  await page.getByRole('button',{name:'Show dice'}).click();
  const caption=page.locator('.dice-focus-caption');
  assert.equal(await caption.isVisible(),false);
  await page.evaluate(()=>widget.render(Object.assign(state,{rollId:'A/1',rollAt:Date.now(),settlesAt:Date.now()+2000,dice:[1,2,3,4,5],rollsRemaining:2})));
  assert.equal(await caption.isVisible(),false);
  await page.evaluate(()=>widget.render(Object.assign(state,{settlesAt:0})));
  assert.equal(await caption.isVisible(),false);
});

test('manual dice stay open while scoring across human and robot turns',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>{
    const score=document.createElement('button');
    score.textContent='Confirm score';
    score.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%)';
    document.querySelector('#app').append(score);
    score.onclick=()=>widget.render(Object.assign(state,{turnId:'B',active:false,activeName:'Robot',focusAvailable:true}));
    widget.openFocus();
  });
  const tray=page.locator('.dice-focus');
  assert.equal(await tray.evaluate(el=>el.matches(':modal')),false);
  await page.getByRole('button',{name:'Confirm score'}).click({timeout:2000});
  assert.equal(await tray.isVisible(),true);
  assert.match(await page.locator('.dice-focus-grip').innerText(),/Robot/);
  await page.evaluate(()=>widget.render(Object.assign(state,{turnId:'C',active:true,activeName:'Mia'})));
  assert.match(await page.locator('.dice-focus-grip').innerText(),/Mia/);
  await page.locator('.dice-focus-dismiss').click();
  assert.equal(await tray.isVisible(),false);
});
