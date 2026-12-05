import assert from 'node:assert/strict';
import test from 'node:test';
import { readRoute, gameLibrary } from '../client-state.js';
import { normalizeOnline, onlineControls, timerText, clockDisplay, recheckAccess, renderOnline } from '../online-views.js';

const id = '12'.repeat(16), secret = '34'.repeat(16);
const raw = {
  id, name:'Friday', max_rounds:6, round:1, status:'playing', version:3,
  settings:{timerSeconds:60, timeoutPolicy:'warning'}, turnOrder:['0','1'],
  players:[{id:'0',name:'<img src=x>',scores:[]},{id:'1',name:'Bo',scores:[]}],
  turn:{id:'1:0',slot:'0',nextSlot:'1',rolls:1,dice:[1,2,3,4,5],held:[false,false,false,false,false],
    startedAt:1000, deadlineAt:61000, settlesAt:2000}, events:[]
};
const player = {role:'player',slot:'0',online:true,busy:false,rolling:false};

test('Online hash routes keep public and private capabilities distinct', () => {
  assert.deepEqual(readRoute('#online'), {kind:'home',mode:'online'});
  assert.deepEqual(readRoute('#online/main/'+id), {kind:'main',id,mode:'online'});
  assert.deepEqual(readRoute('#online/play/'+id+'/'+secret), {kind:'play',id,secret,mode:'online'});
  assert.deepEqual(readRoute('#online/admin/'+id+'/'+secret), {kind:'admin',id,secret,mode:'online'});
  assert.deepEqual(readRoute('#online/main/'+id+'/'+secret), {kind:'invalid'});
  assert.deepEqual(readRoute('#online/play/'+secret), {kind:'invalid'});
});

test('historical MAIN links preserve game mode and retain only public fields', () => {
  const map = new Map(), storage = {getItem:k=>map.get(k) ?? null,setItem:(k,v)=>map.set(k,v)};
  const games = gameLibrary(storage);
  games.visit(id,'Friday',secret,'online');
  assert.deepEqual(gameLibrary(storage).recent(),[{id,name:'Friday',mode:'online',admin:false}]);
  assert.ok(!JSON.stringify([...map]).includes(secret));
});

test('only the active player may roll, hold or score after the authoritative roll has settled', () => {
  const game = normalizeOnline(raw);
  for (const other of [{role:'main'}, {role:'admin'}, {role:'player',slot:'1'}, {...player,busy:true}, {...player,online:false}]) {
    const controls = onlineControls(game,other,3000);
    assert.equal(controls.roll || controls.hold || controls.score, false);
  }
  assert.equal(onlineControls(game,player,1500).score,false);
  assert.equal(onlineControls(game,player,3000).score,true);
  assert.equal(onlineControls({...game,turn:{...game.turn,rolls:3}},player,3000).roll,false);
  assert.equal(onlineControls({...game,turn:{...game.turn,held:Array(5).fill(true)}},player,3000).roll,false);
  assert.equal(onlineControls({...game,turn:{...game.turn,rolls:0}},player,3000).score,false);
  assert.equal(onlineControls(game,player,65000).score,true);
  assert.equal(onlineControls({...game,settings:{...game.settings,timeoutPolicy:'admin'}},player,65000).score,false);
});

test('authoritative deadline is stable across rerolls and expires at zero', () => {
  assert.equal(timerText(61000,1000),'1:00');
  assert.equal(timerText(61000,60001),'0:01');
  assert.equal(timerText(61000,62000),'0:00');
  assert.equal(timerText(null,1000),'Unlimited');
  for (const deadlineAt of [0,null]) {
    assert.deepEqual(clockDisplay({startedAt:0,deadlineAt},62000),{label:'Turn time',text:'Unlimited',warn:false,progress:null});
  }
});

test('private play rechecks its role after rotation and any lost event interval', () => {
  const first = {seq:9,type:'hold'}, rotated = {seq:10,type:'link-rotated',slot:'0'};
  assert.equal(recheckAccess([first,rotated],8,'0'),true);
  assert.equal(recheckAccess([first,rotated],8,'1'),false);
  assert.equal(recheckAccess([first],6,'0'),true);
  assert.equal(recheckAccess([],6,'0'),true);
});

test('a live final snapshot retains its original table for the winner cue and displays the tied score', () => {
  const game = normalizeOnline({...raw,status:'finished',turn:null});
  const state = {game,route:{kind:'main',mode:'online',id},role:'main',form:{},links:{},now:62000,tab:'main'};
  assert.match(renderOnline({...state,hadTable:true}),/data-online-table/);
  assert.match(renderOnline(state),/Tie:/);
  assert.doesNotMatch(renderOnline(state),/data-online-table/);
});

test('a waiting player sees the proposal, confirmed history and the live table without scoring controls', () => {
  const game = normalizeOnline({...raw, turn:{...raw.turn,selection:{category:12,value:15,extra:0}}});
  const state = {game,route:{kind:'play',mode:'online',id,secret},role:'player',slot:'1',online:true,
    now:3000,tab:'main',form:{},links:{},notice:'',busy:false};
  const markup = renderOnline(state);
  assert.match(markup,/Watching/);
  assert.match(markup,/Chance/);
  assert.match(markup,/15/);
  assert.match(markup,/data-online-table/);
  assert.doesNotMatch(markup,/data-online="confirm"/);
  assert.doesNotMatch(markup,/<img src=x>|34343434343434343434/);
});

test('crossing 63 previews a new upper bonus for active player and spectators without awarding it yet', () => {
  const scores = [6,9,12,5,30].map((value,i)=>({round:i+1,category:i+1,value,extra:0}));
  const game = normalizeOnline({...raw,round:6,players:[{...raw.players[0],scores},raw.players[1]],
    turn:{...raw.turn,selection:{category:0,value:1,extra:0}}});
  for (const [role,slot] of [['player','0'],['main',null]]) {
    const s = {game,route:{kind:role === 'player' ? 'play' : 'main'},role,slot,online:true,now:3000,tab:'main',form:{},links:{}};
    const html = renderOnline(s);
    assert.match(html,/Proposed<\/strong>[^<]*35 upper bonus/);
    assert.match(html,/<strong>62<\/strong>/);
    if (slot) assert.match(html,/Ones<\/span><strong>1 pts \+ 35 upper bonus/);
  }
});

test('a disabled trusted endpoint leaves public MAIN history viewable', () => {
  const game = normalizeOnline({...raw,status:'finished',turn:null});
  const s = {game,route:{kind:'main'},role:'main',publicOnly:true,online:true,tab:'main',form:{},links:{}};
  const html = renderOnline(s);
  assert.match(html,/Final score/);
  assert.doesNotMatch(html,/data-online="(?:confirm|select|start)"/);
  assert.match(renderOnline({...s,game:normalizeOnline(raw)}),/game server is unavailable/);
});

test('after automatic progression the new turn still shows the previous locked score and awarded bonus', () => {
  const game = normalizeOnline({...raw,turn:{...raw.turn,id:'2:1',slot:'1'},events:[
    {seq:1,type:'score-confirmed',turnId:'1:0',slot:'0',score:{round:1,category:5,value:18,extra:0}},
    {seq:2,type:'bonus-awarded',turnId:'1:0',slot:'0',bonus:35,bonusType:'upper'}
  ]});
  const html = renderOnline({game,route:{kind:'play'},role:'player',slot:'0',online:true,tab:'main',now:3000,form:{},links:{}});
  assert.match(html,/locked Sixes · 18 points/);
  assert.match(html,/\+35 upper bonus/);
  assert.match(html,/category-progress/);
});
