import test from 'node:test';
import assert from 'node:assert/strict';
import { readRoute, requiresAdmin } from '../client-state.js';
import { renderOnline, normalizeOnline } from '../online-views.js';
import { loginView } from '../views.js';

const id = 'ab'.repeat(16);
test('solo entry, signed-in play and admin invitations use distinct routes', () => {
  assert.deepEqual(readRoute('#solo'), {kind:'home', mode:'online', solo:true});
  assert.deepEqual(readRoute('#solo/'+id), {kind:'play', mode:'online', solo:true,id});
  assert.deepEqual(readRoute('#online/solo-invite'), {kind:'home', mode:'online', inviteSolo:true});
  assert.equal(requiresAdmin(readRoute('#solo')),false);
  assert.equal(requiresAdmin(readRoute('#online/solo-invite')),true);
  assert.equal(readRoute('#solo/'+id+'/extra').kind,'invalid');
});
test('solo sign-in and creation offer an independent player entry', () => {
  assert.doesNotMatch(loginView('signed-out','',false,false,false),/href="#solo"/);
  assert.match(loginView('signed-out','',false,false,true),/href="#solo"/);
  assert.match(loginView('denied','',false,true),/solo access/i);
  for (const route of [{kind:'home',solo:true},{kind:'home',inviteSolo:true}]) {
    const html = renderOnline({route,form:{rounds:1},busy:false});
    assert.match(html,/data-online-form="create-solo"/);
    assert.match(html,/name="robotCount"/);
    assert.doesNotMatch(html,/Roll duration|name="rollDurationMs"/);
    assert.doesNotMatch(html,/data-online-form="create"/);
  }
});
test('solo players see robot scores and choices while watching, and can start another game', () => {
  const game = normalizeOnline({id,solo:true,round:1,max_rounds:1,name:'Solo',status:'playing',players:[
    {id:'0',name:'You'},{id:'1',name:'Ada',robot:true}],turnOrder:['0','1'],
    turn:{slot:'1',rolls:1,dice:[1,2,3,4,5],selection:{category:12,value:15}},settings:{}});
  const state = {route:{kind:'play',solo:true},slot:'0',role:'player',game,form:{},links:{},now:3000};
  const html = renderOnline(state);
  assert.match(html,/Ada’s turn<\/h2>/);
  assert.match(html,/Robot/);
  assert.match(html,/Proposed/);
  assert.match(html,/href="#solo"/);
  assert.doesNotMatch(html,/data-online="confirm"/);
  const final = renderOnline({...state,game:{...game,status:'finished',turn:null}});
  assert.match(final,/Ada/);
  const admin = renderOnline({...state,route:{kind:'admin'},role:'admin'});
  assert.doesNotMatch(admin,/data-online="rotate" data-id="1"/);
});
