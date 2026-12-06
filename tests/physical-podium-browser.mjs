import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {adminIdentity,database,databaseOrigin,identity,loginAdmin,readGame} from './live.mjs';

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
  const existing = randomBytes(16).toString('hex'), previous = 'games/' + existing;
  const owner = await identity(), other = await identity();
  await seed({
    ['hosts/'+existing]:host.id,['owners/'+existing+'/0']:owner.id,['owners/'+existing+'/1']:other.id,
    ['links/'+owner.id]:{game:existing,slot:'0'},['links/'+other.id]:{game:existing,slot:'1'},
    [previous]:{createdAt:Date.now(),meta:{name:'Existing game',ruleset:'column13',round:1,max_rounds:3,status:'playing'},
      players:{0:{name:'Ada',cards:{1:cards}},1:{name:'Bo',cards:{1:cards}}}}
  });
  await database('/'+previous+'/readyGate',{method:'PUT',account:owner,body:true,denied:true});
  await admin.goto(site+'#admin/'+existing);
  await modal(admin).locator('[data-podium-action="dismiss"]').click();
  await admin.getByRole('button',{name:'Enable player readiness'}).click();
  await admin.locator('[data-ready-area]').waitFor();
  const upgraded=await readGame(existing);
  assert.ok(upgraded.readyGate && upgraded.meta.round===1);
  assert.equal(Object.values(upgraded.players[0].cards[1]).filter(Boolean).length,13);
  assert.equal(await admin.locator('[data-action="share-player"]').count(),0,'missing historical invitations require deliberate replacement');
  await database('/'+previous+'/ready/1/0',{method:'PUT',account:owner,body:true});
  await database('/'+previous+'/ready/1/1',{method:'PUT',account:other,body:true,denied:true});
  await database('/'+previous,{method:'PATCH',account:other,body:{'ready/1/1':true,'meta/round':2}});
  assert.equal((await readGame(existing)).meta.round,2,'upgraded existing round advances with an atomic final acknowledgement');
  console.log('Physical podium passed in independent admin and player sessions, including ties, dismissal, advancement and game finish.');
} finally { await browser.close(); }
