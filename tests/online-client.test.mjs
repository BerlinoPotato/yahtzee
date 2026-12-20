import assert from 'node:assert/strict';
import test from 'node:test';
import { readRoute } from '../client-state.js';
import * as onlineViews from '../online-views.js';
import { normalizeOnline, onlineControls, timerText, clockDisplay, recheckAccess, renderOnline, rollWindow } from '../online-views.js';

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

test('a waiting player sees the live table and their own scorecard', () => {
  const game = normalizeOnline({...raw, turn:{...raw.turn,selection:{category:12,value:15,extra:0}}});
  const state = {game,route:{kind:'play',mode:'online',id,secret},role:'player',slot:'1',online:true,
    now:3000,tab:'main',form:{},links:{},notice:'',busy:false};
  const markup = renderOnline(state);
  assert.match(markup,/&lt;img src=x&gt;’s turn<\/h2>/);
  assert.match(renderOnline({...state,slot:'0'}),/Your turn<\/h2>/);
  for (const role of ['main','admin']) {
    assert.match(renderOnline({...state,route:{kind:role},role}),/&lt;img src=x&gt;’s turn<\/h2>/);
  }
  assert.match(markup,/Chance/);
  assert.doesNotMatch(markup,/online-proposal|online-runners|score-hero/);
  assert.match(markup,/data-online-table/);
  for (const slot of ['0','1']) {
    const card = renderOnline({...state,slot});
    assert.match(card,/<details[^>]*data-score-review>/);
    assert.equal((card.match(/class="score-table category-table"/g)||[]).length,1);
    assert.match(card,/>R6<\/th>/);
  }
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
    if (!slot) assert.match(html,/Proposed<\/strong>[^<]*35 upper bonus/);
    if (!slot) assert.match(html,/<strong>62<\/strong>/);
    if (slot) {
      const preview = html.match(/<td class="online-choice selected"[^>]*>(.*?)<\/td>/)[1];
      assert.match(preview,/aria-label="CONFIRM Ones, 1 point \+ 35 upper bonus">CONFIRM<\/button>/);
    }
  }
});

test('the active player previews and confirms in the unused current-round cell only', () => {
  const game = normalizeOnline({...raw,round:2,players:[{...raw.players[0],scores:[{category:0,value:3,round:1,extra:0}]},raw.players[1]],
    turn:{...raw.turn,selection:{category:12,value:15,extra:0}}});
  const s = {game,route:{kind:'play'},...player,now:3000,form:{},links:{},scope:'all'};
  const html = renderOnline(s);
  const row = html.slice(html.indexOf('class="panel physical-board')).match(/<tr><th scope="row"><button [^>]*data-category-help=[^>]*><span class="category">Chance<\/span>.*?<\/tr>/)[0];
  const cells = [...row.matchAll(/<td\b[^>]*>(.*?)<\/td>/g)].map(m=>m[1]);
  assert.match(cells[0],/>CONFIRM<\/button>/);
  assert.match(cells[0],/15 points/);
  assert.match(cells[0],/data-online="confirm"/);
  assert.equal((html.match(/data-online="confirm"/g)||[]).length,1);
  assert.equal((html.match(/<table class="score-table category-table"/g)||[]).length,1);
  assert.doesNotMatch(html,/online-options|data-online="select" data-id="0"/);
  assert.match(html,/class="locked" data-latest-score title="Latest confirmed score"><span class="locked-mark">3<\/span><\/td>/);
  const unselected = renderOnline({...s,game:{...game,turn:{...game.turn,selection:null}}});
  assert.match(unselected,/<td[^>]*data-online-eligible[^>]*><button[^>]*data-online="select" data-id="12"/);
  assert.match(unselected,/<td[^>]*data-choice="11"[^>]*><button[^>]*>0<\/button>/);
  assert.doesNotMatch(unselected,/data-online="confirm"/);
  assert.doesNotMatch(renderOnline({...s,now:1999}),/data-online-eligible/);
  assert.doesNotMatch(renderOnline({...s,rolling:true}),/data-online-eligible/);
  const restricted = renderOnline({...s,game:{...game,players:[{...game.players[0],scores:[{category:11,value:50,extra:0,round:1}]},game.players[1]],
    turn:{...game.turn,selection:null,dice:[2,2,2,2,2]}}});
  assert.equal((restricted.match(/data-online="select"/g)||[]).length,1);
  assert.match(restricted,/data-online="select" data-id="1"/);
  assert.match(restricted,/100 Yahtzee bonus/);
  for (const slot of ['1',null]) {
    const waiting = renderOnline({...s,slot,role:slot ? 'player':'main',route:{kind:slot ? 'play':'main'}});
    assert.doesNotMatch(waiting,/data-online="select"|data-online="confirm"|data-online-eligible/);
  }
});

