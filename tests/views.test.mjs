import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const viewsPath = new URL('../views.js', import.meta.url);
const views = existsSync(viewsPath) ? await import(viewsPath) : {};

function render(overrides) {
  assert.equal(typeof views.render, 'function', 'A route renderer is available');
  return views.render({
    route: { kind: 'main' },
    form: { rounds: '13' },
    draft: { category: '', value: '', extra: false },
    recent: [],
    links: {},
    connection: 'Live',
    tab: 'main',
    scope: 'all',
    ...overrides,
  });
}

const game = {
  id: 'game-id',
  name: 'Thursday dice',
  max_rounds: 13,
  round: 13,
  status: 'finished',
};
const alex = { id: 'alex', name: 'Alex', scores: [] };
const sam = { id: 'sam', name: 'Sam', scores: [] };
const score = (category, value, round, extra = 0) => ({
  player_id: alex.id, category, value, round, extra,
});

test('the Pages entry loads the controller without sending private links as referrers', () => {
  const entry = new URL('../index.html', import.meta.url);
  assert.ok(existsSync(entry), 'Pages has a root entry');
  const html = readFileSync(entry, 'utf8');
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<script type="module" src="\.\/app\.js"><\/script>/);
  assert.match(html, /<main id="app"/);
});

test('MAIN escapes user-entered text and excludes private tokens and controls', () => {
  const html = render({
    route: { kind: 'main', secret: 'route-secret' },
    data: {
      game: { ...game, name: '<img src=x onerror=alert(1)>' },
      players: [{ ...alex, name: '<svg onload=alert(1)>', secret: 'player-secret' }, sam],
    },
    links: { alex: 'stored-token' },
  });
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;svg onload=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img\b|<[^>]+\son(?:load|error)\s*=|route-secret|player-secret|stored-token|share-admin|share-player|data-action="score"/i);
});

test('summary, public player detail and private scores show the same bonus-adjusted totals', () => {
  const roundValues = [5, 6, 9, 16, 10, 18, 20, 25, 25, 30, 40, 50, 20];
  for (const [withExtras, expected] of [[false, 309], [true, 509]]) {
    const scores = roundValues.map((value, category) => {
      const round = category === 11 ? 1 : category < 11 ? category + 2 : 13;
      return score(category, value, round, Number(withExtras && [12, 10].includes(category)));
    });
    const player = { ...alex, scores };
    const data = { game, players: [player, sam] };
    for (const html of [
      render({ data }),
      render({ data, tab: player.id }),
      render({ data: { game, player }, route: { kind: 'play' } }),
    ]) {
      assert.match(html, new RegExp(`<output aria-label="Final score"[^>]*>${expected}</output>`));
    }
  }
});

test('upper subtotals 62, 63 and 64 award the bonus at the threshold', () => {
  for (const [ones, subtotal, bonus, total] of [[3, 62, 0, 62], [4, 63, 35, 98], [5, 64, 35, 99]]) {
    const scores = [ones, 6, 9, 16, 10, 18].map((value, category) => score(category, value, category + 1));
    const html = render({ data: { game, players: [{ ...alex, scores }, sam] }, tab: alex.id });
    assert.ok(html.includes('Upper ' + subtotal + '/63 · +' + bonus + ' bonus'));
    assert.ok(new RegExp('<output aria-label="Final score"[^>]*>' + total + '</output>').test(html));
  }
});

test('a completed tie gives both players first place and names both winners', () => {
  const players = [
    { ...alex, scores: [score(0, 5, 1)] },
    { ...sam, scores: [{ ...score(0, 5, 1), player_id: sam.id }] },
  ];
  const html = render({ data: { game, players } });
  assert.match(html, /Tie: Alex and Sam/);
  assert.equal([...html.matchAll(/aria-label="Rank 1"/g)].length, 2);
});

