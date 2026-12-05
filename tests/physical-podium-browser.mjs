import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {adminIdentity,databaseOrigin,identity,loginAdmin,readGame} from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4173) + '/yahtzee/';
const id = randomBytes(16).toString('hex');
const [host,guest] = await Promise.all([adminIdentity(),identity()]);
const cards = {};
for (let ordinal=1; ordinal<=13; ordinal++) cards[ordinal]={ordinal,category:ordinal-1,value:0,extra:0};
const room = 'games/'+id;
async function seed(body) {
  const response = await fetch(databaseOrigin+'/.json?ns=demo-yahtzee-default-rtdb', {
    method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(body)
  });
  assert.equal(response.status,200);
}
await seed({
  ['hosts/'+id]:host.id, ['owners/'+id+'/0']:guest.id, ['links/'+guest.id]:{game:id,slot:'0'},
  [room]:{createdAt:Date.now(),meta:{name:'Podium',ruleset:'column13',round:1,max_rounds:2,status:'playing'},
    players:{0:{name:'Ada',cards:{1:cards}},1:{name:'Bo',cards:{1:cards}}}}
});
const browser = await chromium.launch();
try {
  const [admin,player] = await Promise.all([browser.newPage(),browser.newPage({viewport:{width:390,height:800}})]);
  await Promise.all([admin.goto(site+'#admin/'+id),player.goto(site+'#play/'+guest.secret)]);
  await loginAdmin(admin,host);
  const modal = page => page.locator('dialog.round-podium[open]');
  await Promise.all([modal(admin).waitFor(),modal(player).waitFor()]);
  assert.equal(await modal(player).locator('[data-place="1"]').count(),2);
  assert.equal(await modal(player).locator('[data-podium-action="continue"]').count(),0);
  await player.keyboard.press('Escape');
  await modal(player).waitFor({state:'detached'});
  assert.equal((await readGame(id)).meta.round,1);
  await player.getByRole('button',{name:'View round 1 results'}).click();
  await modal(player).waitFor();
  await modal(admin).locator('[data-podium-action="continue"]').click();
  await player.getByText('Round 2 of 2',{exact:true}).first().waitFor();
  assert.equal((await readGame(id)).meta.round,2);
  await seed({[room+'/players/0/cards/2']:cards,[room+'/players/1/cards/2']:cards});
  await admin.getByRole('button',{name:'Finish game',exact:true}).click();
  for (const page of [player,admin]) {
    await modal(page).waitFor();
    assert.equal(await modal(page).locator('[data-podium-action="continue"]').count(),0);
    await modal(page).locator('[data-podium-action="dismiss"]').click();
    await modal(page).waitFor({state:'detached'});
  }
  assert.equal((await readGame(id)).meta.status,'finished');
  console.log('Physical podium passed in independent admin and player sessions, including ties, dismissal, advancement and game finish.');
} finally { await browser.close(); }
