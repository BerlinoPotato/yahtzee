import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch();
try {
  for (const width of [320,1000]) {
    const page=await browser.newPage({viewport:{width,height:800},hasTouch:true});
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
    const compare=page.getByRole('button',{name:'Hold to compare',exact:true});
    const heights=()=>page.locator('tbody tr').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height));
    const original=await heights();
    assert.equal(await cells.locator('.score-delta:visible').count(),0);
    await compare.focus();
    await page.keyboard.down('Space');
    assert.equal(await cells.locator('.score-delta:visible').count(),3);
    assert.deepEqual(await heights(),original);
    await page.keyboard.up('Space');
    assert.equal(await cells.locator('.score-delta:visible').count(),0);
    await compare.hover();
    await page.mouse.down();
    const colors=await cells.locator('.locked-mark').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
    assert.deepEqual(colors,['rgb(172, 243, 174)','rgb(172, 243, 174)','rgb(172, 243, 174)','rgb(250, 107, 132)']);
    for (const badge of await cells.locator('.score-delta').all()) {
      const {fits,color}=await badge.evaluate(el=>{
        const b=el.getBoundingClientRect(),c=el.closest('td').getBoundingClientRect();
        return {fits:b.right<=c.right && b.bottom<=c.bottom && b.left>=c.left,color:getComputedStyle(el).color};
      });
      assert.ok(fits);
      assert.equal(color,(await badge.textContent()).startsWith('+')?'rgb(26, 75, 65)':'rgb(196, 33, 33)');
    }
    assert.equal(await page.locator('.score-delta').count(),3);
    await page.mouse.move(1,1);
    await page.mouse.up();
    assert.equal(await cells.locator('.score-delta:visible').count(),0);
    assert.deepEqual(await heights(),original);
    if (width === 320) {
      await page.evaluate(async()=>{
        const {normalizeOnline,renderOnline}=await import('./online-views.js');
        const players=['You','Pip'].map((name,index)=>({id:String(index),name,robot:Boolean(index),scores:[{round:1,category:0,value:1}]}));
        const game=normalizeOnline({solo:true,ruleset:'column13',round:1,max_rounds:3,status:'playing',players,settings:{},
          turn:{slot:'0',rolls:1,ordinal:2,dice:[1,2,3,4,5],settlesAt:1000}});
        const main=document.querySelector('main');
        main.id='app';
        main.innerHTML=renderOnline({route:{kind:'play'},role:'player',slot:'0',game,now:2000,online:true});
        window.scrollBy(0,450);
      });
      const visible=page.getByRole('button',{name:'Hold to compare',exact:true});
      assert.equal(await visible.count(),1);
      const box=await visible.boundingBox();
      assert.ok(box.y>=0 && box.y<100,'mobile rail control stays in view');
      const cdp=await page.context().newCDPSession(page);
      for (const end of ['touchEnd','touchCancel']) {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
        assert.equal(await page.locator('.score-delta:visible').count(),2);
        await cdp.send('Input.dispatchTouchEvent',{type:end,touchPoints:[]});
        assert.equal(await page.locator('.score-delta:visible').count(),0);
      }
    }
    await page.close();
    console.log('PASS locked circle colors, signed badges, and cell fit at '+width+'px');
  }
} finally {await browser.close();}
