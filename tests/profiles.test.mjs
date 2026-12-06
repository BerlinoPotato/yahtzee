import test from 'node:test';
import assert from 'node:assert/strict';
import {avatarMarkup,profileEditor,profileChanges} from '../profile.js';

test('a whole roster shares one save action',()=>{
  const html=profileEditor([{id:'0',name:'A'},{id:'1',name:'B'}]);
  assert.equal((html.match(/type="submit"/g)||[]).length,1);
  assert.match(html,/Save all changes/);
});

test('profiles offer eighteen dice sets and submit only the changed set',async()=>{
  const player={id:'0',name:'A',diceSet:'navy'};
  const html=profileEditor([player]);
  assert.equal((html.match(/type="radio" name="diceSet"/g)||[]).length,18);
  assert.equal((html.match(/class="dice-set-icon"/g)||[]).length,18);
  assert.match(html,/value="navy" checked/);
  const oldRules = profileEditor([player],{diceSetsEnabled:false});
  assert.doesNotMatch(oldRules,/name="diceSet"/);
  assert.match(oldRules,/name="profilePicture"/);
  const form={dataset:{profileSlot:'0'},elements:{profileName:{value:'A'},profilePicture:{files:[]},diceSet:{value:'egg'}}};
  assert.deepEqual(await profileChanges(form,player),{slot:'0',diceSet:'egg'});
});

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
