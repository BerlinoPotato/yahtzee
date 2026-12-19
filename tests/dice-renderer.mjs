import {diceSets} from '../js/dice-sets.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  channel: process.env.BROWSER_CHANNEL || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const site = createServer(async (request, response) => {
  const file = new URL(request.url, 'http://localhost').pathname.slice(1);
  if (!file) {
    return response.setHeader('Content-Type', 'text/html').end(
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<link rel="stylesheet" href="./style.css"><link rel="stylesheet" href="./dice-table.css">' +
      '<main id="app"><div id="desk"></div></main>');
  }
  if (!/^(style\.css|profile\.js|js\/html\.js|client-state\.js|js\/dice-(scoring|sets)\.mjs|round-audio\.js|dice-[a-z]+\.js|dice-table\.css)$/.test(file)) return response.writeHead(404).end();
  try {
    const contents = await readFile(new URL('../' + file, import.meta.url));
    response.setHeader('Content-Type', file.endsWith('js') ? 'text/javascript' : 'text/css').end(contents);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));

async function open(width, motion, noWebGL = false, rail = false) {
  const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, reducedMotion: motion });
  const page = await context.newPage();
  if (noWebGL) {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, options);
      };
    });
  }
  await page.goto('http://127.0.0.1:' + site.address().port + '/');
  await page.evaluate(async rail => {
    if (rail) document.querySelector('#desk').setAttribute('data-player-rail', '');
    const { mountDiceTable } = await import('./dice-table.js');
    window.actions = [];
    window.readyFaces = [];
    window.widget = mountDiceTable(document.querySelector('#desk'), {
      onThrow: () => window.actions.push('roll'),
      onSelect: index => window.actions.push(index),
      onRollingChange: rolling => {
        window.actions.push(rolling);
        if (!rolling) window.readyFaces.push(Array.from(document.querySelectorAll('[data-dice-index]'),
          target => Number(target.dataset.diceRenderedFace)));
      },
    });
  }, rail);
  return page;
}

const base = { dice: [1, 3, 5, 2, 4], held: [false, true, false, false, false], turnId: 'turn',
  version: 2, rollId: 'first', rollMs: 900, canRoll: true, canHold: true, rollsRemaining: 2 };
const display = (page, state) => page.evaluate(data => window.widget.render(data), state);
const dice = page => page.locator('[data-dice-index]');
const unrolled = { ...base, version: 0, rollId: '', dice: [], held: [] };
const first = { ...base, version: 1, held: [false, false, false, false, false] };
const startLandingTrace = page => page.evaluate(() => {
  window.landings = [];
  window.trace = new MutationObserver(() => {
    for (const target of document.querySelectorAll('[data-dice-rendered-phase="landing"]')) {
      window.landings.push([Number(target.dataset.diceIndex), Number(target.dataset.diceRenderedFace)]);
    }
  });
  window.trace.observe(document.querySelector('.dice-tray'), {
    subtree: true, attributes: true, attributeFilter: ['style', 'data-dice-rendered-phase'],
  });
});
const stopLandingTrace = page => page.evaluate(() => { window.trace.disconnect(); return window.landings; });

async function openSettings(page) {
  const panel = page.locator('.dice-settings');
  assert.equal(await panel.count(), 1);
  assert.ok(!await panel.evaluate(details => details.open));
  assert.ok(!await page.getByRole('slider', { name: 'Volume' }).isVisible());
  await panel.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.ok(await panel.evaluate(details => details.open));
}

