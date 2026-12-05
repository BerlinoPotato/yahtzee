import {scoreOptions, scoreTotals as totals} from './js/dice-scoring.mjs';

export const CATEGORIES = [
  { label: 'Ones', dice: [1], rule: 'Sum of ones', max: 5 },
  { label: 'Twos', dice: [2], rule: 'Sum of twos', max: 10 },
  { label: 'Threes', dice: [3], rule: 'Sum of threes', max: 15 },
  { label: 'Fours', dice: [4], rule: 'Sum of fours', max: 20 },
  { label: 'Fives', dice: [5], rule: 'Sum of fives', max: 25 },
  { label: 'Sixes', dice: [6], rule: 'Sum of sixes', max: 30 },
  { label: '3 of a kind', dice: [4, 4, 4], rule: 'Sum of all dice', max: 30 },
  { label: '4 of a kind', dice: [5, 5, 5, 5], rule: 'Sum of all dice', max: 30 },
  { label: 'Full house', dice: [2, 2, 3, 3, 3], rule: '25 points', max: 25 },
  { label: 'Small straight', dice: [1, 2, 3, 4], rule: '30 points', max: 30 },
  { label: 'Large straight', dice: [2, 3, 4, 5, 6], rule: '40 points', max: 40 },
  { label: 'Yahtzee', dice: [6, 6, 6, 6, 6], rule: '50 points', max: 50 },
  { label: 'Chance', dice: [1, 3, 4, 5, 6], rule: 'Sum of all dice', max: 30 },
];

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const nameList = new Intl.ListFormat('en');
const emptyCell = '<td class="empty">–</td>';

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ENTITIES[character]);
}

function dice(faces, decorative = false) {
  const pips = faces.map(face => {
    const classes = Array.from({ length: 9 }, (_, i) => PIPS[face].includes(i) ? 'pip' : 'blank');
    return '<span class="die">' + classes.map(name => '<span class="' + name + '"></span>').join('') + '</span>';
  }).join('');
  const label = decorative ? 'aria-hidden="true"' : 'role="img" aria-label="Example dice ' + faces.join(', ') + '"';
  return '<span class="dice" ' + label + '>' + pips + '</span>';
}

function mainLink(id) {
  return '#main/' + encodeURIComponent(id);
}

function playerName(player, index) {
  return player.name || (index === undefined ? 'Player' : 'Player ' + (index + 1));
}

function roundColumns(game, scope = 'all') {
  return scope === 'current'
    ? [Number(game.round)]
    : Array.from({ length: game.max_rounds }, (_, i) => i + 1);
}

function roundHeading(game, round) {
  const current = game.status === 'playing' && game.round === round;
  return '<th scope="col"' + (current ? ' class="current" aria-current="step"' : '') + '>R' + round + '</th>';
}



function scoreOutput(game, total) {
  const label = game.status === 'finished' ? 'Final score' : 'Current score';
  return '<span class="score-label">' + label + '</span><output aria-label="' + label + '" class="big">' + total + '</output>';
}

function roundLabel(game) {
  if (game.status === 'setup') return 'Game setup';
  if (game.status === 'finished') return 'Game complete';
  return 'Round ' + game.round + ' of ' + game.max_rounds;
}

function masthead(title, role) {
  return '<header class="masthead"><div>' +
    (role ? '<a class="brand" href="#">Yahtzee Live</a><span class="view-label">' + role + '</span>' : '') +
    '<h1>' + escape(title) + '</h1></div>' + dice([3, 5, 6], true) + '</header>';
}

function feedback(model) {
  const { connection } = model;
  const connectionClass = connection === 'Live' ? ' live' : connection === 'Offline' ? ' offline' : '';
  const retry = model.data && ['Offline', 'Reconnecting'].includes(connection) ? button('Retry', 'retry', { disabled: model.busy }) : '';
  return '<div class="feedback">' +
    (connection && connection !== 'Local' ? '<p class="connection' + connectionClass + '" role="status">' + escape(connection) + '</p>' : '') +
    (model.notice ? '<p class="notice" role="status">' + escape(model.notice) + '</p>' : '') +
    retry + (model.copyLink ? button('Copy link', 'copy-link', { disabled: model.busy }) : '') + '</div>';
}

