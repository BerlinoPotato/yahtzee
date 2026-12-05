import test from 'node:test';
import assert from 'node:assert/strict';
import {avatarMarkup,profileEditor,profileChanges} from '../profile.js';

test('profile editor escapes names, accepts only local JPEG thumbnails and lets users remove a picture',async()=>{
  const player={id:'1',name:'<Pip>',avatar:'https://example.com/pixel'};
  assert.equal(avatarMarkup(player),'');
  const html=profileEditor([player]);
  assert.match(html,/data-profile-slot="1"/);
  assert.match(html,/&lt;Pip&gt;/);
  assert.ok(!html.includes('example.com'));
  const form={dataset:{profileSlot:'1'},elements:{profileName:{value:' Wanda '},profilePicture:{files:[]},removePicture:{checked:true}}};
  assert.deepEqual(await profileChanges(form,player),{slot:'1',name:'Wanda',avatar:null});
});
