import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch();
try {
  for (const width of [360,1000]) {
    const page=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'});
    await page.goto(process.env.OVERLAY_SITE || 'http://127.0.0.1:4176/yahtzee/');
    const result=await page.evaluate(async()=>{
      const {mountDiceTable}=await import('./dice-table.js');
      const rail=document.createElement('div');
      rail.dataset.playerRail='';
      const mount=document.createElement('div');
      rail.append(mount);document.body.replaceChildren(rail);
      const widget=mountDiceTable(mount);
      const avatar=document.createElement('canvas').toDataURL('image/jpeg');
      widget.render({dice:[],held:[],rollsRemaining:3,version:1,turnId:'first',canRoll:true,
        waitingPlayer:{name:'Bee',own:true,avatar}});
      const tray=rail.querySelector('.dice-tray');
      const portrait=tray.querySelector('.dice-waiting img');
      const rect=tray.getBoundingClientRect();
      const size=portrait.getBoundingClientRect().height/rect.height;
      widget.showConfirmedDice([6,6,6,6,6],1500,{category:11,label:'Yahtzee',value:50});
      const caption=rail.querySelector('.dice-recap-caption');
      const box=caption.getBoundingClientRect();
      return {size,inside:tray.contains(caption),font:parseFloat(getComputedStyle(caption).fontSize),
        centered:Math.abs(box.top+box.height/2-rect.top-rect.height/2)<2,
        stable:tray.getBoundingClientRect().height===rect.height,text:caption.textContent};
    });
    assert.ok(result.size>=.72 && result.size<=.88,'portrait should fill about three quarters of the tray');
    assert.ok(result.inside && result.centered && result.stable && result.font>=18);
    assert.match(result.text,/Yahtzee.*50 points/);
    await page.close();
    console.log('PASS waiting portrait and centered score overlay at '+width+'px');
  }
} finally { await browser.close(); }