function button(label, action, { id, pressed, disabled = false, primary = false } = {}) {
  return '<button type="button" data-action="' + action + '"' +
    (id !== undefined ? ' data-id="' + escape(id) + '"' : '') +
    (pressed !== undefined ? ' aria-pressed="' + pressed + '"' : '') +
    (primary ? ' class="primary"' : '') +
    (disabled ? ' disabled' : '') + '>' + escape(label) + '</button>';
}

function scrollTable(label, markup, type = '') {
  return '<div class="score-scroll" tabindex="0" role="region" aria-label="' + label + '"><table class="score-table ' +
    type + '">' + markup + '</table></div>';
}

export function modeMenu(online, enabled) {
  return '<nav class="mode-menu" aria-label="Game mode"><a class="button" href="#"' +
    (!online ? ' aria-current="page"' : '') + '>Physical dice</a>' +
    (enabled ? '<a class="button" href="#online"' + (online ? ' aria-current="page"' : '') + '>Online dice</a>' :
      '<button type="button" disabled title="Online play is unavailable on this site">Online dice</button>') + '</nav>';
}

function home(model) {
  const lengths = [[13, 'Classic'], [10, 'Casual'], [6, 'Quick']];
  const choices = lengths.map(([count, label]) => '<option value="' + count + '"' +
    (Number(model.form.rounds) === count ? ' selected' : '') + '>' + count + ' rounds · ' + label + '</option>').join('');
  const recent = model.recent.map(game => '<li><strong>' + escape(game.name) + '</strong><div class="controls">' +
    '<a class="button" href="' + (game.mode === 'online' ? '#online/main/' + game.id : mainLink(game.id)) + '">View MAIN</a>' +
    (game.admin ? button('Open admin', 'open-admin', { id: (game.mode === 'online' ? 'online/' : '') + game.id, disabled: model.busy }) : '') + '</div></li>').join('');
  return masthead('Yahtzee Live') + feedback(model) +
    '<section class="panel"><h2>Create a game</h2>' + modeMenu(false,model.onlineEnabled) + '<form data-action="create"><div class="form-grid">' +
    '<label>Game name<input name="gameName" maxlength="60" required value="' + escape(model.form.gameName) + '"></label>' +
    '<label>Game length<select name="rounds">' + choices + '</select></label></div>' +
    '<p class="note">Play with physical dice. Short games leave some categories unused.</p>' +
    '<button class="primary" type="submit"' + (model.busy ? ' disabled' : '') + '>Create game</button></form></section>' +
    (recent ? '<section class="panel"><h2>Recent games</h2><ul class="game-list">' + recent + '</ul></section>' : '');
}

function showAdmin(model, game, players) {
  const setup = game.status === 'setup';
  const confirmed = players.filter(player => player.scores.some(score => score.round === game.round)).length;
  const named = players.filter(player => player.name).length;
  const ready = setup ? players.length >= 2 && named === players.length : players.length > 0 && confirmed === players.length;
  const next = setup ? 'Start game' : game.round === game.max_rounds ? 'Finish game' : 'Open round ' + (game.round + 1);
  const hint = setup ? ready ? 'All players have names. Start when everyone is ready.' :
    'At least two players need names before the game can start.' :
    game.status === 'finished' ? 'Save the MAIN link to revisit this game.' :
      confirmed + ' of ' + players.length + ' players confirmed this round.';
  const roster = players.map((player, index) => {
    const status = setup ? player.name ? 'Ready' : 'Needs a name' :
      player.scores.some(score => score.round === game.round) ? 'Confirmed' : 'Pending';
    return '<li><div><strong>' + escape(playerName(player, index)) + '</strong><span class="note player-status">' +
      status + '</span></div><div class="controls">' +
      (model.links[player.id] ? button('Share player link', 'share-player', { id: player.id, disabled: model.busy }) : '') +
      button('Generate new link', 'rotate', { id: player.id, disabled: model.busy }) + '</div></li>';
  }).join('');
  return masthead(game.name, 'Admin') + feedback(model) +
    '<section class="hero admin-hero"><h2>' + escape(roundLabel(game)) + '</h2><p>' + hint + '</p>' +
    (game.status === 'finished' ? '' : '<form data-action="advance"><button type="submit" class="primary"' +
      (!ready || model.busy ? ' disabled' : '') + '>' + next + '</button></form>') + '</section>' +
    '<section class="panel"><h2>Players</h2>' +
    (roster ? '<ul class="game-list">' + roster + '</ul><p class="note">Share each private link when you add a player. ' +
      'After reloading this page, generate a new link if someone needs another copy. The previous link will stop working.</p>' :
      '<p>Add players to generate their private scoring links.</p>') +
    (setup ? '<form class="add-form" data-action="add"><label>Player name <span class="note">(optional)</span>' +
      '<input name="playerName" maxlength="60" value="' + escape(model.form.playerName) + '"></label>' +
      '<button class="primary" type="submit"' + (model.busy ? ' disabled' : '') + '>Add player</button></form>' : '') +
    '</section><section class="panel"><h2>Game links</h2><p class="note">Bookmark your private admin link for later.</p><div class="controls">' +
    '<a class="button" href="' + mainLink(game.id) + '">View MAIN</a>' +
    button('Share MAIN link', 'share-main') + button('Share admin link', 'share-admin') + '</div></section>';
}

