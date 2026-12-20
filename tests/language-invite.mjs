import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin} from './live.mjs';

const root='http://127.0.0.1:4173/yahtzee/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader','--mute-audio']});
try {
  for(const online of [false,true]){
    const errors=[];
    const [host,mom,guest]=await Promise.all(Array.from({length:3},async()=>{
      const p=await browser.newPage({viewport:{width:390,height:844}});
      p.setDefaultTimeout(11000);
      p.on('pageerror',err=>errors.push(err.message));
      return p;
    }));
    const form=online?'data-online-form':'data-action';
    await host.goto(root+(online?'#online':''));
    await loginAdmin(host);
    await host.fill('[name=gameName]','Settings');
    await host.click('form['+form+'=create] button[type=submit]');
    for(const name of ['Chance','Bee']){
      await host.fill('[name=playerName]',name);
      await host.click('form['+form+'=add] button[type=submit]');
      await host.getByRole('button',{name:'Invite badge'}).nth(name==='Bee'?1:0).waitFor();
    }
    if(!online){
      await host.getByRole('button',{name:'Start game'}).click();
      await host.getByText('0/13 categories').first().waitFor();
    }
    await host.getByRole('button',{name:'Invite badge'}).first().click();
    await host.click('#issued-invite [data-language=th]');
    const pass=await host.locator('#issued-invite a[href*="lang=th"]').getAttribute('href');
    assert.equal(await host.locator('html').getAttribute('lang'),'en');
    await mom.goto(pass);
    await mom.waitForSelector('.guest-pass canvas');
    assert.equal(await mom.locator('.guest-pass button:not(.dismiss-pass)').innerText(),'เริ่มเกม');
    assert.match(await mom.locator('.guest-pass p').innerText(),/Chance/);
    await mom.click('.guest-pass button:not(.dismiss-pass)');
    await mom.waitForURL(/#(?:online\/)?play\//);
    const direct=pass.replace('#pass/','#');
    const transfer=await browser.newPage({viewport:{width:390,height:844}});
    transfer.setDefaultTimeout(9000);
    await transfer.goto(direct);
    await transfer.waitForSelector(online?'[name=displayName]':'.together-board');
    assert.equal(await transfer.locator('html').getAttribute('lang'),'th');
    assert.equal(new URL(transfer.url()).search,'');
    if(!online){
      await transfer.click('.turn-badge [data-dismiss]');
      await transfer.click('.team-menu summary');
    }
    await transfer.click('#app [data-language=en]');
    await transfer.goto(direct);
    await transfer.waitForSelector(online?'[name=displayName]':'.together-board');
    assert.equal(await transfer.locator('html').getAttribute('lang'),'en');
    await transfer.context().close();
    await guest.goto(root+'?lang=th');
    await guest.waitForSelector('#join-seat summary');
    assert.equal(new URL(guest.url()).search,'');
    await guest.click('#join-seat summary');
    await guest.fill('#join-seat input',pass);
    await guest.click('#join-seat button');
    await guest.waitForSelector('.guest-pass canvas');
    assert.equal(await guest.locator('html').getAttribute('lang'),'th');
    await guest.click('#app [data-language=en]');
    assert.equal(await guest.locator('.guest-pass button:not(.dismiss-pass)').innerText(),'START GAME');
    if(online){
      await mom.waitForSelector('[name=displayName]');
      assert.equal(await mom.locator('[name=displayName]').inputValue(),'Chance');
      assert.equal(await mom.locator('h1').innerText(),'Settings');
    }else{
      await mom.waitForSelector('.physical-cell');
      assert.equal(await mom.locator('.together-board .category').nth(11).innerText(),'ยัตเซ');
      assert.equal(await mom.locator('.together-board thead th').nth(1).innerText(),'Chance');
      assert.equal(await mom.locator('#turn-name').innerText(),'Chance');
      assert.equal(await mom.locator('#turn-cue').innerText(),'ถึงตาคุณแล้ว');
      await mom.click('.turn-badge [data-dismiss]');
      await mom.click('.physical-cell[data-id="4"]');
      await mom.click('.choices button[value="15"]');
      assert.equal(await mom.locator('.physical-picker [type=submit]').innerText(),'ยืนยัน 15 คะแนน');
      await mom.click('.physical-picker [type=submit]');
      await mom.waitForSelector('.together-board .locked-mark');
    }
    await mom.reload();
    await mom.waitForSelector(online?'[name=displayName]':'.together-board .locked-mark');
    assert.equal(await mom.locator('html').getAttribute('lang'),'th');
    if(!online)await mom.click('.team-menu summary');
    await mom.click('#app [data-language=en]');
    await mom.goto(pass);
    await mom.waitForSelector(online?'.guest-pass canvas':'.together-board');
    assert.equal(await mom.locator('html').getAttribute('lang'),'en');
    assert.deepEqual(errors,[]);
    console.log(online?'Online':'Physical','Thai invitation, paste, EN host, persistence and explicit override passed');
    for(const p of [host,mom,guest])await p.context().close();
  }
}finally{await browser.close()}