try {
  // Sample the compact camera's projected die width at deterministic times.
  // A post-landing yaw changes this width even when the numbered face stays up.
  const landingPage = await browser.newPage();
  await landingPage.goto('http://127.0.0.1:' + site.address().port + '/');
  const landing = await landingPage.evaluate(async () => {
    const {createDiceScene} = await import('./dice-scene.js');
    const host = document.querySelector('#desk');
    host.dataset.playerRail = '';
    host.style.cssText = 'width:440px;height:120px';
    let frame;
    const scene = createDiceScene(host,{scale:.8,onFrame:next=>{frame=next;}});
    const sample = () => [frame[0].face,frame[0].hitSize];
    const cast = (seed,elapsed) => {
      scene.show([3],[],{seed,roll:[0],timing:{duration:1000,elapsed,endsAt:Date.now()+1000-elapsed}});
      return sample();
    };
    scene.setDiceSet('offline:white:none');
    const late = cast('compact-1',855);
    const rest = cast('compact-1',1000);
    scene.show([3],[true]);
    const held = sample();
    const other = cast('compact-2',1000);
    scene.setDiceSet('ivory');
    const hosted = [cast('compact-1',1000),cast('compact-2',1000)];
    const castWarmth = id => {
      scene.setDiceSet(id);
      scene.show([3],[]);
      const image = document.createElement('canvas');
      const source = host.querySelector('canvas');
      image.width = source.width;
      image.height = source.height;
      const ctx = image.getContext('2d');
      ctx.drawImage(source,0,0);
      const {data} = ctx.getImageData(0,0,image.width,image.height);
      let warmth = 0, samples = 0;
      for (let i=0; i<data.length; i+=4) {
        if (data[i+3] !== 255 || data[i] < 80) continue;
        warmth += data[i] - data[i+2];
        samples++;
      }
      return warmth / samples;
    };
    const offlineWarmth = castWarmth('offline:ivory:none');
    const hostedWarmth = castWarmth('ivory');
    const render = (id,dotStyle,light) => {
      scene.setDiceSet(id,{dotStyle,light});
      scene.show([3,1,2,4,6],[]);
      return host.querySelector('canvas').toDataURL();
    };
    const finish = 'offline:black:panda';
    const samples = [render(finish,'classic',-7),render(finish,'raised',-7),
      render(finish,'recessed',-7),render(finish,'recessed',12)];
    if (new Set(samples).size!==4) throw Error('Finishes and lighting must produce distinct images');
    if (render('ivory','raised',12)!==render('ivory','classic',-7)) throw Error('Hosted finish changed');
    scene.setDiceSet('offline:white:none');
    scene.setScale(1.68*1.15);
    const canvas=host.querySelector('canvas');
    const copy=document.createElement('canvas');
    copy.width=canvas.width;
    copy.height=canvas.height;
    const ctx=copy.getContext('2d',{willReadFrequently:true});
    const faces=[2,3,4,5,6];
    for (const duration of [1000,2000,3000]) {
      for (let step=0;step<=12;step++) {
        const elapsed=duration*step/12;
        scene.show(faces,[false,true],{seed:'edge-'+duration,roll:[0,2,3,4],
          timing:{duration,elapsed,endsAt:Date.now()+duration-elapsed}});
        if (frame[1].phase!=='held' || frame[1].face!==3) throw Error('Held die changed');
        if (step===6 && frame[4].phase!=='rolling') throw Error('Roll ended early');
        if (step===12 && frame.some((p,i)=>p.face!==faces[i])) throw Error('Unexpected result');
        ctx.clearRect(0,0,copy.width,copy.height);
        ctx.drawImage(canvas,0,0);
        const {width:w,height:h}=copy;
        for (const strip of [[0,0,w,1],[0,h-1,w,1],[0,0,1,h],[w-1,0,1,h]]) {
          const pixels=ctx.getImageData(...strip).data;
          for(let i=3;i<pixels.length;i+=4) if(pixels[i]>200)
            throw Error('Clipped XL die at '+duration+'ms, sample '+step+', edge '+strip);
        }
      }
    }
    scene.destroy();
    return {late,rest,held,other,hosted,offlineWarmth,hostedWarmth};
  });
  assert.ok(Math.abs(landing.late[1]-landing.rest[1])<.001,'compact offline dice retain their physical landing angle');
  assert.equal(landing.held[0],3);
  assert.ok(Math.abs(landing.held[1]-landing.rest[1])<.001,'holding preserves the landing pose');
  assert.equal(landing.rest[0],3);
  assert.ok(Math.abs(landing.other[1]-landing.rest[1])<.001,'different offline rolls settle at equal size');
  assert.ok(Math.abs(landing.hosted[0][1]-landing.hosted[1][1])<.001,'hosted layout retains its standard orientation');
  assert.ok(landing.offlineWarmth+3<landing.hostedWarmth,'offline ivory receives less warm tint than hosted ivory');
  await landingPage.close();
  for (const flat of [true,false]) {
    const page = await open(390,'reduce',flat,true);
    const faces = new Set();
    for (const [i,diceSet] of Object.keys(diceSets).entries()) {
      await display(page,{...base,version:10+i,diceSet,silent:true});
      await page.locator('[data-dice-scene="'+(flat?'flat':'webgl')+'"]').waitFor();
      await page.locator('[data-dice-set="'+diceSet+'"]').waitFor();
      const die = dice(page).first();
      assert.equal(await die.getAttribute('data-dice-face'),'1');
      if (flat && diceSets[diceSet].portrait) {
        const side = await die.locator('.dice-fallback-face').evaluate(face => {
          const style = getComputedStyle(face,'::after');
          return style.content !== 'none' && style.backgroundImage.includes('data:image/svg+xml') && parseFloat(style.height) > 10;
        });
        assert.ok(side, diceSet + ' has a visible illustrated side');
      }
      faces.add((await die.screenshot()).toString('base64'));
    }
    assert.equal(faces.size,Object.keys(diceSets).length,'All sets produce distinct rendered dice.');
    const screenshotSet = async (diceSet, values) => {
      await display(page,{...base,dice:values,rollId:values.join('/'),version:100,diceSet,silent:true});
      await page.locator('[data-dice-set="'+diceSet+'"]').waitFor();
      if (flat) {
        assert.ok(await dice(page).first().locator('.dice-fallback-face').evaluate(face=>
          !face.closest('[data-character]') && face.querySelectorAll('.is-pip').length > 0));
      }
      return Promise.all((await dice(page).all()).map(async die=>(await die.screenshot()).toString('base64')));
    };
    for (const values of [[1,2,3,4,5],[6,5,4,3,2]]) {
      const plain = await screenshotSet('offline:white:none',values);
      const printed = await screenshotSet('offline:white:panda',values);
      assert.ok(printed.every((image,i)=>image!==plain[i]),'Print is visible on each numbered face in '+(flat?'flat':'WebGL'));
    }
    await page.close();
  }
  for (const width of [360, 1000]) {
    const page = await open(width, 'reduce', true, true);
    await display(page, {...unrolled, waitingPlayer:{name:'Alex <3', own:false}});
    assert.equal(await page.locator('.dice-table').getAttribute('data-dice-size'), 'XL');
    assert.ok(await page.getByRole('group',{name:'Waiting for Alex <3 to roll'}).getByText('Alex <3',{exact:true}).isVisible());
    await display(page, base);
    await page.locator('[data-dice-rolling="false"]').waitFor();
    await page.evaluate(() => { window.actions.length = 0; });
    const button = page.getByRole('button', {name:'Roll dice', exact:true});
    const area = await page.locator('.dice-play-area').boundingBox();
    const initial = await button.boundingBox();
    await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + 8, initial.y + initial.height / 2, {steps:8});
    await page.mouse.up();
    assert.ok((await button.boundingBox()).x < initial.x);
    assert.deepEqual(await page.evaluate(() => window.actions), []);
    await button.tap();
    assert.deepEqual(await page.evaluate(() => window.actions), ['roll']);
    await openSettings(page);
    assert.equal(await page.getByLabel('Roll button side').inputValue(), 'left');
    await page.getByLabel('Roll button side').selectOption('right');
    const recap = () => page.evaluate(() => window.widget.showConfirmedDice([1,2,3,3,4],1500,
      {category:9,value:30,label:'Small straight',selected:true}));
    await recap();
    assert.ok(await page.getByText('Small straight · 30 points').isVisible());
    assert.equal(await page.locator('.dice-confirmed [data-contributes=false]').count(),1);
    await page.getByLabel('Score recap').uncheck();
    await recap();
    assert.ok(await page.locator('.dice-confirmed').isHidden());
    assert.equal((await button.boundingBox()).x, initial.x);
    assert.equal(await page.getByRole('button', {name:'Mute sound'}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button', {name:'Mute sound'}).click();
    await page.getByRole('button', {name:'M', exact:true}).click();
    await page.locator('.dice-settings summary').press('Enter');
    const session = await page.context().newCDPSession(page);
    const x = initial.x + initial.width / 2, y = initial.y + initial.height / 2;
    async function touch(type, x, y) {
      await session.send('Input.dispatchTouchEvent', {type, touchPoints:type === 'touchEnd' ? [] : [{x,y}]});
    }
    await touch('touchStart', x, y);
    await touch('touchMove', area.x + 10, y);
    await touch('touchEnd');
    assert.ok((await button.boundingBox()).x < initial.x);
    assert.deepEqual(await page.evaluate(() => window.actions), ['roll']);
    await page.evaluate(() => { document.body.style.paddingBottom = '150vh'; });
    const left = await button.boundingBox();
    await touch('touchStart', left.x + left.width / 2, y + 20);
    await touch('touchMove', left.x + left.width / 2, Math.max(1, y - 15));
    await touch('touchMove', left.x + left.width / 2, 1);
    await touch('touchEnd');
    await page.waitForFunction(() => window.scrollY > 0);
    assert.deepEqual(await page.evaluate(() => window.actions), ['roll']);
    await page.reload();
    await page.evaluate(async () => {
      const desk = document.querySelector('#desk');
      desk.setAttribute('data-player-rail', '');
      window.widget = (await import('./dice-table.js')).mountDiceTable(desk);
    });
    await openSettings(page);
    assert.equal(await page.getByLabel('Roll button side').inputValue(), 'left');
    assert.equal(await page.locator('.dice-table').getAttribute('data-dice-size'), 'M');
    assert.equal(await page.getByRole('button', {name:'Enable sound'}).getAttribute('aria-pressed'),'false');
    assert.equal(await page.getByLabel('Score recap').isChecked(),false);
    await page.close();
  }
  for (const width of [360, 390, 1262]) {
    const page = await open(width, 'no-preference', false, true);
    await display(page, base);
    const tray = page.locator('[data-dice-scene="webgl"]');
    await tray.waitFor();
    assert.ok(await tray.locator('canvas').isVisible(), 'player rail shows its live WebGL canvas');
    assert.equal(await dice(page).first().locator('.dice-fallback-face').isVisible(), false);
    await display(page, {...unrolled, version:2, turnId:'recap'});
    await page.evaluate(() => window.widget.showConfirmedDice([6,2,3,4,1], 30000));
    assert.equal(await tray.locator('.dice-confirmed .dice-fallback-face').count(), 0, 'recap uses the same 3D scene');
    assert.deepEqual(await dice(page).evaluateAll(nodes => nodes.map(n => Number(n.dataset.diceRenderedFace))), [6,2,3,4,1]);
    if (width === 360) {
      await page.addStyleTag({content:'.dice-canvas { animation:none !important; }'});
      const bright = (await tray.screenshot()).toString('base64');
      await page.evaluate(() => window.widget.showConfirmedDice([6,2,3,4,1],30000,{category:5,value:6,label:'Sixes'}));
      assert.ok(await page.getByText('Sixes · 6 points').isVisible());
      // Measure the dice beneath the score caption, which spans the tray.
      const dim = (await tray.screenshot({style:'.dice-recap-caption { visibility:hidden !important; }'})).toString('base64');
      const changes = await page.evaluate(async images => {
        async function pixels(encoded) {
          const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width; canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bitmap,0,0);
          return ctx.getImageData(0,0,canvas.width,canvas.height);
        }
        const [before,after] = await Promise.all(images.map(pixels));
        const counts = [0,0,0,0,0];
        for (let i = 0; i < before.data.length; i += 4) {
          if (before.data[i] - after.data[i] > 25)
            counts[Math.floor((i / 4 % before.width) / before.width * 5)]++;
        }
        return counts;
      },[bright,dim]);
      assert.ok(changes[0] < 15 && changes.slice(1).every(count => count > 40), JSON.stringify(changes));
    }
    await display(page, {...base, silent:true});
    assert.ok(await tray.locator('.dice-confirmed').isHidden(), 'fresh hand takes precedence');
    const marker = dice(page).nth(1).locator('.dice-held-check');
    const checkPlacement = async () => {
      const badge = await marker.boundingBox(), target = await dice(page).nth(1).boundingBox();
      const bounds = await tray.boundingBox();
      assert.ok(target.width >= 48 && target.height >= 48, JSON.stringify({width,target}));
      assert.ok(badge.y >= bounds.y && badge.y + badge.height <= bounds.y + bounds.height, 'held badge fits in tray');
      assert.ok(badge.width >= 24, 'held badge is at least 24 CSS pixels');
      assert.ok(Math.abs((badge.x + badge.width / 2) - (target.x + target.width / 2)) < 1, 'held badge is centered');
      assert.ok(badge.y >= target.y + target.height / 2 - 1, 'value face stays clear');
    };
    // A previously loaded table script creates an empty badge. Its tick must still paint.
    await marker.evaluate(node => node.replaceChildren());
    const png = (await marker.screenshot()).toString('base64');
    const colors = await page.evaluate(async encoded => {
      const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      const pad = Math.floor(img.width / 4);
      const data = ctx.getImageData(pad,pad,img.width-2*pad,img.height-2*pad).data;
      let mint = 0, ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 160 && data[i+1] > 210 && data[i+2] > 175) mint++;
        if (data[i] < 45 && data[i+1] > 50 && data[i+1] < 115 && data[i+2] < 90) ink++;
      }
      return {mint,ink};
    },png);
    assert.ok(colors.mint > 15 && colors.ink > 10, 'mint badge with visible green tick: ' + JSON.stringify(colors));
    const sizes = [];
    for (const size of ['M', 'L', 'XL']) {
      await openSettings(page);
      await page.getByRole('button', {name:size, exact:true}).click();
      await page.locator('.dice-settings summary').press('Enter');
      await checkPlacement();
      const encoded = (await tray.screenshot()).toString('base64');
      const faceWidth = await page.evaluate(async encoded => {
        const pixels = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
        const canvas = document.createElement('canvas');
        canvas.width = pixels.width;
        canvas.height = pixels.height;
        const context = canvas.getContext('2d');
        context.drawImage(pixels, 0, 0);
        const {data} = context.getImageData(0, 0, pixels.width, pixels.height);
        let min = pixels.width, max = -1;
        for (let x = Math.ceil(pixels.width * .4); x < pixels.width * .6; x++) {
          for (let y = 1; y < pixels.height - 1; y++) {
            const i = (y * pixels.width + x) * 4;
            if (data[i] > 200 && data[i+1] > 190 && data[i+2] > 155) {
              min = Math.min(min, x);
              max = Math.max(max, x);
            }
          }
        }
        return max - min + 1;
      }, encoded);
      sizes.push(faceWidth);
    }
    assert.ok(sizes[1] >= sizes[0] * 1.12 && sizes[2] >= sizes[1] * 1.12, JSON.stringify({width, sizes}));
    assert.ok(sizes[2] >= (width > 720 ? 65 : 36), JSON.stringify({width, sizes}));
    for (let i = 0; i < 5; i++) {
      await dice(page).nth(i).tap();
      assert.equal(await page.evaluate(() => window.actions.at(-1)), i);
    }
    const held = await dice(page).nth(1).boundingBox();
    const before = await dice(page).nth(2).getAttribute('style');
    await display(page, {...base, version:3, rollId:'rail-reroll', rollMs:1600, dice:[6,3,4,5,2]});
    await tray.locator('[data-dice-rendered-phase="rolling"]').first().waitFor();
    assert.notEqual(await dice(page).nth(2).getAttribute('style'), before, 'unheld die moves on the rail');
    assert.deepEqual(await dice(page).nth(1).boundingBox(), held);
    await page.locator('[data-dice-rolling="false"]').waitFor();
    assert.deepEqual(await page.evaluate(() => window.readyFaces.at(-1)), [6,3,4,5,2]);
    console.log('PASS visible player rail dice widths in CSS pixels', {width, sizes});
    await page.close();
  }
  for (const flat of [true, false]) {
    const page = await open(360, 'reduce', flat);
    await display(page, base);
    await page.locator('[data-dice-scene="' + (flat ? 'flat' : 'webgl') + '"]').waitFor();
    await openSettings(page);
    const picker = page.getByRole('group', {name:'Dice size'});
    assert.equal(await picker.getByRole('button',{name:'XL',exact:true}).getAttribute('aria-pressed',{timeout:3000}), 'true');
    let previous = 0;
    for (const size of ['M','L','XL']) {
      await picker.getByRole('button',{name:size,exact:true}).click();
      const target = dice(page).nth(2);
      const width = flat ? (await target.locator('.dice-fallback-face').boundingBox()).width :
        Number(await target.getAttribute('data-dice-rendered-scale'));
      assert.ok(width > previous, JSON.stringify({flat,size,width,previous,details:await target.evaluate(el=>[el.closest('section').dataset.diceSize,el.clientWidth,getComputedStyle(el.firstElementChild).width,getComputedStyle(el).getPropertyValue('--face-size')])}));
      previous = width;
      assert.deepEqual(await dice(page).evaluateAll(nodes => nodes.map(n => Number(n.dataset.diceFace))),base.dice);
      await target.click();
      assert.equal(await page.evaluate(() => window.actions.at(-1)),2);
    }
    await page.reload();
    await page.evaluate(async () => (await import('./dice-table.js')).mountDiceTable(document.querySelector('#desk')));
    await openSettings(page);
    assert.equal(await picker.getByRole('button',{name:'XL'}).getAttribute('aria-pressed'),'true');
    await page.close();
  }
  for (const width of [360, 1000]) {
    const page = await open(width, 'no-preference', true);
    await display(page, base);
    const tray = await page.locator('.dice-tray').boundingBox();
    const buttons = page.locator('.dice-throw');
    assert.equal(await buttons.count(), 2);
    const left = await buttons.first().boundingBox();
    const right = await buttons.last().boundingBox();
    assert.equal(left.width, left.height);
    assert.equal(right.width, right.height);
    if (width < 600) assert.ok(left.y >= tray.y + tray.height && right.y >= tray.y + tray.height);
    else assert.ok(left.x + left.width <= tray.x && right.x >= tray.x + tray.width);
    await openSettings(page);
    const volume = page.getByRole('slider', { name: 'Volume' });
    await volume.focus();
    await page.keyboard.press('End');
    await page.getByLabel('Timer sound').selectOption('throughout');
    await display(page, { ...base, version: 3, rollId: 'settings-roll' });
    await page.locator('[data-dice-rolling="false"]').waitFor();
    await display(page, { ...base, version: 4, rollId: 'settings-roll', held: [true,true,false,false,false] });
    assert.ok(await page.locator('.dice-settings').evaluate(details => details.open));
    assert.deepEqual(await page.locator('.dice-tray').boundingBox(), tray);
    await page.evaluate(() => { window.actions.length = 0; });
    await buttons.first().tap();
    await buttons.last().tap();
    assert.deepEqual(await page.evaluate(() => window.actions), ['roll','roll']);
    await page.evaluate(() => window.widget.showConfirmedDice([1,2,3,4,5], 2000));
    await display(page, {...unrolled, turnId:'next'});
    const overlay = page.getByRole('img', {name:'Confirmed dice: 1, 2, 3, 4, 5'});
    await overlay.waitFor();
    await page.waitForTimeout(1100);
    assert.ok(await overlay.isVisible());
    await overlay.waitFor({state:'hidden',timeout:3500});
    await page.getByRole('button', {name:'Mute sound'}).tap();
    await page.getByRole('button', {name:'Enable sound'}).tap();
    await page.reload();
    await page.evaluate(async () => {
      const Native = window.AudioContext;
      window.AudioContext = class extends Native { constructor() { super(); window.restoredAudio = this; } };
      window.widget = (await import('./dice-table.js')).mountDiceTable(document.querySelector('#desk'));
    });
    await openSettings(page);
    assert.equal(await volume.inputValue(), '100');
    assert.equal(await page.getByLabel('Timer sound').inputValue(), 'throughout');
    assert.equal(await page.getByRole('button',{name:'Mute sound'}).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button',{name:'L',exact:true}).tap();
    await page.waitForFunction(() => window.restoredAudio?.state === 'running');
    await page.close();
  }
  const spacing = await browser.newPage();
  await spacing.goto('http://127.0.0.1:' + site.address().port);
  const crowded = await spacing.evaluate(async () => {
    const { createDiceScene } = await import('./dice-scene.js');
    const host = document.querySelector('#desk');
    host.style.cssText = 'width:528px;height:303px';
    const canvas = document.createElement('canvas');
    canvas.width = 528; canvas.height = 303;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let groups = 0;
    const scene = createDiceScene(host, {scale:1.45,onImpact() {}, onFrame(points) {
      if (!points.every(Boolean)) return;
      ctx.drawImage(host.querySelector('canvas'), 0, 0, 528, 303);
      const { data } = ctx.getImageData(0, 0, 528, 303);
      const occupied = new Uint8Array(528);
      for (let x = 0; x < 528; x++) {
        let ivory = false;
        for (let y = 0; y < 303; y++) {
          const i = (y * 528 + x) * 4;
          if (data[i] > 180 && data[i+1] > 155 && data[i+2] > 105 && data[i+3] > 220) { ivory = true; break; }
        }
        occupied[x] = Number(ivory);
      }
      groups = 1;
      for (let i = 1; i < points.length; i++) {
        // Check the space between neighboring centers. Pips can split a thin ivory edge.
        const between = occupied.subarray(Math.ceil(points[i-1].x + 5), Math.floor(points[i].x - 5));
        if (between.includes(0)) groups++;
      }
    }});
    const failures = [];
    for (const seed of ['first', 'mobile', 'five', 'throw', 'strike', 'quick', 'demo', 'dice']) {
      for (const elapsed of [0, 450, 1350, 3000, 4800, 7050, 8180, 8890, 9000]) {
        scene.show([1,3,5,2,4], Array(5).fill(false), { roll:[0,1,2,3,4], seed,
          timing:{elapsed, duration:9000, endsAt:Date.now()+9000-elapsed} });
        if (groups !== 5) failures.push({seed, elapsed, groups});
      }
      if (failures.length) break;
    }
    scene.destroy();
    return failures;
  });
  assert.deepEqual(crowded, [], 'all five rendered dice have separate silhouettes throughout the throw');
  await spacing.close();
  const flat = await open(360, 'reduce', true, true);
  await display(flat, base);
  await flat.locator('[data-dice-scene="flat"]').waitFor();
  assert.equal(await dice(flat).count(), 5);
  assert.ok(await flat.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const held = dice(flat).nth(1);
  assert.equal(await held.getAttribute('aria-pressed'), 'true');
  assert.ok((await held.boundingBox()).width >= 48);
  assert.ok((await held.boundingBox()).height >= 48);
  await held.tap();
  await flat.getByRole('button', { name: 'Roll dice', exact: true }).tap();
  assert.deepEqual(await flat.evaluate(() => window.actions), [1, 'roll']);
  await display(flat, { ...base, held: [true, true, true, true, true] });
  assert.equal(await flat.getByRole('button', { name: 'Roll dice', exact: true }).isEnabled(), false);
  await display(flat, { ...base, canHold: false, canRoll: false });
  assert.equal(await held.isEnabled(), false);
  assert.equal(await flat.getByRole('button', { name: 'Roll dice', exact: true }).isEnabled(), false);
  const deadline = await flat.evaluate(data => {
    const rollAt = Date.now();
    const settlesAt = rollAt + 5000;
    window.widget.render({ ...data, rollId: 'five-seconds', version: 3, rollAt, settlesAt, rollMs: 5000 });
    return settlesAt;
  }, base);
  await flat.getByText('Rolling dice…').waitFor();
  assert.equal(await flat.getByRole('button', { name: 'Roll dice', exact: true }).isEnabled(), false);
  await flat.waitForFunction(time => {
    return Date.now() >= time - 1000 && document.querySelector('.dice-table').dataset.diceRolling === 'true';
  }, deadline, { timeout: 6500 });
  await flat.locator('[data-dice-rolling="false"]').waitFor();
  assert.ok(await flat.evaluate(time => Date.now() >= time, deadline), 'reduced motion settles at the published deadline');
  await flat.close();

  const skipped = await open(390, 'no-preference');
  await display(skipped, unrolled);
  await skipped.locator('[data-dice-scene="webgl"]').waitFor();
  await skipped.evaluate(data => {
    requestAnimationFrame = () => 0;
    window.widget.render(data);
  }, first);
  await skipped.locator('[data-dice-rolling="false"]').waitFor();
  assert.deepEqual(await skipped.evaluate(() => window.readyFaces[0]), first.dice,
    'a first roll with dropped animation frames draws the ready faces before notification');
  await skipped.close();

  const three = await open(390, 'no-preference');
  await display(three, unrolled);
  await three.locator('[data-dice-scene="webgl"]').waitFor();
  await startLandingTrace(three);
  await display(three, first);
  await three.locator('[data-dice-rolling="false"]').waitFor();
  const firstLandings = await stopLandingTrace(three);
  assert.ok(firstLandings.length, 'the first roll rendered physical landing frames');
  assert.ok(firstLandings.every(([index, face]) => first.dice[index] === face), 'the first landing kept the visible values');
  assert.deepEqual(await three.evaluate(() => window.readyFaces[0]), first.dice,
    'the first roll’s ready callback sees all five visible authoritative values');
  await three.getByRole('button', { name: 'Hold die 2, 3', exact: true }).tap();
  assert.deepEqual(await three.evaluate(() => window.actions), [true, false, 1]);
  await three.evaluate(() => { window.actions.length = 0; });
  await display(three, base);
  await three.locator('[data-dice-index="1"][data-dice-rendered-phase="held"]').waitFor();
  assert.equal(await dice(three).nth(1).evaluate(target => getComputedStyle(target).backgroundColor), 'rgba(0, 0, 0, 0)',
    'the pressed-state target does not cover the held 3D die');
  const badge = dice(three).nth(1).locator('.dice-held-check');
  await badge.waitFor();
  assert.equal(await badge.evaluate(check => getComputedStyle(check).backgroundColor), 'rgb(192, 237, 207)');
  const dieRect = await dice(three).nth(1).boundingBox();
  const checkRect = await badge.boundingBox();
  assert.ok(checkRect.x > dieRect.x && checkRect.x + checkRect.width <= dieRect.x + dieRect.width,
    'the green badge overlaps the held die hit target instead of outlining it');
  assert.ok(checkRect.y >= dieRect.y + dieRect.height / 2 - 1, 'the check leaves the top pips visible');
  if (process.env.DICE_SCREENSHOT) {
    await three.locator('.dice-tray').screenshot({ path: process.env.DICE_SCREENSHOT });
  }
  const reroll = { ...base, version: 3, rollId: 'second', dice: [6, 3, 2, 4, 1] };
  await startLandingTrace(three);
  const heldPose = await dice(three).nth(1).evaluate(target => ({
    position: target.style.transform, face: target.dataset.diceRenderedFace,
  }));
  await display(three, reroll);
  await three.locator('[data-dice-rolling="true"]').waitFor();
  assert.ok(await dice(three).evaluateAll(targets => {
    const rail = targets.find(target => target.dataset.diceHeld === 'true').getBoundingClientRect();
    return targets.every(target => target.dataset.diceHeld === 'true' ||
      target.getBoundingClientRect().top >= rail.top + 20);
  }), 'rolling dice stay visibly below the held rail rather than overlapping held dice');
  assert.equal(await dice(three).nth(1).getAttribute('data-dice-face'), '3');
  assert.equal(await dice(three).nth(0).isEnabled(), false);
  await three.locator('[data-dice-rolling="false"]').waitFor();
  const sceneMode = await three.locator('.dice-tray').evaluate(tray => [tray.dataset.diceScene, tray.dataset.diceFallback]);
  assert.equal(sceneMode[0], 'webgl', 'WebGL remains active through the roll, fallback: ' + sceneMode[1]);
  const faces = await dice(three).evaluateAll(elements => elements.map(element => Number(element.dataset.diceFace)));
  assert.deepEqual(faces, reroll.dice);
  const actualTops = await dice(three).evaluateAll(elements =>
    elements.map(element => Number(element.dataset.diceRenderedFace)));
  assert.deepEqual(actualTops, reroll.dice);
  const landings = await stopLandingTrace(three);
  assert.ok(landings.length, 'the live camera rendered at least one landing frame');
  assert.ok(landings.every(([index, face]) => reroll.dice[index] === face),
    'every landing frame retains the authoritative face');
  assert.deepEqual(await dice(three).nth(1).evaluate(target => ({
    position: target.style.transform, face: target.dataset.diceRenderedFace,
  })), heldPose, 'reroll leaves the held die on the same rendered face and position');
  await dice(three).nth(0).tap();
  await display(three, reroll);
  assert.deepEqual(await three.evaluate(() => window.actions), [true, false, 0]);
  const firstDie = dice(three).nth(0);
  const playY = (await firstDie.boundingBox()).y;
  const heldAgain = [true, true, false, false, false];
  await display(three, { ...reroll, version: 4, held: heldAgain });
  await three.waitForFunction(y => document.querySelector('[data-dice-index="0"]').getBoundingClientRect().y < y - 28, playY);
  assert.equal(await firstDie.getAttribute('data-dice-rendered-face'), '6');
  await display(three, { ...reroll, version: 5 });
  await three.waitForFunction(y => Math.abs(document.querySelector('[data-dice-index="0"]').getBoundingClientRect().y - y) < 2, playY);
  await three.evaluate(data => {
    window.widget.render({ ...data, version: 6, rollId: 'third' });
    if (document.querySelector('.dice-table').dataset.diceRolling !== 'true') throw new Error('Expected a live roll');
    window.widget.render({ ...data, version: 7, rollId: 'third', held: [true, true, false, false, false] });
  }, reroll);
  await three.locator('[data-dice-rolling="false"]').waitFor({ timeout: 3000 });
  assert.equal(await firstDie.getAttribute('aria-pressed'), 'true');
  const resumedFaces = [2, 3, 4, 5, 6];
  await three.evaluate(data => {
    window.widget.render(data);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, { ...reroll, version: 8, rollId: 'fourth', dice: resumedFaces });
  await three.locator('[data-dice-rolling="false"]').waitFor();
  const resumedScene = await three.locator('.dice-tray').evaluate(tray => [tray.dataset.diceScene, tray.dataset.diceFallback]);
  if (resumedScene[0] === 'flat') assert.equal(resumedScene[1], 'performance');
  assert.deepEqual(await dice(three).evaluateAll(elements =>
    elements.map(element => Number(element.dataset.diceRenderedFace ?? element.dataset.diceFace))), resumedFaces);
  const catchup = await three.evaluate(data => {
    const settlesAt = Date.now() + 1100;
    window.widget.render({ ...data, version: 9, rollId: 'catchup', rollMs: 5000,
      rollAt: settlesAt - 5000, settlesAt, silent: true });
    return settlesAt;
  }, { ...reroll, dice: resumedFaces });
  await three.locator('[data-dice-rolling="true"]').waitFor();
  await three.locator('[data-dice-rolling="false"]').waitFor();
  assert.ok(await three.evaluate(time => Date.now() >= time, catchup), 'WebGL catch-up keeps the authoritative deadline');
  await openSettings(three);
  await three.getByRole('button', { name: 'Mute sound' }).tap();
  await three.getByRole('button', { name: 'Enable sound' }).waitFor();
  await three.getByRole('button', { name: 'Enable sound' }).tap();
  await three.getByRole('button', { name: 'Mute sound' }).waitFor();
  const finalScene = await three.locator('.dice-tray').evaluate(tray => [tray.dataset.diceScene, tray.dataset.diceFallback]);
  if (finalScene[0] === 'flat') assert.equal(finalScene[1], 'performance');
  await three.evaluate(() => window.widget.destroy());
  assert.equal(await three.locator('#desk canvas').count(), 0);
  await three.close();

  const graphics = await open(390, 'no-preference');
  await display(graphics, base);
  await graphics.locator('[data-dice-scene="webgl"]').waitFor();
  await graphics.locator('canvas').evaluate(canvas => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  });
  await graphics.locator('[data-dice-scene="flat"]').waitFor();
  assert.equal(await dice(graphics).first().getAttribute('data-dice-face'), '1');
  assert.ok(await dice(graphics).first().isEnabled(), 'renderer loss keeps the hold control usable');
  await graphics.close();

  const long = await open(390, 'no-preference');
  await display(long, base);
  await long.locator('[data-dice-scene="webgl"]').waitFor();
  const observedHold = await dice(long).nth(1).evaluate(target => [target.style.transform, target.dataset.diceRenderedFace]);
  const longDeadline = await long.evaluate(data => {
    const settlesAt = Date.now() + 4200;
    window.widget.render({ ...data, rollId: 'ten-second-roll', rollMs: 10000, canRoll: false, canHold: false,
      rollAt: settlesAt - 10000, settlesAt });
    return settlesAt;
  }, reroll);
  const positions = targets => targets.map(target => {
    const { left, top } = target.getBoundingClientRect();
    return { left, top, phase: target.dataset.diceRenderedPhase };
  });
  const initial = await dice(long).evaluateAll(positions);
  await long.waitForFunction(initial => Array.from(document.querySelectorAll('[data-dice-index]')).some((target,index) => {
    const {left,top} = target.getBoundingClientRect();
    return index !== 1 && target.dataset.diceRenderedPhase === 'rolling' &&
      Math.hypot(left - initial[index].left, top - initial[index].top) >= 2;
  }),initial,{timeout:2200});
  assert.deepEqual(await dice(long).nth(1).evaluate(target => [target.style.transform, target.dataset.diceRenderedFace]), observedHold,
    'a late observer sees exactly the same held location and rendered face throughout the roll');
  await long.locator('[data-dice-rolling="false"]').waitFor();
  assert.ok(await long.evaluate(time => Date.now() >= time, longDeadline));
  const observerValues = await dice(long).evaluateAll(targets => targets.map(target => Number(target.dataset.diceFace)));
  assert.deepEqual(observerValues, reroll.dice);
  console.log('PASS mobile WebGL result, direct holding, duplicate broadcast, GPU cleanup, reduced-motion fallback and spectator blocking.');
} finally {
  await browser.close();
  site.close();
}