function scoringCell(entry, category, round, game, draft, busy) {
  if (entry?.round === round) return '<td class="locked" title="Confirmed score">' + escape(entry.value) + '</td>';
  if (!draft || entry || round !== game.round) return emptyCell;
  const value = String(draft.category) === String(category) ? draft.value : '';
  const rules = CATEGORIES[category];
  return '<td class="current"><input class="score-input" type="number" name="value" data-category="' + category +
    '" inputmode="numeric" min="0" max="' + rules.max + '" step="1" placeholder="–" aria-label="' +
    rules.label + ' score" value="' + escape(value) + '"' + (busy ? ' disabled' : '') + '></td>';
}

function scorecard(game, player, model, editable = false) {
  const scope = model.scope === 'current' ? 'current' : 'all';
  const rounds = roundColumns(game, scope);
  const atRound = player.scores.find(score => score.round === game.round);
  const open = editable && game.status === 'playing' && !atRound;
  const total = totals(player.scores);
  const runningTotals = new Map(rounds.map(round => [round, totals(player.scores.filter(entry => entry.round <= round))]));
  const sumRow = (label, key, extraClass = '') => '<tr class="sum ' + extraClass + '"><th scope="row">' + label + '</th>' +
    rounds.map(round => player.scores.some(entry => entry.round === round)
      ? '<td>' + runningTotals.get(round)[key] + '</td>' : emptyCell).join('') + '<td>' + total[key] + '</td></tr>';
  const section = label => '<tr class="section-heading"><th scope="row">' + label + '</th>' +
    '<td colspan="' + (rounds.length + 1) + '"></td></tr>';
  const rows = CATEGORIES.map((rules, category) => {
    const entry = player.scores.find(score => score.category === category);
    return '<tr><th scope="row"><span class="category">' + rules.label + '</span>' + dice(rules.dice) +
      '<span class="rule">' + rules.rule + '</span></th>' +
      rounds.map(round => scoringCell(entry, category, round, game, open && !model.draft.faces ? model.draft : null, model.busy)).join('') +
      (entry ? '<td>' + escape(entry.value) + '</td>' : emptyCell) + '</tr>';
  });
  const markup = '<thead><tr><th scope="col">Category / dice</th>' + rounds.map(round => roundHeading(game, round)).join('') +
    '<th scope="col">Total</th></tr></thead><tbody>' + section('Upper section') + rows.slice(0, 6).join('') +
    sumRow('Upper subtotal', 'upper') + sumRow('Upper bonus +35', 'upperBonus') +
    section('Lower section') + rows.slice(6).join('') + sumRow('Lower subtotal', 'lower') +
    sumRow('Yahtzee bonus', 'extra') + sumRow('Running total', 'grand', 'grand-total') + '</tbody>';
  const viewOptions = editable ? '<div class="controls">' +
    button('This round', 'scope', { id: 'current', pressed: scope === 'current' }) +
    button('All rounds', 'scope', { id: 'all', pressed: scope === 'all' }) + '</div>' : '';
  const hint = open ? 'Enter points in one unused category. You can score zero.' :
    atRound && game.status === 'playing' && editable ? 'Round ' + game.round + ' confirmed. Waiting for the admin.' :
      game.status === 'setup' ? 'The scorecard opens when the admin starts the game.' : '';
  const eligible = player.scores.some(entry => entry.round < game.round && entry.category === 11 && entry.value === 50);
  const bonus = eligible ? '<label class="check"><input type="checkbox" name="extra"' +
    (model.draft.extra ? ' checked' : '') + (model.busy ? ' disabled' : '') + '> Additional qualifying Yahtzee (+100)</label>' +
    '<details><summary>Joker placement rules</summary><p class="note">Use the matching upper category first if it is open. ' +
    'Otherwise use an open lower category, with the fixed scores for a full house or a straight. ' +
    'If all lower categories are used, score zero in another open upper category.</p></details>' : '';
  const faces = model.draft?.faces || '';
  const options = /^[1-6]{5}$/.test(faces) ? scoreOptions([...faces].map(Number), player.scores) : [];
  const assistant = '<label>Physical dice (optional)<input name="faces" inputmode="numeric" maxlength="5" placeholder="e.g. 22333" value="' +
    escape(faces) + '" aria-describedby="dice-help"></label><p id="dice-help" class="note">' +
    (faces && !options.length ? 'Enter all five faces as digits from 1 to 6.' : 'Enter five faces for calculated scores, or leave blank for manual scoring.') + '</p>' +
    (options.length ? (/^([1-6])\1{4}$/.test(faces) ? '<strong>Yahtzee!</strong>' : '') +
      '<label>Calculated score<select name="assisted"><option value="">Choose a category</option>' +
      options.map(option => '<option value="' + option.category + '"' + (String(option.category) === String(model.draft.category) ? ' selected' : '') +
        '>' + CATEGORIES[option.category].label + ' - ' + option.value + (option.extra ? ' (+100 bonus)' : '') + '</option>').join('') + '</select></label>' : '');
  const table = scrollTable('Round scorecard', markup, 'category-table');
  const canSubmit = !model.busy && (model.pendingScore || (model.draft.category !== '' && model.draft.value !== ''));
  const submitLabel = model.pendingScore ? 'Check saved score' : 'Confirm &amp; lock round ' + game.round;
  return '<section class="hero score-hero"><div class="hero-top"><h2>' + escape(playerName(player)) + '</h2>' +
    '<span class="pill">' + escape(roundLabel(game)) + '</span></div>' + scoreOutput(game, total.grand) +
    '<div class="hero-meta"><span>Upper ' + total.upper + '/63 · +' + total.upperBonus + ' bonus</span>' +
    '<span>Yahtzee bonus +' + total.extra + '</span></div>' +
    '<progress max="' + escape(game.max_rounds) + '" value="' + player.scores.length + '" aria-label="Rounds scored"></progress></section>' +
    '<section class="panel card-panel"><div class="panel-head"><h2>Scorecard</h2>' + viewOptions + '</div>' +
    (hint ? '<p class="note">' + hint + '</p>' : '') +
    (scope === 'all' ? '<p class="note">Scroll sideways to see every round.</p>' : '') +
    (open ? '<form data-action="score"' + (model.pendingScore ? ' novalidate' : '') +
      '><input type="hidden" name="category" value="' + escape(model.draft.category) + '">' +
      assistant + (faces ? '' : bonus) + table + '<div class="score-actions"><button class="primary" type="submit"' +
      (canSubmit ? '' : ' disabled') + '>' + submitLabel + '</button></div></form>' : table) +
    '<p class="note">Dice pictures show examples for each category.</p></section>';
}

