import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url=process.env.OFFLINE_SITE || 'http://127.0.0.1:'+(process.env.SITE_PORT || 4173)+'/yahtzee/offline.html';
try {
  for (const flat of [false,true]) {
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
    if (flat) await page.route('**/dice-scene.js',route=>route.abort());
    await page.goto(url);
    await page.getByRole('button',{name:'Start match'}).click();
    await page.getByRole('button',{name:'Show dice'}).click();
    const tray=page.getByRole('dialog',{name:'Dice tray'});
    await tray.locator('[data-scene="'+(flat?'flat':'webgl')+'"]').waitFor();
    const grip=tray.locator('.dice-focus-grip');
    const dice=tray.locator('.dice-focus-die');
    async function throwDice() {
      await page.evaluate(flat=>{
        const dice=Array.from(document.querySelectorAll('.dice-focus-die'));
        window.frames=[];
        function sample() {
          if (!window.frames) return;
          if (dice.some(d=>d.dataset.moving==='true')) {
            frames.push(dice.map(d=>{
              const face=d.querySelector('.dice-focus-face');
              const box=(flat?face:d).getBoundingClientRect();
              return {x:box.x+box.width/2,y:box.y+box.height/2,
                rotation:flat?getComputedStyle(face).transform:d.dataset.face};
            }));
          }
          window.sampler=requestAnimationFrame(sample);
        }
        sample();
      },flat);
      await grip.tap();
      await page.waitForFunction(()=>frames?.length && document.querySelector('.dice-focus-die[data-moving="false"]:not([hidden]):enabled'));
      return page.evaluate(()=>{
        cancelAnimationFrame(sampler);
        const samples=frames; frames=null;
        return Array.from({length:5},(_,i)=>{
          const path=samples.map(frame=>frame[i]);
          const distance=path.reduce((max,p)=>Math.max(max,...path.map(q=>Math.hypot(q.x-p.x,q.y-p.y))),0);
          return {distance:Math.round(distance),rotations:new Set(path.map(p=>p.rotation)).size,frames:path.length};
        });
      });
    }
    const first=await throwDice();
    await dice.first().tap();
    await tray.locator('.dice-focus-die[aria-pressed="true"]').waitFor();
    const second=await throwDice();
    const hand=await page.evaluate(async()=>{
      const {loadOfflineGame}=await import('./offline-game.js');
      return (await loadOfflineGame()).turn;
    });
    assert.equal(hand.rolls,2);
    assert.equal(hand.held[0],true);
    assert.deepEqual(await dice.evaluateAll((items,flat)=>items.map(d=>
      Number(flat?d.querySelector('.dice-focus-face').dataset.value:d.dataset.face)),flat),hand.dice);
    console.log(flat?'Flat':'WebGL',JSON.stringify({first,second}));
    const travelled=p=>p.distance>=30 && p.frames>=3;
    assert.ok(first.filter(travelled).length>=4 && first.filter(p=>p.rotations>=2).length>=3,'visible first throw');
    for (const [i,p] of second.entries()) {
      if (i===0) assert.equal(p.distance,0,'held die stays stationary during the throw');
      else assert.ok(travelled(p),'loose die '+i+' travels: '+JSON.stringify(p));
    }
    // A cube can rotate around a face without changing the upward face.
    assert.ok(second.slice(1).filter(p=>p.rotations>=2).length>=3,'visible reroll tumble');
    await page.close();
  }
} finally {await browser.close();}