test('Online hosts choose roll speed at creation only', () => {
  const html = renderOnline({route:{kind:'home'},form:{},links:{}});
  const game = normalizeOnline({...raw,status:'setup',turn:null});
  const admin = renderOnline({route:{kind:'admin'},role:'admin',game,form:{},links:{}});
  for (const view of [html,admin]) {
    assert.match(view,/name="timerSeconds"/);
  }
  assert.match(html,/name="rollDurationMs"[^]*?1000" selected[^]*?2000"[^]*?3000"/);
  assert.doesNotMatch(admin,/name="rollDurationMs"/);
});

test('the renderer receives the published roll window in the device clock even after the event expires', () => {
  const game = normalizeOnline({...raw,settings:{...raw.settings,rollDurationMs:5000},
    turn:{...raw.turn,settlesAt:9000},events:[{type:'roll',turnId:'1:0',at:4000,durationMs:5000}]});
  assert.deepEqual(rollWindow(game,1000),{rollAt:3000,settlesAt:8000,rollMs:5000});
  assert.deepEqual(rollWindow({...game,events:[]},-600),{rollAt:4600,settlesAt:9600,rollMs:5000});
  const historical = normalizeOnline(raw);
  assert.deepEqual(rollWindow(historical,100),{rollAt:1000,settlesAt:1900,rollMs:900});
  assert.deepEqual(rollWindow({...historical,turn:{...raw.turn,rolls:0,settlesAt:0}},100),{rollAt:0,settlesAt:0,rollMs:900});
});

test('Online scoring opens fresh categories each column and previews a cross without a prior-column Joker bonus', () => {
  const history = [{category:0,value:3,round:1,ordinal:1,extra:0},{category:11,value:50,round:1,ordinal:2,extra:0}];
  const current = {category:1,value:0,crossed:true,round:2,ordinal:1,extra:0};
  const game = normalizeOnline({...raw,ruleset:'column13',round:2,players:[{...raw.players[0],scores:[...history,current]},raw.players[1]],
    turn:{...raw.turn,id:'2:2:0',ordinal:2,dice:[6,6,6,6,6],selection:{category:0,value:0,extra:0}}});
  const state = {game,route:{kind:'play'},...player,now:3000,form:{},links:{}};
  const html = renderOnline(state);
  assert.match(html,/Turn 2 of 13/);
  assert.match(html,/1\/13 categories/);
  const selected = html.match(/<td class="online-choice selected"[^>]*>(.*?)<\/td>/)[1];
  assert.match(selected,/Confirm Ones, 0 points/i);
  assert.match(selected,/data-online="confirm"/);
  assert.doesNotMatch(html,/100 Yahtzee bonus|data-online="select" data-id="1"/);
  assert.match(html,/data-online="select" data-id="11"/);
  assert.doesNotMatch(renderOnline({...state,slot:'1'}),/Proposed<\/strong> Ones · Cross out/);
});

test('an authorized MAIN session can view history when the trusted endpoint is disabled', () => {
  const game = normalizeOnline({...raw,status:'finished',turn:null});
  const s = {game,route:{kind:'main'},role:'main',historyOnly:true,online:true,tab:'main',form:{},links:{}};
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
  assert.match(html,/data-score-review/);
});

test('player can review the latest robot cross in Scores during play and on the final result', () => {
  for (const finished of [false,true]) {
    const game = normalizeOnline({...raw,status:finished ? 'finished' : 'playing',turn:finished ? null : raw.turn,
      events:[{seq:5,type:'score-confirmed',turnId:'1:1',slot:'1',score:{category:8,value:0,crossed:true}}]});
    const html = renderOnline({game,route:{kind:'play'},role:'player',slot:'0',online:true,now:3000,form:{},links:{},hadTable:true});
    assert.match(html,/Bo crossed out Full house/i);
    if (finished) assert.ok(html.indexOf('Bo crossed out') > html.indexOf('together-board'));
    else assert.match(html,/<details class="rail-scores">[^]*?Bo crossed out[^]*?<\/details>/);
    assert.equal((html.match(/class="online-last"/g) || []).length,1);
  }
});

test('confirmation dice use the confirmed turn and expire on the server clock', () => {
  const faces = [2,5,4,1,6], event = {id:'ok',type:'score-confirmed',seq:32,at:1500,turnId:'previous'};
  const events = [{type:'roll',seq:31,turnId:'previous',dice:faces},event,
    {type:'roll',seq:34,turnId:'next',dice:[1,1,1,1,1]}];
  assert.deepEqual(onlineViews.confirmationDice(event,events,1800),{faces,until:3000});
  assert.deepEqual(onlineViews.confirmationDice({...event,dice:{...faces}},[],2999),{faces,until:3000});
  assert.equal(onlineViews.confirmationDice(event,events,3000),null);
  assert.equal(onlineViews.confirmationDice(event,events.slice(1),1600),null);
});

test('recent solo scores retain the last locked category for every scoring seat after event history expires', () => {
  const game = normalizeOnline({...raw,solo:true,events:[],players:[
    {...raw.players[0],scores:[{category:0,value:4,round:1},{category:12,value:17,round:2}]},
    {...raw.players[1],robot:true,scores:[{category:8,value:0,round:1,crossed:true}]}
  ]});
  const html = renderOnline({game,route:{kind:'play'},...player,now:3000,form:{},links:{}});
  const recent = html.match(/<details[^>]*><summary>Recent scores<\/summary>(.*?)<\/details>/)?.[1];
  assert.ok(recent);
  assert.match(recent,/&lt;img src=x&gt; locked Chance · 17 points/);
  assert.match(recent,/Bo crossed out Full house · 0 points/i);
  assert.doesNotMatch(recent,/Ones/);
});
test('the completed round podium credits only this round including bonuses and controls continuation by role', () => {
  const game = normalizeOnline({...raw,status:'intermission',round:2,roundPodium:true,ruleset:'column13',turn:null,
    players:[{id:'0',name:'Ada',scores:[{round:1,category:0,value:3},{round:2,category:12,value:22,extra:1}]}]});
  const s = {game,role:'main',route:{kind:'main'}};
  assert.deepEqual(onlineViews.onlineRoundPodium(s).players.map(p=>p.total),[122]);
  assert.equal(onlineViews.onlineRoundPodium(s).canContinue,false);
  assert.equal(onlineViews.onlineRoundPodium({...s,role:'admin',route:{kind:'admin'}}).canContinue,true);
  assert.equal(onlineViews.onlineRoundPodium({...s,role:'player',slot:'0',game:{...game,solo:true}}).canContinue,true);
  assert.equal(onlineViews.onlineRoundPodium({...s,game:{...game,status:'playing'}}),null);
});
test('an automatically advanced solo table can replay the previous round without advancing again', () => {
  const game = normalizeOnline({...raw,solo:true,status:'playing',round:3,ruleset:'column13',
    players:[{id:'0',name:'Beee',scores:[{round:1,category:12,value:20},{round:2,category:12,value:25},{round:3,category:12,value:18}]},
      {id:'1',name:'Monkie',robot:true,scores:[{round:2,category:12,value:17}]}]});
  const state={game,role:'player',slot:'0',route:{kind:'play',solo:true},form:{},links:{},now:3000};
  assert.match(renderOnline(state),/Round 2 results/);
  assert.equal(onlineViews.onlineRoundPodium(state),null);
  const replay=onlineViews.onlineRoundPodium({...state,replayRound:2});
  assert.deepEqual(replay.players.map(p=>p.total),[25,17]);
  assert.equal(replay.canContinue,false);
});

test('automatic readiness is scoped to the connected private human seat and current phase',()=>{
  const game=normalizeOnline({...raw,status:'setup',turn:null});
  const s={...player,game,route:{kind:'play'},autoReadySupported:true,readySupported:true,form:{}};
  const round=onlineViews.automaticReadyRound;
  assert.equal(round(s),0);
  for(const change of [{online:false},{denied:true},{busy:true},{pending:{}},{autoReadySupported:false},
    {route:{kind:'main'}},{route:{kind:'admin'}},{role:'admin'},{slot:'8'},{game:{...game,solo:true}},
    {game:{...game,readySeats:{0:true}}},{game:{...game,players:[{id:'0',robot:true}]}}]){
    assert.equal(round({...s,...change}),null);
  }
  const host={...s,route:{kind:'admin'},role:'admin',links:{}};
  assert.match(renderOnline(host),/class="arrival">Waiting/);
  assert.match(renderOnline({...host,game:{...game,readySeats:{0:true}}}),/class="arrival">Ready/);
  assert.match(renderOnline({...s,game:{...game,readySeats:{0:true}}}),/Ready · Waiting for the host/);
  assert.doesNotMatch(renderOnline({...host,autoReadySupported:false}),/class="arrival"/);
  game.status='intermission';
  assert.equal(round(s),1);
  assert.doesNotMatch(renderOnline(s),/data-online="ready"/);
  assert.match(renderOnline({...s,readyError:1}),/data-online="retry-ready"/);
  assert.match(renderOnline({...s,autoReadySupported:false}),/data-online="ready"/);
  for(const status of ['playing','finished'])assert.equal(round({...s,game:{...game,status}}),null);
});

test('the viewer stays first and the remaining seats follow the fixed circular order',()=>{
  const game=normalizeOnline({...raw,turnOrder:['1','2','0'],players:[...raw.players,{id:'2',name:'Cy',scores:[]}]});
  const render=()=>renderOnline({...player,game,route:{kind:'play'},slot:'2',profiles:true,now:3000});
  for(const active of ['0','1','2']){
    game.turn.slot=active;
    const head=render().match(/class="[^"]*solo-score-table[^"]*"[^]*?<thead>(.*?)<\/thead>/)[1];
    assert.match(head,/Cy<\/th>.*&lt;img src=x&gt;.*Bo/);
    assert.doesNotMatch(head,/\(you\)/);
    assert.deepEqual([...head.matchAll(/data-profile-seat="(\d+)"/g)].map(m=>m[1]),['2']);
  }
});