function standings(game, players) {
  const sorted = players.map((player, index) => ({
    player,
    name: playerName(player, index),
    totals: totals(player.scores),
  })).sort((a, b) => b.totals.grand - a.totals.grand);
  let rank = 0;
  const rounds = roundColumns(game);
  const rows = sorted.map(({ player, name, totals: total }, index) => {
    if (index === 0 || total.grand !== sorted[index - 1].totals.grand) rank = index + 1;
    const current = player.scores.some(entry => entry.round === game.round);
    const state = game.status === 'setup' ? player.name ? 'Ready' : 'Needs a name' :
      game.status === 'finished' ? 'Finished' : current ? 'Confirmed' : 'Pending';
    return '<tr><th scope="row"><span class="rank" aria-label="Rank ' + rank + '">' + rank + '</span>' +
      escape(name) + '</th><td class="total">' + total.grand + '</td><td>' + state + '</td>' +
      rounds.map(round => {
        const entry = player.scores.find(score => score.round === round);
        return entry ? '<td class="locked">' + escape(entry.value) + '</td>' : emptyCell;
      }).join('') + '<td>' + total.upper + '</td><td>' + total.lower + '</td><td>' + total.upperBonus + '</td><td>' + total.extra + '</td></tr>';
  }).join('');
  const top = sorted[0]?.totals.grand ?? 0;
  const leaders = sorted.filter(entry => entry.totals.grand === top).map(entry => entry.name);
  const lead = game.status === 'finished' ? leaders.length === 1 ? 'Winner: ' : 'Tie: ' :
    leaders.length === 1 ? 'Leader: ' : 'Tied: ';
  const table = '<thead><tr><th scope="col">Player</th><th scope="col">Total</th><th scope="col">Status</th>' +
    rounds.map(round => roundHeading(game, round)).join('') +
    '<th scope="col">Upper subtotal</th><th scope="col">Lower subtotal</th><th scope="col">Upper bonus</th><th scope="col">Yahtzee bonus</th></tr></thead><tbody>' + rows + '</tbody>';
  return '<section class="hero"><h2>' + escape(roundLabel(game)) + '</h2>' +
    (players.length && game.status !== 'setup'
      ? '<p class="leader">' + lead + escape(nameList.format(leaders)) + '</p>' + scoreOutput(game, top) :
      '<p>Scores appear after players confirm their rounds.</p>') + '</section>' +
    '<section class="panel card-panel"><h2>Standings</h2>' +
    (players.length ? '<p class="note">Scroll sideways to see round points and bonuses.</p>' +
      scrollTable('Game standings', table, 'standings-table') : '<p>No players have joined yet.</p>') + '</section>';
}

