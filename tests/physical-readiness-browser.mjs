import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {adminIdentity,database,databaseOrigin,identity,loginAdmin} from './live.mjs';

const site = 'http://127.0.0.1:' + (process.env.SITE_PORT || 4173) + '/yahtzee/';
const host = await adminIdentity();
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
async function pageFor(route,account) {
  const page = await browser.newPage({viewport:{width:390,height:800}});
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'share',{value:async ({url})=>{window.shared=url;}});
  });
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(site+route);
  if (account) await loginAdmin(page,account);
  return page;
}
async function share(page,slot) {
  await page.evaluate(()=>window.shared='');
  await page.locator('[data-action="share-player"][data-id="'+slot+'"]').click();
  await page.waitForFunction(()=>Boolean(window.shared));
  return page.evaluate(()=>window.shared.slice(window.shared.lastIndexOf('/')+1));
}
// Move only the long sequence of preceding turns into position. The last score,
// round transitions, and private invitation changes use ordinary player/admin credentials.
async function seedPriorTurns(game,round) {
  const changes={};
  for(let slot=0;slot<3;slot++) {
    const entries={};
    for(let ordinal=1;ordinal<=(slot===2 ? 12 : 13);ordinal++)
      entries[ordinal]={ordinal,category:ordinal-1,value:0,extra:0,crossed:true};
    changes['games/'+game+'/players/'+slot+'/cards/'+round]=entries;
  }
  const response=await fetch(databaseOrigin+'/.json?ns=demo-yahtzee-default-rtdb&print=silent',{
    method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(changes)
  });
  assert.equal(response.status,204);
}
try {
  const admin=await pageFor('',host);
  await admin.locator('[name=gameName]').fill('Physical readiness');
  await admin.locator('[name=rounds]').fill('2');
  await admin.locator('form[data-action="create"] button[type=submit]').click();
  await admin.locator('form[data-action="add"]').waitFor();
  const id=new URL(admin.url()).hash.split('/')[1];
  const base='/games/'+id, metadata=()=>database(base+'/meta',{account:host});
  for(const [slot,name] of ['Ada','Bo','Chen'].entries()) {
    await admin.locator('[name=playerName]').fill(name);
    await admin.locator('form[data-action="add"] button[type=submit]').click();
    await admin.locator('[data-action="share-player"][data-id="'+slot+'"]').waitFor();
  }
  const original=await share(admin,0);
  const secondHost=await pageFor('#admin/'+id,await adminIdentity());
  assert.ok(await share(secondHost,0)===original,'current private link available in separate admin session');
  await secondHost.reload();
  assert.ok(await share(secondHost,0)===original,'reloading preserves link');
  await secondHost.locator('[data-action="rotate"][data-id="0"]').click();
  await secondHost.getByText('Private link replaced.',{exact:false}).waitFor();
  const seeds=await Promise.all([0,1,2].map(slot=>shareOnSlot(slot)));
  async function shareOnSlot(slot) {
    // Use separate documents to avoid racing the OS-share shim.
    if(slot===0)return share(admin,0);
    const other=await pageFor('#admin/'+id,host);
    try{return await share(other,slot);}finally{await other.close();}
  }
  assert.ok(seeds[0]!==original,'current invitation changed');
  const expired=await identity(original,'signInWithPassword');
  await database(base,{account:expired,denied:true});
  const accounts=await Promise.all(seeds.map(seed=>identity(seed,'signInWithPassword')));
  await database('/physicalInvites/'+id,{account:accounts[0],denied:true});
  await database('/physicalInvites/'+id+'/0',{account:accounts[0],denied:true});
  await database(base+'/players/1/diceSet',{method:'PUT',body:'totoro',account:accounts[0],denied:true});
  await database(base+'/players/0/diceSet',{method:'PUT',body:'totoro',account:accounts[0]});
  await database(base+'/players/0/diceSet',{method:'PUT',body:'invalid',account:accounts[0],denied:true});
  assert.ok(seeds.every(seed=>!JSON.stringify(admin.url()).includes(seed)));
  const publicCard=await database(base,{account:accounts[0]});
  assert.ok(seeds.every(seed=>!JSON.stringify(publicCard).includes(seed)));
  await admin.getByRole('button',{name:'Start game',exact:true}).click();
  const pages=await Promise.all(seeds.map(seed=>pageFor('#play/'+seed)));
  const ready=page=>page.locator('[data-ready-area] button[data-action="ready"]');
  await database(base+'/ready/1/0',{method:'PUT',body:true,account:accounts[0],denied:true});
  async function finishColumn(round) {
    await seedPriorTurns(id,round);
    const last=pages[2];
    await last.getByRole('button',{name:'Enter Chance score',exact:true}).click();
    await last.locator('#physical-points').fill('20');
    await last.getByRole('button',{name:'Confirm 20 points',exact:true}).click();
  }
  await finishColumn(1);
  await Promise.all(pages.map(page=>page.locator('dialog[open] [role=timer]').waitFor()));
  const timed = ready(pages[1]).waitFor().then(()=>Date.now());
  const savedAt = (await database(base+'/players/2/cards/1/13',{account:accounts[2]})).confirmedAt;
  await pages[0].getByRole('button',{name:'Jump to playground'}).click();
  await ready(pages[0]).click();
  await pages[0].getByText('1 of 3 players ready').waitFor();
  await pages[0].reload();
  await pages[0].getByText('1 of 3 players ready').waitFor();
  assert.ok(await ready(pages[0]).isDisabled(),'saved readiness survives reconnect');
  await database(base+'/ready/1/2',{method:'PUT',body:true,account:accounts[1],denied:true});
  await database(base+'/meta',{method:'PUT',body:{...await metadata(),round:2},account:host,denied:true});
  const elapsed = await timed - savedAt;
  assert.ok(elapsed >= 4800 && elapsed < 9000,'automatic return follows the committed five-second deadline');
  for(const page of pages.slice(1))await ready(page).waitFor();
  // The last two players can commit simultaneously, with no admin attached.
  await admin.close(); await secondHost.close();
  await Promise.all(pages.slice(1).map(page=>ready(page).click()));
  await Promise.all(pages.map(page=>page.locator('.physical-board [aria-label="All player scores for round 2"]').waitFor()));
  const records=await database(base+'/ready/1',{account:accounts[0]});
  assert.equal(Object.values(records).filter(Boolean).length,3);
  assert.equal((await metadata()).round,2);
  await finishColumn(2);
  for(const page of pages)await page.getByRole('heading',{name:'Final results'}).waitFor();
  assert.equal((await metadata()).status,'finished');
  assert.equal(await pages[0].locator('[data-ready-area]').count(),0);
  const catalog = await pageFor('',host);
  const row = catalog.locator('[data-game="physical/' + id + '"]');
  await row.locator('[data-action=delete-game]').click();
  await row.waitFor({state:'detached'});
  assert.equal(await database('/physicalInvites/'+id,{account:host}),null,'retired room has no recoverable seeds');
  console.log('PASS Physical cohort: verified admin link recovery and rotation, invite isolation, dice-set ownership, five-second transition, explicit Ready, reconnect, concurrent final acknowledgements, automatic final results.');
} finally {await browser.close();}
