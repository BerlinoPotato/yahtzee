import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {loginAdmin} from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4173) + '/yahtzee/';
const browser = await chromium.launch();
try {
  for (const width of [360,1100]) {
    const page = await browser.newPage({viewport:{width,height:800}});
    await page.goto(site);
    await loginAdmin(page);
    await page.getByRole('link',{name:'Play alone'}).click();
    const form = page.locator('[data-online-form="create-solo"]');
    await form.locator('[name="playerName"]').fill('Bee <3');
    await form.locator('[name="robotCount"]').selectOption('3');
    const seats = page.locator('[data-seat-preview] li');
    assert.deepEqual(await seats.locator('.seat-name').allTextContents(),['Bee <3','Pip','Dot','Ace']);
    assert.equal(await seats.locator('.dice-set-icon').count(),4);
    assert.equal(await form.locator('[type=submit]').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await form.locator('[name="robotCount"]').selectOption('1');
    assert.equal(await seats.count(),2);
    await page.close();
    console.log('PASS tabletop lobby, live seat previews, one Start and viewport fit at '+width+'px');
  }
} finally {
  await browser.close();
}
