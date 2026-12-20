import {choiceCells, soloScorecard} from '../views.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {getOneTapScoring, setOneTapScoring} from '../client-state.js';
import {normalizeOnline, renderOnline} from '../online-views.js';

const players = [
  {id:'0', name:'Sam', scores:[{round:1, category:11, value:50}]},
  {id:'1', name:'Pip', robot:true, scores:[{round:2,category:0,value:0,crossed:true}]},
  {id:'2', name:'<Ada>', robot:true, scores:[{round:2,category:0,value:3}]},
  {id:'3', name:'Rex', robot:true, scores:[]}
];
function render(overrides = {}, state = {}) {
  const game = normalizeOnline({solo:true, ruleset:'column13', round:2, max_rounds:3,
    status:'playing', players, settings:{}, turn:{slot:'0',rolls:1,ordinal:1,
      dice:[1,2,3,4,5],settlesAt:1000,selection:{category:12,value:15}}, ...overrides});
  return renderOnline({route:{kind:'play'}, role:'player', slot:'0',game,now:2000,online:true,...state});
}
function grid(html) {
  const table = html.match(/aria-label="Table scorecards[^"]*"><table[^>]*>([\s\S]*?)<\/table>/);
  assert.ok(table, 'a shared scorecard table is available');
  return table[1];
}

test('each seat highlights its latest confirmed turn independently of the current preview', () => {
  const scores = [{round:2, ordinal:2, category:5, value:12}, {round:2, ordinal:1, category:2, value:6}];
  const html = render({players:[{...players[0],scores},players[1]]});
  const table = grid(html);
  assert.equal((table.match(/data-latest-score/g) || []).length,2);
  assert.match(table.match(/class="category">Sixes<.*?<\/tr>/)[0],/data-latest-score/);
  assert.doesNotMatch(table.match(/class="category">Threes<.*?<\/tr>/)[0],/data-latest-score/);
  assert.match(table,/data-cross-out/);
});

test('dice overlay opens for the active connected player including the final hand', () => {
  assert.match(render(),/data-open-dice/);
  assert.doesNotMatch(render({}, {slot:'1'}),/data-open-dice/);
  assert.doesNotMatch(render({}, {online:false}),/data-open-dice/);
  assert.match(render({turn:{slot:'0',rolls:3,dice:[1,2,3,4,5]}}),/data-open-dice/);
});

test('locked upper scores compare with three matching dice, and lower scores have no badge',()=>{
  const values=[1,6,12,0,25,12,27];
  const scores=values.map((value,category)=>({round:2,category,value,crossed:category===3}));
  const table=grid(render({players:[{...players[0],scores}]}));
  const rows=table.match(/<tr><th scope="row"><button [^>]*data-category-help=[^>]*><span class="category">.*?<\/tr>/g);
  for (const [i,delta] of ['-2',null,'+3','-12','+10','-6',null].entries()) {
    if (delta) assert.ok(rows[i].includes('>'+delta+'</span>'), 'difference for category '+i);
    else assert.doesNotMatch(rows[i],/score-delta/);
  }
});

test('solo round compares all players and limits dice choices to the current human column', () => {
  const table = grid(render());
  const headers = table.slice(0,table.indexOf('</thead>'));
  assert.match(headers,/Sam.*Pip.*&lt;Ada&gt;.*Rex/);
  assert.equal((table.match(/class="category"/g) || []).length,13);
  const ones = table.match(/class="category">Ones<.*?<\/tr>/)[0];
  const cells = ones.match(/<td\b.*?<\/td>/g);
  assert.equal(cells.length,4);
  assert.match(cells[0],/data-online="select"/);
  assert.match(cells[1],/aria-label="Crossed"/);
  assert.match(cells[2],/class="locked-mark">3<\/span>/);
  assert.match(cells[3],/class="empty"/);
  assert.equal((table.match(/data-online="confirm"/g) || []).length,1);
  assert.match(table,/Bonus \(63\) \+ 35.*Yahtzee bonus.*Round total.*Running total/);
});

