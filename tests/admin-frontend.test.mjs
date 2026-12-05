import test from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../client-state.js';
import * as views from '../views.js';

const id = 'ab'.repeat(16);
const token = '12'.repeat(16);
test('all account routes require an admin, while both private player routes work without one', () => {
  for (const hash of ['', '#online', '#admin/'+id, '#admin/'+id+'/'+token, '#main/'+id,
    '#online/admin/'+id, '#online/admin/'+id+'/'+token, '#online/main/'+id]) {
    const route = client.readRoute(hash);
    assert.notEqual(route.kind, 'invalid', hash);
    assert.equal(client.requiresAdmin(route), true, hash);
  }
  for (const hash of ['#play/'+token,'#online/play/'+id+'/'+token]) {
    assert.equal(client.requiresAdmin(client.readRoute(hash)),false);
  }
});

test('catalog renders escaped game names, both routes and immediate deletion for every age', () => {
  const now = 350000000;
  const html = views.gameCatalog([
    {id, mode:'physical', name:'<old>', createdAt:now-259200001},
    {id, mode:'online', name:'new', createdAt:now-259200000},
    {id:'cd'.repeat(16), mode:'physical', name:'undated', createdAt:null}
  ]);
  assert.match(html,/&lt;old&gt;/);
  assert.doesNotMatch(html,/<old>/);
  assert.ok(html.includes('#admin/'+id) && html.includes('#online/main/'+id));
  const rows = html.split('<li ').slice(1);
  assert.doesNotMatch(rows[0],/disabled/);
  assert.doesNotMatch(rows[1],/disabled/);
  assert.doesNotMatch(rows[2],/disabled/);
});
test('only the local test sign-in screen offers an emulator email field', () => {
  assert.match(views.loginView('signed-out','',true),/name="emulatorEmail"/);
  assert.doesNotMatch(views.loginView('signed-out'),/name="emulatorEmail"/);
  assert.match(views.loginView('signed-out'),/Sign in with Google/);
});
