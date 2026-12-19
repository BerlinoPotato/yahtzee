import test from 'node:test';
import assert from 'node:assert/strict';
import {playerInviteHash} from '../client-state.js';

test('Home Screen handoff accepts only player seats on this app',()=>{
  const root='https://example.test/yahtzee/', id='a'.repeat(32), secret='b'.repeat(32);
  for(const hash of ['#play/'+secret,'#pass/play/'+secret,'#pass/online/play/'+id+'/'+secret,'#online/play/'+id+'/'+secret]){
    for(const entry of [root,root+'index.html']){
      assert.equal(playerInviteHash('  '+entry+'?openExternalBrowser=1'+hash+'  ',root),hash);
      assert.equal(playerInviteHash(entry+hash,root+'index.html'),hash);
    }
  }
  for(const url of ['invalid',root,root+'#admin/'+id,root+'#main/'+id,root+'#play/short',
    root.replace('example.test','other.test')+'#play/'+secret,root+'offline.html#play/'+secret,
    root+'#online/admin/'+id+'/'+secret]) assert.equal(playerInviteHash(url,root),null);
});