test('a six-round card shows dice examples and leaves unused rows empty', () => {
  const player = { ...alex, scores: [score(0, 0, 1)] };
  const html = render({
    data: { game: { ...game, max_rounds: 6, round: 6 }, players: [player, sam] },
    tab: player.id,
  });
  assert.match(html, /<th scope="col"[^>]*>R6<\/th>/);
  assert.doesNotMatch(html, /<th scope="col"[^>]*>R7<\/th>/);
  assert.match(html, /class="locked-mark">0<\/span><span class="score-delta below"[^>]*>-3<\/span>/);
  assert.match(html, /<td class="empty">–<\/td>/u);
  assert.equal([...html.matchAll(/aria-label="Example dice /g)].length, 13);
});

test('private scoring keeps draft zero, shows eligible bonus, and locks confirmed rounds', () => {
  const currentGame = { ...game, round: 2, status: 'playing' };
  const player = { ...alex, scores: [score(11, 50, 1)] };
  const options = {
    route: { kind: 'play' },
    data: { game: currentGame, player },
    draft: { category: '0', value: '0', extra: true },
    scope: 'current',
  };
  const html = render(options);
  assert.match(html, /data-action="score"/);
  assert.match(html, /name="value" data-category="0" [^>]*value="0"/);
  assert.doesNotMatch(html, /name="value" data-category="11"/);
  assert.match(html, /name="extra"[^>]*checked/);
  assert.doesNotMatch(html, /<th scope="col"[^>]*>R1<\/th>/);
  const scratched = { ...player, scores: [score(11, 0, 1)] };
  assert.doesNotMatch(render({ ...options, data: { game: currentGame, player: scratched } }), /name="extra"/);
  const confirmed = { ...player, scores: [...player.scores, score(0, 0, 2)] };
  assert.doesNotMatch(render({ ...options, data: { game: currentGame, player: confirmed } }), /data-action="score"/);
});

test('a cached scorecard offers a retry during a connection problem', () => {
  const html = render({
    route: { kind: 'play' },
    data: { game, player: alex },
    connection: 'Reconnecting',
  });
  assert.match(html, /role="status">Reconnecting<\/p>/);
  assert.ok(/data-action="retry">Retry<\/button>/.test(html), 'Retry is available');
  assert.ok(html.includes('aria-label="Final score"'), 'The last fetched score stays visible');
});

test('an uncertain submission offers to check the saved score', () => {
  const html = render({
    route: { kind: 'play' },
    data: { game: { ...game, status: 'playing', round: 1 }, player: alex },
    pendingScore: { request: { round: 1, category: 0, value: 5, extra: 0 } },
  });
  assert.ok(/<button class="primary" type="submit">Check saved score<\/button>/.test(html),
    'Uncertain state offers a check even when the draft is blank');
});

test('a closed share sheet offers an explicit copy action without rendering link capabilities', () => {
  const html = render({
    route: { kind: 'admin', secret: 'host-capability' },
    data: { game, players: [alex, sam] },
    copyLink: { action: 'share-player', playerId: alex.id },
    links: { alex: 'player-capability' },
  });
  assert.ok(/data-action="copy-link">Copy link<\/button>/.test(html));
  assert.ok(!html.includes('host-capability') && !html.includes('player-capability'));
});

test('admin must wait for all names and scores before advancing', () => {
  const options = {
    route: { kind: 'admin' },
    data: { game: { ...game, status: 'setup' }, players: [alex, { ...sam, name: '' }] },
  };
  assert.match(render(options), /<button[^>]* disabled>Start game<\/button>/);
  options.data.players[1] = sam;
  assert.doesNotMatch(render(options), /<button[^>]* disabled>Start game<\/button>/);
  options.data.game.status = 'playing';
  assert.match(render(options), /<button[^>]* disabled>Finish game<\/button>/);
  options.data.players = [alex, sam].map(p => ({ ...p, scores: [{ ...score(0, 0, 13), player_id: p.id }] }));
  assert.doesNotMatch(render(options), /<button[^>]* disabled>Finish game<\/button>/);
});

const columnGame = {...game,round:2,status:'playing',ruleset:'column13',activeSlot:alex.id,ordinal:2};
const card = [3,6,9,12,15,18,18,0,25,30,40,50,20].map((value,category)=>({
  ...score(category,value,1),ordinal:category+1,...(!value && {crossed:true})
}));

test('a fifty-round Physical scorecard includes every round and all fifty upper bonuses', () => {
  const game = {...columnGame, round:50, max_rounds:50, status:'finished'};
  const scores = Array.from({length:50}, (_, index) =>
    card.map(entry => ({...entry, round:index+1}))).flat();
  const html = render({data:{game, players:[{...alex, scores},sam]}, tab:alex.id});
  assert.equal([...html.matchAll(/scope="col"[^>]*>R\d+<\/th>/g)].length, 50);
  assert.match(html, />R50<\/th>/);
  assert.match(html, /<output aria-label="Final score"[^>]*>14050<\/output>/);
});

test('column scorecards show repeated categories, crossed boxes, round bonuses and a cumulative game total', () => {
  const player = {...alex,scores:[...card,{...score(0,1,2),ordinal:1}]};
  const data = {game:columnGame,players:[player,sam]};
  const detail = render({data,tab:alex.id});
  const firstRow = detail.match(/<span class="category">Ones<\/span>.*?<\/tr>/)[0];
  assert.match(firstRow,/class="locked-mark">3<\/span><\/td><td [^>]*data-latest-score[^>]*>.*?class="locked-mark">1<\/span><span class="score-delta below"[^>]*>-2<\/span>/);
  assert.match(firstRow,/<td>4<\/td><\/tr>/);
  assert.match(detail,/aria-label="Crossed"[^>]*>×/);
  assert.match(detail,/Round 2[^<]*1\/13/);
  assert.match(detail,/Upper 1\/63 · \+0 bonus/);
  assert.match(detail,/<output aria-label="Current score"[^>]*>282<\/output>/);
  assert.match(render({data}),/<td class="locked">281<\/td><td class="locked">1<\/td>/);
  assert.match(render({data}),/Turn 2 of 13 · Alex to play/);
});

test('Physical alternates players, allows repeated categories next round, and waits for 13 confirmations before advance', () => {
  const player = {...alex,scores:[...card,{...score(1,0,2),crossed:true,ordinal:1}]};
  const options = {route:{kind:'play'},data:{game:columnGame,player},scope:'current'};
  const html = render(options);
  assert.match(html,/data-action="score"/);
  assert.match(html,/Turn 2 of 13/);
  assert.match(html,/name="value" data-category="0"/);
  assert.doesNotMatch(html,/name="value" data-category="1"|name="extra"/);
  const other = {...columnGame,activeSlot:sam.id};
  assert.doesNotMatch(render({...options,data:{game:other,player}}),/data-action="score"/);
  assert.match(render({...options,data:{game:other,player}}),/Waiting for your turn/);
  const admin = data=>render({route:{kind:'admin'},data:{game:columnGame,players:data}});
  const full = {...sam,scores:card.map(s=>({...s,round:2}))};
  assert.match(admin([player,full]),/Turn 2 of 13 · Alex to play/);
  assert.match(admin([player,full]),/disabled>Open round 3/);
  assert.doesNotMatch(admin([{...full,id:alex.id},full]),/disabled>Open round 3/);
});

test('calculated Physical choices rank immediate bonuses, show ties, and confirm in the same square', () => {
  const game = {...columnGame,round:1,ordinal:6};
  const diceScores = [6,9,12,5,30].map((v,i)=>score(i+1,v,1));
  const s = {route:{kind:'play'},scope:'current',data:{game,player:{...alex,scores:diceScores}},draft:{category:'',value:'',faces:'11223'}};
  const html = render(s);
  assert.match(html,/class="team-menu".*?aria-label="Game menu".*?data-one-tap-scoring/);
  assert.doesNotMatch(html,/lock it in 3 seconds/);
  assert.doesNotMatch(render({route:{kind:'main'},data:{game,players:[alex]}}),/data-one-tap-scoring/);
  assert.match(html,/>R6<\/th>/);
  const cell = (markup,n) => markup.match(new RegExp('<td[^>]*data-choice="'+n+'"[^>]*>(.*?)</td>'))?.[0];
  assert.match(cell(html,0),/data-rank="best"/);
  assert.match(cell(html,0),/35 upper bonus/);
  assert.match(cell(html,12),/data-rank="positive"/);
  assert.match(cell(html,11),/data-rank="cross".*?×/);
  assert.doesNotMatch(html,/name="assisted"|class="score-actions"/);
  const selected = render({...s,draft:{...s.draft,category:'0',value:'2'}});
  assert.match(cell(selected,0),/><button type="submit"[^>]*>CONFIRM<\/button><\/td>/);
  const pending = render({...s,draft:{...s.draft,category:'0',value:'2'},pendingScore:{request:{}}});
  assert.match(cell(pending,12),/button[^>]* disabled/);
  assert.match(cell(pending,0),/aria-label="Check saved score[^"]*">CHECK<\/button>/);
  const options = render({...s,data:{game,player:alex},draft:{...s.draft,faces:'22223'}});
  for (const category of [6,7,12]) assert.match(cell(options,category),/data-rank="best"/);
});

test('existing Physical players get a boarding pass without rotating private links',()=>{
  const html=render({route:{kind:'admin'},links:{alex:true},data:{
    game:{...game,status:'playing',ruleset:'column13',round:1},players:[alex,sam],readySupported:true
  }});
  const invitations=html.match(/<button [^>]*data-action="issue-code"[^>]*>[^<]+<\/button>/g);
  assert.equal(invitations.length,1);
  assert.match(invitations[0],/data-rounds="13"/);
  assert.match(invitations[0],/class="primary">Invite badge/);
  assert.equal((html.match(/Generate new link/g)||[]).length,2);
  assert.ok(html.includes('Share player link'));
});