function showMain(model, game, players) {
  const selected = players.find(player => player.id === model.tab);
  const tabs = button('MAIN', 'tab', { id: 'main', pressed: !selected }) +
    players.map((player, i) => button(playerName(player, i), 'tab', { id: player.id, pressed: selected === player })).join('');
  return masthead(game.name, 'Physical / Public scoreboard') + feedback(model) +
    '<div class="main-tools"><nav class="view-tabs" aria-label="Scoreboard views">' + tabs + '</nav>' +
    button('Share MAIN link', 'share-main') + '</div>' +
    (selected ? scorecard(game, selected, { ...model, scope: 'all' }) : standings(game, players));
}

function showPlay(model, game, player) {
  const setup = game.status === 'setup' ? '<section class="panel"><h2>Set your display name</h2><form data-action="name" class="add-form">' +
    '<label>Display name<input name="displayName" maxlength="60" required value="' + escape(model.form.displayName ?? player.name) +
    '"></label><button type="submit" class="primary"' + (model.busy ? ' disabled' : '') + '>Save name</button></form>' +
    '<p class="note">You can change your display name until the game starts.</p></section>' : '';
  return masthead(game.name, 'Player scorecard') + feedback(model) + setup + scorecard(game, player, model, true);
}

export function render(model) {
  const { route, data } = model;
  if (route.kind === 'home') return home(model);
  if (route.kind === 'invalid' || model.denied) {
    return masthead('Yahtzee Live') + feedback(model) +
      '<section class="panel"><h2>This link is unavailable</h2><p>Open the link from your host or ask for a new one.</p>' +
      '<a class="button" href="#">Games</a></section>';
  }
  if (!data) {
    return masthead('Yahtzee Live') + feedback(model) + '<section class="panel"><h2>Open game</h2>' +
      button('Retry', 'retry', { disabled: model.busy }) + '</section>';
  }
  if (route.kind === 'admin') return showAdmin(model, data.game, data.players);
  if (route.kind === 'play') return showPlay(model, data.game, data.player);
  return showMain(model, data.game, data.players);
}

export { escape, masthead, scorecard, standings, totals };
