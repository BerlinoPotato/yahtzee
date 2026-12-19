import {startAsHuman} from './offline-draw.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  await page.goto(site);
  await page.getByText('Ready for offline play',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Start match'}).click();
  await startAsHuman(page);
  await page.locator('.dice-throw-right').waitFor();
  const menu=page.locator('#offline-menu'),settings=page.locator('#offline-settings');
  await page.getByRole('button',{name:'Show dice',exact:true}).press('Shift+F10');
  await menu.getByRole('button',{name:'Settings'}).click();
  await settings.getByRole('button',{name:'Bottom',exact:true}).click();
  await settings.getByLabel('Tray tone').selectOption('lilac');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#f3efea');
  await page.reload();
  await page.locator('.dice-throw-right').waitFor();
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#f3efea');
  await page.getByRole('button',{name:'Show dice',exact:true}).press('Shift+F10');
  await menu.getByRole('button',{name:'Settings'}).click();
  await settings.getByRole('button',{name:'Top',exact:true}).click();
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#edeaf3');
  await settings.getByLabel('Tray tone').selectOption('mist');
  await settings.getByRole('button',{name:'Close',exact:true}).click();
  // Model a standalone WebKit workspace whose fixed bottom is 59 CSS pixels
  // beyond the height reported by viewport units. Chromium normally ties these together.
  await page.setViewportSize({width:430,height:873});
  const cdpForWorkspace=await page.context().newCDPSession(page);
  await cdpForWorkspace.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:59,bottom:34,left:0,right:0}});
  const independentBottom=await page.addStyleTag({content:'#app.offline-app {bottom:-59px !important}'});
  for(const dock of ['top','bottom']) {
    await page.getByRole('button',{name:'Show dice',exact:true}).press('Shift+F10');
    await menu.getByRole('button',{name:'Settings'}).click();
    await settings.locator(`button[data-dock="${dock}"]`).click();
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const edges=await page.evaluate(dock=>({
      workspace:document.getElementById('app').getBoundingClientRect().bottom,
      surface:document.querySelector(dock==='top'?'.grand-total':'#offline-rail .dice-tray').getBoundingClientRect().bottom,
    }),dock);
    assert.equal(edges.workspace,932);
    assert.ok(Math.abs(edges.surface-edges.workspace)<=1,`${dock} dock ends at ${edges.surface}, workspace ends at ${edges.workspace}`);
  }
  await independentBottom.evaluate(style=>style.remove());
  await cdpForWorkspace.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:0,left:0,right:0}});
  await cdpForWorkspace.detach();
  console.log('PASS both docks with 873px viewport units and 932px fixed bottom');
  await page.setViewportSize({width:320,height:568});
  // Force content taller than the display, as when larger text needs more row space.
  const enlargedRows=await page.addStyleTag({content:'#offline-card .solo-score-table tr {height:60px !important}'});
  const overflow=await page.evaluate(async()=>{
    const app=document.getElementById('app');
    app.scrollTop=app.scrollHeight;
    const scrolled=app.scrollTop;
    window.dispatchEvent(new Event('resize'));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return {scrolled,after:app.scrollTop,bottom:document.querySelector('#offline-rail .dice-tray').getBoundingClientRect().bottom};
  });
  assert.ok(overflow.scrolled>0 && overflow.after===overflow.scrolled && Math.abs(overflow.bottom-568)<=1,JSON.stringify(overflow));
  await enlargedRows.evaluate(style=>style.remove());
  console.log('PASS oversized scorecard stays scrollable through the final game surface');
  // Keep the live tray and production page shell while cycling fixed hands and rosters.
  let cases = 0;
  const failures=[];
  const sizes=[[360,780],[430,932],[744,1133],[820,1180],[1032,1376],[1366,768]];
  const orientations=[[320,568],...sizes.flatMap(([w,h])=>[[w,h],[h,w]])];
  for (const [dock,layout] of [['top','totals'],['bottom','totals'],['top','tray'],['bottom','tray']]) {
    await page.evaluate(([dock,layout])=>{Object.assign(document.body.dataset,{dock,layout});},[dock,layout]);
    for (const [width,height] of orientations) {
      await page.setViewportSize({width,height});
      for (let count=2; count<=6; count++) {
        const violations = await page.evaluate(async count=>{
          const {soloScorecard,choiceCells} = await import('./views.js');
          const players=['Beee','Pip','Dot','Ace','Clover','Lucky'].slice(0,count)
            .map((name,id)=>({name,id:String(id),scores:[]}));
          const game={players,round:2,ruleset:'column13',turn:{slot:'0'}};
          const options=Array.from({length:13},(_,category)=>({category,value:category===0?3:0}));
          const choices=choiceCells(game,[],options,2,{online:true,offline:true,oneTap:false});
          const card=document.getElementById('offline-card');
          card.innerHTML=soloScorecard(game,players[0],2,choices,false,{offline:true});
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const violations=[];
          const split=innerWidth>innerHeight && innerHeight<=600;
          const tables=[...card.querySelectorAll('table')];
          if(tables.length!==(split?2:1)) violations.push('table split');
          const rect=el=>el.getBoundingClientRect();
          const bottomDock=document.body.dataset.dock==='bottom';
          const edge=bottomDock?document.querySelector('#offline-rail .dice-tray'):card.querySelector('.grand-total');
          const bottom=rect(edge).bottom;
          if(Math.abs(bottom-innerHeight)>1) violations.push('last game surface ends at '+bottom);
          const workspace=document.getElementById('app');
          if(workspace.scrollHeight>workspace.clientHeight+1) violations.push('extra workspace scroll '+(workspace.scrollHeight-workspace.clientHeight));
          if(document.documentElement.scrollHeight>innerHeight+1) violations.push('extra document scroll '+(document.documentElement.scrollHeight-innerHeight));
          for(const table of tables) {
            if(rect(table).bottom>innerHeight+1 || rect(table).right>innerWidth+1) violations.push('table overflow '+JSON.stringify(rect(table)));
            for(const heading of [...table.tHead.rows[0].cells].slice(1)) {
              const range=document.createRange(); range.selectNodeContents(heading.lastChild);
              if(range.getClientRects().length>1 || range.getBoundingClientRect().width>heading.clientWidth+1) violations.push('wrapped or clipped name '+heading.innerText);
            }
            if(table.tHead.rows[0].cells.length!==count+1) violations.push('missing player heading');
          }
          if(split && tables.length===2 && rect(tables[0]).right>rect(tables[1]).left) violations.push('overlapping halves');
          for(const cell of card.querySelectorAll('.online-choice')) {
            const b=cell.querySelector('button');
            if(b.matches('.inline-confirm')) {
              if(b.textContent!=='Confirm' || b.scrollWidth>b.clientWidth+1 || getComputedStyle(b).backgroundColor!=='rgb(22, 57, 97)') violations.push('confirm '+[b.innerText,b.scrollWidth,b.clientWidth,getComputedStyle(b).fontSize,getComputedStyle(b).backgroundColor]);
            } else if(Math.abs(rect(b).width-rect(b).height)>1 || rect(b).width>rect(cell).width || rect(b).height>rect(cell).height) violations.push('score is not an inscribed square');
          }
          for(const button of card.querySelectorAll('.category-help')) {
            if([...button.querySelectorAll('.die')].some(d=>rect(d).right>rect(button).right+1)) violations.push('clipped category dice');
            if(rect(button.querySelector('.dice')).top<=rect(button.querySelector('.category')).bottom) violations.push('category dice spacing');
          }
          for(const row of card.querySelectorAll('.sum')){
            const label=row.cells[0], value=row.cells[1];
            if(Math.abs(parseFloat(getComputedStyle(value).fontSize)/parseFloat(getComputedStyle(label).fontSize)-1.12)>.01) violations.push('total type scale');
            value.textContent='1234';
            const range=document.createRange(); range.selectNodeContents(value);
            if(range.getBoundingClientRect().width>rect(value).width) violations.push('four digit total clipped');
            const height=rect(row).height;
            for(const number of [...row.cells].slice(1)) number.style.fontSize=getComputedStyle(label).fontSize;
            if(Math.abs(rect(row).height-height)>1) violations.push('total type changed row height');
          }
          return [...new Set(violations)];
        },count);
        if(violations.length) failures.push(dock+' '+layout+' '+width+'x'+height+', '+count+' players: '+violations.join(', '));
        cases++;
      }
    }
  }
  assert.deepEqual(failures,[]);
  console.log('PASS '+cases+' offline scorecard device/orientation/player-count combinations');
  if(browser.browserType().name()==='chromium'){
    const cdp=await page.context().newCDPSession(page);
    for(const [width,height,top,bottom] of [[430,932,59,34],[932,430,0,21]]){
      await page.setViewportSize({width,height});
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}});
      for(const dock of ['top','bottom']){
        for(const layout of ['totals','tray']){
          await page.evaluate(([dock,layout])=>Object.assign(document.body.dataset,{dock,layout}),[dock,layout]);
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          const geometry=await page.evaluate(()=>{
            const app=document.getElementById('app');
            const rect=selector=>document.querySelector(selector).getBoundingClientRect();
            const stage=rect('#offline-rail .dice-tray');
            return {
              top:app.getBoundingClientRect().top, bottom:document.body.dataset.dock==='top'?rect('.grand-total').bottom:stage.bottom,
              extraScroll:app.scrollHeight-app.clientHeight, background:getComputedStyle(document.body).backgroundColor,
              header:rect('#offline-card thead').top,
            };
          });
          const description=JSON.stringify({width,height,dock,layout,geometry});
          assert.equal(geometry.top,top,description);
          assert.ok(geometry.header>=top && Math.abs(geometry.bottom-height)<=1 && geometry.extraScroll<=1,description);
          assert.equal(geometry.background,dock==='top'?'rgb(220, 234, 241)':'rgb(243, 239, 234)',description);
        }
      }
    }
    console.log('PASS 8 emulated safe-area dock/layout/orientation combinations');
  }
} finally {await browser.close();}
