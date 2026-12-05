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
  assert.doesNotMatch(html, /<(img|svg)\b|route-secret|player-secret|stored-token|share-admin|share-player|data-action="score"/);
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
  assert.match(html, /<td class="locked" title="Confirmed score">0<\/td>/);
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