test('past rounds and robot turns stay read-only and multiplayer keeps personal review', () => {
  const past = grid(render({}, {tab:'round-1'}));
  assert.match(past,/title="Latest confirmed score"><span class="locked-mark">50<\/span><\/td>/);
  assert.doesNotMatch(past,/data-online="(?:select|confirm)"/);
  assert.doesNotMatch(grid(render({turn:{slot:'1',rolls:0}})),/data-online="(?:select|confirm)"/);
  const ordinary = render({solo:false});
  assert.match(ordinary,/My scorecard/);
  assert.doesNotMatch(ordinary,/aria-label="Table scorecards/);
});
test('Solo combines past scorecards and its latest podium in one round history control', () => {
  const current = render();
  assert.equal((current.match(/data-round-history/g) || []).length,1);
  assert.equal((current.match(/Round 2 of 3/g) || []).length,1);
  assert.match(current,/Round history<select[^>]*>.*Current scorecard.*Round 1 scorecard.*Round 1 results/s);
  assert.doesNotMatch(current,/Previous round|Next round|data-online="round-results"/);
  const past = render({}, {tab:'round-1'});
  assert.match(past,/<option value="round-1" selected>Round 1 scorecard/);
  assert.doesNotMatch(grid(past),/data-online="confirm"/);
  assert.doesNotMatch(render({round:1}),/data-round-history/);
  assert.match(render({solo:false}),/data-online="round-results"/);
  assert.doesNotMatch(render({solo:false}),/data-round-history/);
});

test('Solo always previews scores while multiplayer honors saved one-tap scoring', () => {
  const previous = getOneTapScoring();
  try {
    setOneTapScoring(true);
    const solo = render();
    assert.ok(solo.includes('aria-label="Preview Ones'), 'Solo describes a score tap as a preview');
    assert.ok(solo.includes('then confirm your choice'));
    assert.ok(render({solo:false}).includes('aria-label="Lock Ones'));
    assert.equal(getOneTapScoring(),true);
  } finally { setOneTapScoring(previous); }
});

test('offline options use category targets, numeric zero and ordinary confirmation', () => {
  const game = {ruleset:'column13'};
  for (const [category,target] of [3,6,9,12,15,18,20,20,25,30,40,50,20].entries()) {
    for (const value of [0,target-1,target]) {
      const cell = choiceCells(game,[],[{category,value}],null,{online:true,offline:true,oneTap:false})(category);
      assert.ok(cell.includes('data-rank="'+(value >= target ? 'met' : 'below')+'"'), 'target for category '+category);
      assert.ok(cell.includes('>'+value+'</button>'));
      assert.doesNotMatch(cell,/highest immediate|Cross out/);
    }
  }
  assert.match(choiceCells(game,[],[{category:4,value:0}],4,{online:true,offline:true})(4),/data-online="confirm".*0 points/);
});

test('offline cards have focusable category help and numeric confirmed zeros even from older saves', () => {
  const player = {id:'0',name:'Sam',scores:[{round:1,category:2,value:0,crossed:true},{round:1,category:3,value:0}]};
  const card = soloScorecard({players:[player],round:1,ruleset:'column13'},player,1,null,false,{offline:true});
  assert.equal((card.match(/data-category-help=/g) || []).length,13);
  assert.equal((card.match(/class="offline-compare-target"/g) || []).length,6);
  assert.equal((card.match(/class="locked crossed"/g) || []).length,2);
  assert.equal((card.match(/class="locked-mark">0</g) || []).length,2);
  assert.doesNotMatch(card,/choice-key|data-compare|aria-label="Crossed"/);
});

test('only the player taking the live turn gets the highlighted column and accessible current heading', () => {
  const players = ['Bee','Pip','Dot','Ace'].map((name,i)=>({id:String(i),name,scores:[]}));
  const game = {players,round:2,ruleset:'column13',turn:{slot:'2'}};
  const card = (round,offline)=>soloScorecard(game,players[0],round,null,false,{offline});
  assert.match(card(2,true), /<col><col><col><col class="rolling-column"><col>/);
  assert.match(card(2,true), /<th scope="col" aria-current="true" title="Dot">/);
  assert.doesNotMatch(card(2,true), /<small>(?:You|Robot)/);
  assert.doesNotMatch(card(1,true), /rolling-column| \u00b7 Rolling/);
  assert.match(card(2,false), /<col class="rolling-column">/);
  game.turn = null;
  assert.doesNotMatch(card(2,true), /rolling-column| \u00b7 Rolling/);
});

test('short landscape repeats the player headings around distinct upper and lower sections', () => {
  const players = ['Bee','Pip','Dot','Ace','Lou','Sam'].map((name,i)=>({id:String(i),name,scores:[]}));
  const card = soloScorecard({players,round:1,turn:{slot:'3'}},players[0],1,null,false,{offline:true,split:true});
  const halves = card.match(/<table[\s\S]*?<\/table>/g);
  assert.equal(halves.length,2);
  assert.equal((halves[0].match(/data-category-help=/g) || []).length,6);
  assert.equal((halves[1].match(/data-category-help=/g) || []).length,7);
  for (const half of halves) {
    assert.equal((half.match(/scope="col"/g) || []).length,7);
    assert.equal((half.match(/aria-current="true"/g) || []).length,1);
  }
});
