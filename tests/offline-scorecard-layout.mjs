import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.OFFLINE_SITE || 'http://127.0.0.1:4173/yahtzee/offline.html';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  await page.goto(site);
  await page.getByText('Ready for offline play',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Start match'}).click();
  await page.locator('.dice-throw-right').waitFor();
  // Keep the live tray and production page shell while cycling fixed hands and rosters.
  let cases = 0;
  const failures=[];
  const sizes=[[360,780],[430,932],[744,1133],[820,1180],[1032,1376],[1366,768]];
  const orientations=sizes.flatMap(([w,h])=>[[w,h],[h,w]]);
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
          card.style.setProperty('--offline-card-top',card.getBoundingClientRect().top+'px');
          const violations=[];
          const split=innerWidth>innerHeight && innerHeight<=600;
          const tables=[...card.querySelectorAll('table')];
          if(tables.length!==(split?2:1)) violations.push('table split');
          const rect=el=>el.getBoundingClientRect();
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
} finally {await browser.close();}
