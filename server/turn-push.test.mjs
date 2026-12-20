import assert from 'node:assert/strict';
import {test} from 'node:test';
import {eligibleTurn,validSubscription} from './turn-push.mjs';

test('restrict outgoing destinations and subscription key sizes',()=>{
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/demo',keys:{auth:'A'.repeat(22),p256dh:'B'.repeat(87)}};
 assert.ok(validSubscription(sub));
 for(const endpoint of ['http://fcm.googleapis.com/fcm/send/demo','https://localhost/foo','https://fcm.googleapis.com.example.com/x','https://fcm.googleapis.com:8888/x','not a url'])
   assert.ok(!validSubscription({...sub,endpoint}));
 assert.ok(!validSubscription({...sub,keys:{}}));
});

test('virtual delivery requires a live seat and a new unrolled turn',()=>{
 const data={owners:['one','two'],public:{status:'playing',turn:{slot:'0',id:'r1',rolls:0}}};
 const target={uid:'one',mode:'virtual',slot:'0'};
 assert.equal(eligibleTurn(data,target),'r1');
 assert.equal(eligibleTurn(data,{...target,slot:'1'}),null);
 data.public.turn.deadlineAt=Date.now()-1;
 data.public.settings={timeoutPolicy:'admin'};
 assert.equal(eligibleTurn(data,target),null);
 data.public.settings.timeoutPolicy='warning';
 assert.equal(eligibleTurn(data,target),'r1');
 data.public.turn.rolls=1;
 assert.equal(eligibleTurn(data,target),null);
 data.public.turn.rolls=0;
 data.owners[0]='changed';
 assert.equal(eligibleTurn(data,target),null);
});
test('physical handoff follows the committed cards',()=>{
 const data={meta:{ruleset:'column13',round:4,status:'playing'},players:[{cards:{4:{1:{value:0}}}},{}]};
 const target={mode:'physical',slot:'1'};
 assert.equal(eligibleTurn(data,target),'4:1:1');
 data.players[1].cards={4:{1:{value:3}}};
 assert.equal(eligibleTurn(data,target),null);
 assert.equal(eligibleTurn(data,{...target,slot:'0'}),'4:2:0');
 data.meta.status='finished';
 assert.equal(eligibleTurn(data,{...target,slot:'0'}),null);
});
