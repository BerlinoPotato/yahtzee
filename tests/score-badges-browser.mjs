import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch();
try {
  for (const width of [320,1000]) {
    const page=await browser.newPage({viewport:{width,height:800}});
    await page.goto(process.env.BADGE_SITE || 'http://127.0.0.1:4176/yahtzee/');
    await page.evaluate(async()=>{
      const {soloScorecard}=await import('./views.js');
      const players=[1,3,4,0].map((value,id)=>({id:String(id),name:'Seat '+(id+1),scores:[
        {round:1,category:0,value,crossed:!value},{round:1,category:6,value:18}]}));
      const panel=document.createElement('main');
      panel.innerHTML=soloScorecard({players,ruleset:'column13',round:1,max_rounds:1},players[0],1,'');
      document.body.replaceChildren(panel);
    });
    const cells=page.locator('tr').filter({has:page.getByText('Ones',{exact:true})}).locator('td');
    assert.deepEqual(await cells.locator('.score-delta').allTextContents(),['-2','+1','-3']);
    const colors=await cells.locator('.locked-mark').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
    assert.deepEqual(colors,['rgb(172, 243, 174)','rgb(172, 243, 174)','rgb(172, 243, 174)','rgb(250, 107, 132)']);
    for (const badge of await cells.locator('.score-delta').all()) {
      const {fits,color}=await badge.evaluate(el=>{
        const b=el.getBoundingClientRect(),c=el.closest('td').getBoundingClientRect();
        return {fits:b.right<=c.right && b.bottom<=c.bottom && b.left>=c.left,color:getComputedStyle(el).backgroundColor};
      });
      assert.ok(fits);
      assert.equal(color,(await badge.textContent()).startsWith('+')?'rgb(26, 75, 65)':'rgb(196, 33, 33)');
    }
    assert.equal(await page.locator('.score-delta').count(),3);
    await page.close();
    console.log('PASS locked circle colors, signed badges, and cell fit at '+width+'px');
  }
} finally {await browser.close();}
