import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.route('https://dice.test/**',async route=>{
    if (new URL(route.request().url()).pathname === '/dice-scene.js') {
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../dice-scene.js',import.meta.url))});
    }
    return route.fulfill({contentType:'text/html',body:'<style>*{margin:0}#stage{width:100vw;height:min(82vw,52dvh,410px)}</style><div id="stage"></div>'});
  });
  await page.goto('https://dice.test/');
  await page.evaluate(async()=>{
    const {createDiceScene}=await import('./dice-scene.js');
    window.faces=[1,2,3,4,5];
    window.held=Array(5).fill(false);
    window.violations=[];
    const host=document.querySelector('#stage');
    window.tray=createDiceScene(host,{focus:true,onUnavailable:reason=>violations.push(reason),
      onFrame(points) {
        if (points.some(p=>!p)) return;
        const w=host.clientWidth,h=host.clientHeight;
        points.forEach(({x,y,bounds:[width,height]},index)=>{
          const column=index<3?index:index-2.5;
          const top=index<3?0:h/2;
          if (x-width/2 < w*column/3-.1 || x+width/2 > w*(column+1)/3+.1 ||
              y-height/2 < top-.1 || y+height/2 > top+h/2+.1)
            violations.push({index,x,y,width,height,w,h});
        });
        window.pose=points.map(({x,y,bounds,face})=>({x,y,bounds,face}));
        window.renderedWidth=w;
      }
    });
    tray.show(faces,held);
  });
  const front = await page.evaluate(()=>pose);
  for (const {bounds:[width]} of front) assert.ok(width>=90 && width<=130,'390px phone settled die width '+width);
  assert.deepEqual(await page.evaluate(()=>violations),[]);
  await page.evaluate(()=>new Promise(resolve=>{
    tray.show(faces,held,{roll:[0,1,2,3,4],seed:'first',timing:{duration:650,elapsed:0,endsAt:Date.now()+650},onDone:resolve});
  }));
  assert.deepEqual(await page.evaluate(()=>pose.map(p=>p.face)),[1,2,3,4,5]);
  const landed=await page.evaluate(()=>pose);
  await page.evaluate(()=>{held[1]=true; tray.show(faces,held);});
  assert.deepEqual(await page.evaluate(()=>pose),landed,'holding leaves each landed cube in place');
  for (const viewport of [{width:320,height:550},{width:740,height:360},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(w=>renderedWidth===w,viewport.width);
    const before=await page.evaluate(()=>pose);
    await page.evaluate(()=>tray.show(faces,held));
    assert.deepEqual(await page.evaluate(()=>pose),before,'same landed angles and positions after resizing');
  }
  assert.deepEqual(await page.evaluate(()=>pose),landed);
  await page.evaluate(()=>new Promise(resolve=>{
    faces=[6,2,1,5,4];
    tray.show(faces,held,{roll:[0,2,3,4],seed:'second',timing:{duration:650,elapsed:0,endsAt:Date.now()+650},onDone:resolve});
  }));
  assert.deepEqual(await page.evaluate(()=>pose[1]),landed[1],'held die stays at its original landing on reroll');
  assert.deepEqual(await page.evaluate(()=>pose.map(p=>p.face)),[6,2,1,5,4]);
  assert.deepEqual(await page.evaluate(()=>violations.slice(0,3)),[],'dice stay within disjoint row and column cells on every frame');
  console.log('PASS staggered WebGL dice size, bounds, hold, resize and authoritative rerolls.');
} finally {await browser.close();}
