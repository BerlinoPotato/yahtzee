import {languageChoice,fileLanguage} from './js/language-ui.js';
import {getOneTapScoring, scorePreferenceControl} from './client-state.js';
import {escape} from './js/html.js';
import {scoreOptions, scoreTotals as totals, scoresForRound, gameTotals} from './js/dice-scoring.mjs';
import {avatarMarkup, diceSetIcon, profileEditor} from './profile.js';
import {physicalRoundResult} from './firebase-model.js';
import {roundPodium} from './podium.js';
import {tableSeats} from './lobby.js';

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
const nameList = new Intl.ListFormat('en');
const emptyCell = '<td class="empty">–</td>';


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

function physicalTurn(game,players) {
  if (game.ruleset !== 'column13' || game.status !== 'playing' || game.activeSlot == null) return '';
  const active = players.find(player=>String(player.id) === String(game.activeSlot));
  return active ? '<p>Turn ' + Number(game.ordinal) + ' of 13 · ' + escape(playerName(active)) + ' to play</p>' : '';
}

function masthead(title, role) {
  return '<header class="masthead"><div>' +
    (role ? '<a class="brand" href="#">Yahtzee</a><span class="view-label">' + role + '</span>' : '') +
    '<h1' + (role && !['Online dice'].includes(role)?' translate="no"':'')+'>' + escape(title) + '</h1></div><span class="online-app-icon" aria-hidden="true"></span></header>';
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

function button(label, action, { id, rounds, pressed, disabled = false, primary = false } = {}) {
  return '<button type="button" data-action="' + action + '"' +
    (id !== undefined ? ' data-id="' + escape(id) + '"' : '') +
    (action==='issue-code' && rounds!=null ? ' data-rounds="'+escape(rounds)+'"' : '') +
    (pressed !== undefined ? ' aria-pressed="' + pressed + '"' : '') +
    (primary ? ' class="primary"' : '') +
    (disabled ? ' disabled' : '') + '>' + escape(label) + '</button>';
}

export function linkActions(renderButton, target, options = {}) {
  const label = (target === 'main' ? 'MAIN' : target) + ' link';
  return renderButton('Share ' + label, 'share-' + target, options) +
    renderButton('Copy ' + label, 'copy-' + target, options) +
    (target==='player' ? renderButton('Invite badge','issue-code',{...options,primary:true}) : '');
}

function scrollTable(label, markup, type = '') {
  return '<div class="score-scroll" tabindex="0" role="region" aria-label="' + label + '"><table class="score-table ' +
    type + '">' + markup + '</table></div>';
}

export function modeMenu(online, enabled) {
  return '<nav class="mode-menu" aria-label="Game mode"><a class="button" href="#"' +
    (!online ? ' aria-current="page"' : '') + '>Physical dice</a>' +
    (enabled ? '<a class="button" href="#online"' + (online ? ' aria-current="page"' : '') + '>Online dice</a><a class="button" href="#solo">Play alone</a>' :
      '<button type="button" disabled title="Online play is unavailable on this site">Online dice</button>') + offlineSoloLink + '</nav>';
}

const offlineSoloLink = '<a class="button" href="./offline.html">Offline Solo</a>';

export function gameCatalog(games, busy = false) {
  if (!games.length) return '<p>No games yet.</p>';
  const rows = games.map(game => {
    const online = game.mode === 'online';
    const prefix = online ? '#online/' : '#';
    const id = encodeURIComponent(game.id);
    const timestamp = Number.isSafeInteger(game.createdAt) && game.createdAt > 0 ? game.createdAt : null;
    const created = timestamp ? new Date(timestamp).toLocaleString() : 'Unknown';
    return '<li data-game="' + (online ? 'online/' : 'physical/') + escape(id) + '"><div><strong>' +
      escape(game.name) + '</strong><p class="note">' + (online ? 'Online' : 'Physical') + ' dice. Age counted from ' +
      escape(created) + '</p></div><div class="controls"><a class="button" href="' + prefix+'admin/'+escape(id) +
      '">Open admin</a><a class="button" href="' + prefix+'main/'+escape(id) + '">View MAIN</a>' +
      '<button type="button" data-action="delete-game"' + (busy ? ' disabled' : '') +
      '>Delete game</button></div></li>';
  });
  return '<ul class="game-list">'+rows.join('')+'</ul>';
}

export function lineSignInHandoff(userAgent, href) {
  if (!/\bLine\//i.test(userAgent)) return null;
  const url = new URL(href);
  url.searchParams.set('openExternalBrowser','1');
  return url.href;
}

export function loginView(status, message, local = false, solo = false, onlineEnabled = false, externalUrl = null, email = '') {
  const access = solo ? 'solo' : 'admin';
  const detail = message || (status === 'checking' ? 'Checking ' + access + ' access...' :
    status === 'denied' ? 'This Google account does not have ' + access + ' access.' :
    solo ? 'Sign in with an approved Google account to play against robots.' :
    'Sign in with an approved Google account to manage games and view scoreboards.');
  return masthead('Yahtzee') + '<section class="panel"><h2>' + (solo ? 'Play alone' : 'Admin sign-in') + '</h2><p role="status">' +
    escape(detail) + '</p>' + (solo && email && status === 'denied' ? '<p>Signed in as <strong>' + escape(email) + '</strong></p>' : '') + (local && ['signed-out','denied'].includes(status) ?
    '<label>Local test account<input type="email" name="emulatorEmail" maxlength="254" required></label>' : '') +
    '<div class="controls">' + (['checking','unavailable'].includes(status) ? '' :
    externalUrl ? '<a class="button primary" href="' + escape(externalUrl) + '">Open in browser</a>' +
      '<p class="note">Start Google sign-in in your default browser. If LINE stays open, choose Open in browser from its menu.</p>' :
    '<button type="button" class="primary" data-auth="login">' + (local ? 'Sign in locally' : 'Sign in with Google') + '</button>') +
    (status === 'denied' ? '<button type="button" data-auth="logout">Sign out</button>' : '') +
    (onlineEnabled && !solo ? '<a class="button" href="#solo">Play alone</a>' : '') + offlineSoloLink + '</div></section>';
}

export function gameLengthField(value) {
  const presets = [5, 10, 15].map(count =>
    '<button type="button" data-round-preset="' + count + '" aria-label="Set ' + count + ' rounds">' + count + '</button>');
  return '<div><label for="game-length">Game length</label><div class="round-picker">' +
    '<input id="game-length" name="rounds" type="number" inputmode="numeric" min="1" max="50" step="1" required value="' +
    escape(value) + '">' + presets.join('') + '</div></div>';
}

function home(model) {
  return masthead('Yahtzee') + feedback(model) +
    '<section class="panel lobby">' + tableSeats([],'Create a game') + modeMenu(false,model.onlineEnabled) + '<form data-action="create"><div class="form-grid">' +
    '<label>Game name<input name="gameName" maxlength="60" required value="' + escape(model.form.gameName) + '"></label>' +
    gameLengthField(model.form.rounds) + '</div>' +
    '<button class="primary" type="submit"' + (model.busy ? ' disabled' : '') + '>Create game</button></form></section>';
}

export function resultActions(renderButton) {
  return '<section class="panel"><h2>Game results</h2>'+languageChoice('file',fileLanguage)+'<div class="controls">'+
    renderButton('Export HTML','export-result')+renderButton('Share result','share-result')+'</div></section>';
}

function showAdmin(model, game, players) {
  const setup = game.status === 'setup';
  const column = game.ruleset === 'column13';
  const required = column ? 13 : 1;
  const completed = player => player.scores.filter(score => score.round === game.round).length;
  const confirmed = players.filter(player => completed(player) === required).length;
  const named = players.filter(player => player.name).length;
  const ready = setup ? players.length >= 2 && named === players.length : players.length > 0 && confirmed === players.length;
  const next = setup ? 'Start game' : game.round === game.max_rounds ? 'Finish game' : 'Open round ' + (game.round + 1);
  const hint = setup ? ready ? 'All players have names. Start when everyone is ready.' :
    'At least two players need names before the game can start.' :
    game.status === 'finished' ? 'Save the MAIN link to revisit this game.' :
      confirmed + ' of ' + players.length + ' players confirmed this round.';
  const roster = players.map((player, index) => {
    const status = setup ? player.name ? 'Ready' : 'Needs a name' :
      column ? completed(player) + '/13 categories' : completed(player) ? 'Confirmed' : 'Pending';
    return '<li><div><strong>' + avatarMarkup(player) + escape(playerName(player, index)) + '</strong><span class="note player-status">' +
      status + '</span></div><div class="controls">' +
      (model.links[player.id] ? linkActions(button, 'player', { id: player.id, disabled: model.busy, rounds: game.max_rounds }) : '') +
      button('Generate new link', 'rotate', { id: player.id, disabled: model.busy }) + '</div></li>';
  }).join('');
  return masthead(game.name, 'Admin') + feedback(model) +
    '<section class="hero admin-hero"><h2>' + escape(roundLabel(game)) + '</h2>' + physicalTurn(game,players) + '<p>' + hint + '</p>' +
    (game.status === 'finished' || game.readyGate && !setup && (game.round < game.max_rounds || !ready) ? '' : '<form data-action="advance"><button type="submit" class="primary"' +
      (!ready || model.busy ? ' disabled' : '') + '>' + next + '</button></form>') +
    (column && model.data.readySupported && !game.readyGate && game.status !== 'finished' ? button('Enable player readiness','enable-ready',{disabled:model.busy}) : '') + '</section>' +
    sharedRound(game,players) + '<section class="panel' + (setup ? ' lobby' : '') + '">' + (setup ? tableSeats(players,'Players') : '<h2>Players</h2>') +
    (roster ? '<ul class="game-list">' + roster + '</ul><p class="note">' +
      (model.data.readySupported ? 'Copy or share the current private link. Generate a new link to replace an older or missing invitation.' :
        'Share each private link when you add a player. After reloading, generate a new link to replace a missing invitation.') + '</p>' :
      '<p>Add players to generate their private scoring links.</p>') +
    (setup ? '<form class="add-form" data-action="add"><label>Player name <span class="note">(optional)</span>' +
      '<input name="playerName" maxlength="60" value="' + escape(model.form.playerName) + '"></label>' +
      '<button class="primary" type="submit"' + (model.busy ? ' disabled' : '') + '>Add player</button></form>' : '') +
    profileEditor(players,{diceSetsEnabled:Boolean(model.data.readySupported)}) + '</section><section class="panel"><h2>Game links</h2><p class="note">Admin and MAIN links require an approved Google account.</p><div class="controls">' +
    '<a class="button" href="' + mainLink(game.id) + '">View MAIN</a>' +
    linkActions(button, 'main') + linkActions(button, 'admin') + '</div></section>' + resultActions(button);
}

export function optionLabel(game,scores,option,{numericZero = false} = {}) {
  const before = totals(scores);
  const upperBonus = option.category < 6 && !before.upperBonus && before.upper + option.value >= 63;
  const points = !numericZero && game.ruleset === 'column13' && option.value === 0 ? 'Cross out' :
    option.value + (option.value === 1 ? ' point' : ' points');
  return points + (option.extra ? ' + 100 Yahtzee bonus' : '') + (upperBonus ? ' + 35 upper bonus' : '');
}

export function scoreChoiceHint(oneTap = getOneTapScoring()) {
  return oneTap ? 'Tap a score or cross-out to lock it immediately.' : 'Select a score or cross-out, then confirm your choice.';
}

function offlineTarget(category) {
  if (category < 6) return 3 * (category + 1);
  if (category < 8 || category === 12) return 20;
  return CATEGORIES[category].max;
}

export function choiceCells(game,scores,options,selected,{online = false, offline = false, disabled = false,pending = false, oneTap = getOneTapScoring()} = {}) {
  const before = totals(scores).grand;
  const choices = new Map(options.map(option=>[option.category,{
    option, gain:totals([...scores,option]).grand - before
  }]));
  const best = Math.max(0,...[...choices.values()].map(choice=>choice.gain));
  return category => {
    const choice = choices.get(category);
    if (!choice) return options.length ? '<td class="empty" title="Unavailable under the Joker rule">–</td>' : '';
    const {option,gain} = choice;
    const rank = offline ? (option.value >= offlineTarget(category) ? 'met' : 'below') :
      gain > 0 && gain === best ? 'best' : option.value > 0 ? 'positive' : 'cross';
    const points = optionLabel(game,scores,option,{numericZero:offline});
    const preview = String(selected ?? '') === String(category);
    const blocked = disabled || pending && !preview ? ' disabled' : '';
    const short = !offline && game.ruleset === 'column13' && option.value === 0 ? '×' : option.value;
    const label = (oneTap ? 'Lock ' : 'Preview ') + CATEGORIES[category].label + ', ' + points + (rank === 'best' ? ', highest immediate score' : '');
    const choose = (online ? 'data-online="select"' : 'data-action="assisted"') + ' data-id="'+category+'"';
    const confirmText = pending ? 'CHECK' : offline ? 'Confirm' : 'CONFIRM';
    const confirm = online ? 'type="button" data-online="confirm" data-id="'+category+'"' : 'type="submit"';
    return '<td class="online-choice' + (preview ? ' selected' : '') + '" data-choice="'+category+'" data-rank="'+rank+'"' +
      (short === '×' ? ' data-cross-out' : '') + (online ? ' data-online-eligible' : '') + '>' + (preview ?
        '<button '+confirm+' class="primary inline-confirm"'+blocked+' aria-label="'+
          escape((pending ? 'Check saved score' : confirmText)+' '+CATEGORIES[category].label+', '+points)+'">'+
          confirmText+'</button>' :
        '<button type="button" '+choose+' class="score-square" aria-label="'+escape(label)+'" title="'+escape(label)+'"'+blocked+'>'+
          short + (gain > option.value ? '<small>+'+(gain-option.value)+'</small>' : '')+'</button>')+'</td>';
  };
}

export function scorecardColumn(root) {
  const header = root.querySelector('.category-table thead [aria-current="step"]');
  if (!header) return '';
  const selected = header.closest('table').querySelector('td.selected[data-choice]');
  return [header.textContent,header.parentElement.cells.length,selected?.dataset.choice].join('/');
}

export function revealScorecardColumn(root) {
  const heading = root.querySelector('.category-table thead [aria-current="step"]');
  if (!heading) return;
  const frame = heading.closest('.score-scroll');
  const header = heading.getBoundingClientRect(), bounds = frame.getBoundingClientRect();
  const fixedRight = heading.parentElement.cells[0].getBoundingClientRect().right;
  if (bounds.width && (header.left < fixedRight || header.right > bounds.right)) frame.scrollLeft += header.left - fixedRight;
}

export function personalReview(game,player,card,expanded=true) {
  const count = scoresForRound(game,player.scores).length;
  return '<details class="personal-card" data-score-review'+(expanded?' open':'')+'><summary>' + diceSetIcon(player) + 'My scorecard · ' + count +
    (game.ruleset === 'column13' ? '/13 categories this round' : ' categories locked') + '</summary>'+card+'</details>';
}

function latestScore(scores) {
  return scores.reduce((last, entry) => !last || entry.round > last.round ||
    (entry.round === last.round && (entry.ordinal ?? 0) >= (last.ordinal ?? 0)) ? entry : last, null);
}

const scoreFades = new WeakMap();
// Redraws can replace a mark mid-fade. Carry its original expiry across that redraw.
export function preserveScoreFade(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const recent = new Map(), fading = new Map();
  const cells = () => root.querySelectorAll('[data-score-key]');
  for (const cell of cells()) {
    if (cell.hasAttribute('data-latest-score')) recent.set(cell.dataset.scorePlayer,cell.dataset.scoreKey);
    const fade = scoreFades.get(cell.querySelector('.locked-mark'));
    if (fade?.until > performance.now()) fading.set(fade.key,fade.until);
  }
  return () => {
    const now = performance.now();
    for (const cell of root.querySelectorAll('[data-latest-score]')) {
      const old = recent.get(cell.dataset.scorePlayer);
      if (old && old !== cell.dataset.scoreKey) fading.set(old,now + 850);
    }
    for (const cell of cells()) {
      const key = cell.dataset.scoreKey, until = fading.get(key);
      const mark = cell.querySelector('.locked-mark');
      const fade = scoreFades.get(mark);
      if (fade && fade.key !== key) fade.animation.cancel();
      if (!(until > now) || cell.hasAttribute('data-latest-score') || fade?.until === until && fade.key === key) continue;
      const animation = mark.animate([{backgroundColor:'#176044',color:'white'},{}],
        {duration:850,delay:until-now-850,easing:'ease-out'});
      scoreFades.set(mark,{key,until,animation});
    }
  };
}

function scoringCell(entry, category, round, game, draft, busy, currentCell, latest, playerId, offline = false) {
  if (entry?.round === round) {
    const crossed = entry.crossed || offline && entry.value === 0;
    const circle = !offline && entry.crossed ? '<span class="locked-mark" role="img" aria-label="Crossed" title="Crossed">×</span>' :
      '<span class="locked-mark">' + escape(entry.value) + '</span>';
    const standard = 3 * (category + 1);
    const delta = category < 6 ? (entry.crossed ? 0 : entry.value) - standard : 0;
    let mark = circle;
    if (delta) {
      const description = Math.abs(delta) + (delta > 0 ? ' above' : ' below') + ' the ' + CATEGORIES[category].label + ' standard of ' + standard;
      mark = '<span class="locked-result">' + circle + '<span class="score-delta '+(delta>0?'above':'below')+
        '" role="img" aria-label="'+description+'" title="'+description+'">'+(delta>0?'+':'')+delta+'</span></span>';
    }
    const recent = entry === latest ? ' data-latest-score title="Latest confirmed score"' : ' title="Confirmed score"';
    const key = escape(playerId) + '/' + round + '/' + category;
    return '<td data-score-player="' + escape(playerId) + '" data-score-key="' + key + '" class="locked' +
      (crossed ? ' crossed' : '') + '"' + recent + '>' + mark + '</td>';
  }
  if (!entry && round === game.round && currentCell) return currentCell(category) || emptyCell;
  if (!draft || entry || round !== game.round) return emptyCell;
  const value = String(draft.category) === String(category) ? draft.value : '';
  const rules = CATEGORIES[category];
  return '<td class="current"><input class="score-input" type="number" name="value" data-category="' + category +
    '" inputmode="numeric" min="0" max="' + rules.max + '" step="1" placeholder="–" aria-label="' +
    rules.label + ' score" value="' + escape(value) + '"' + (busy ? ' disabled' : '') + '></td>';
}

export const compareButton = '<button type="button" class="hold-compare" data-compare>Hold to compare</button>';

function categoryHeading(rules,category,offline = false) {
  if (offline) {
    const help = rules.rule + '. Target ' + offlineTarget(category) + '.';
    const id = 'offline-category-help-' + category;
    return '<th scope="row"><button type="button" class="category-help" data-category-help="'+id+'" aria-describedby="'+id+'">' +
      '<span class="category">'+rules.label+'</span>'+dice(rules.dice,true)+
      (category < 6 ? '<span class="offline-compare-target">Target '+offlineTarget(category)+'</span>' : '')+'</button>' +
      '<span class="category-tooltip" role="tooltip" id="'+id+'" hidden>'+help+'</span></th>';
  }
  return '<th scope="row"><span class="category">' + rules.label + '</span>' + dice(rules.dice) +
    '<span class="rule">' + rules.rule +
    (category < 6 ? '<span class="compare-target">Target ' + 3 * (category + 1) + '</span>' : '') + '</span></th>';
}

// Attach once to the stable card host so redraws can replace all thirteen rows.
export function installOfflineCategoryHelp(root) {
  let active;
  function dismiss() {
    if (active) active.hidden = true;
    active = null;
  }
  function show(event) {
    const button = event.target.closest('.category-help');
    if (!button) return;
    dismiss();
    active = root.querySelector('#'+button.dataset.categoryHelp);
    active.hidden = false;
    const bounds = button.getBoundingClientRect();
    const height = active.offsetHeight;
    active.style.left = Math.max(4, Math.min(bounds.left, window.innerWidth-active.offsetWidth-4)) + 'px';
    active.style.top = (bounds.bottom+height+4 < window.innerHeight ? bounds.bottom+2 : Math.max(4,bounds.top-height-2)) + 'px';
  }
  root.addEventListener('focusin',show);
  root.addEventListener('focusout',dismiss);
  root.addEventListener('click',show);
  root.addEventListener('pointerover',event => { if (event.pointerType !== 'touch') show(event); });
  root.addEventListener('pointerout',event => {
    const button = event.target.closest('.category-help');
    if (button && !button.contains(event.relatedTarget) && button !== document.activeElement) dismiss();
  });
  document.addEventListener('pointerdown',event => { if (!event.target.closest('.category-help')) dismiss(); });
  document.addEventListener('keydown',event => { if (event.key === 'Escape') dismiss(); });
  window.addEventListener('scroll',dismiss,true);
}

export function soloRoundHistory(round, viewed, results = 0) {
  if (round === 1 && !results) return '';
  const options = ['<option value="main"' + (viewed === round ? ' selected' : '') + '>Current scorecard</option>'];
  for (let past = round - 1; past >= 1; past--) {
    options.push('<option value="round-' + past + '"' + (viewed === past ? ' selected' : '') + '>Round ' + past + ' scorecard</option>');
  }
  if (results) options.push('<option value="results">Round ' + results + ' results</option>');
  return '<label class="solo-round-history">Round history<select name="round-history" data-round-history>' +
    options.join('') + '</select></label>';
}

export function soloScorecard(game, human, round, currentCell, showRound = false, {offline = false,
  physical = false, together = false, profileAccess = null, split = offline && globalThis.matchMedia?.('(orientation:landscape) and (max-height:600px)').matches} = {}) {
  const players = [human, ...game.players.filter(player => player.id !== human.id)];
  const columns = players.map(player => {
    const entries = player.scores.filter(score => score.round === round);
    return {player, entries, latest:latestScore(player.scores), total:totals(entries),
      running:gameTotals(game,player.scores.filter(score => score.round <= round)).grand};
  });
  const rollingId = physical ? game.activeSlot : round === game.round ? game.turn?.slot : undefined;
  const columnGroup = '<colgroup><col>' + columns.map(({player}) =>
    player.id === rollingId ? '<col class="rolling-column">' : '<col>').join('') + '</colgroup>';
  const headings = columns.map(({player}) => '<th scope="col"' +
    (profileAccess?.(player) ? ' data-profile-seat="'+escape(player.id)+'" tabindex="0" aria-haspopup="dialog"' : '') +
    (player.id === rollingId ? ' aria-current="true"' : '') +
    (offline || together ? ' title="' + escape(playerName(player)) + '"' : '') + '>' + diceSetIcon(player) + avatarMarkup(player) + escape(playerName(player)) +
    (offline || physical ? '' : '<small>' + (player.id === human.id ? 'You' : 'Robot') + '</small>') + '</th>').join('');
  const rows = CATEGORIES.map((rules,category) => '<tr>' + categoryHeading(rules,category,true) +
    columns.map(({player,entries,latest}) => scoringCell(entries.find(entry => entry.category === category),
      category,round,game,null,false,player.id === human.id && currentCell,latest,player.id,offline)).join('') + '</tr>');
  const sum = (label,value,style = '') => '<tr class="sum ' + style + '"><th scope="row">' + label +
    '</th>' + columns.map(column => '<td>' + value(column) + '</td>').join('') + '</tr>';
  const header = columnGroup + '<thead><tr><th scope="col">Category / dice</th>' + headings + '</tr></thead>';
  const upper = rows.slice(0,6).join('') + sum('Upper subtotal',c => c.total.upper) + sum('Bonus (63) + 35',c => c.total.upperBonus);
  const lower = rows.slice(6).join('') + sum('Lower subtotal',c => c.total.lower) + sum('Yahtzee bonus',c => c.total.extra) +
    sum('Round total',c => c.total.grand) + sum('Running total',c => c.running,'grand-total');
  const wrapRows = content => header + '<tbody>' + content + '</tbody>';
  const table = wrapRows(upper + lower);
  if (physical) return '<section class="panel physical-board'+(together?' together-board':'')+'" style="--seats:'+players.length+'"><h2>Round '+round+'</h2>'+scrollTable('All player scores for round '+round,table,'solo-score-table')+'</section>';
  if (offline) {
    const cards = split ? scrollTable('Upper scorecard, round ' + round,wrapRows(upper),'solo-score-table') +
      scrollTable('Lower scorecard, round ' + round,wrapRows(lower),'solo-score-table') :
      scrollTable('Table scorecards, round ' + round,table,'solo-score-table');
    return '<section class="panel card-panel solo-scorecards' + (split ? ' split-card' : '') +
      '" data-player-count="' + players.length + '" style="--players:' + players.length + '">' + cards + '</section>';
  }
  return '<section class="panel card-panel solo-scorecards"><h2>Table scorecards</h2><div class="controls">' +
    (showRound ? '<strong>Round ' + round + ' of ' + game.max_rounds + '</strong>' : '') + compareButton + '</div>' +
    (currentCell ? '<p class="choice-key">' + scoreChoiceHint(false) + ' <b>★</b> Highest score including bonuses.</p>' : '') +
    scrollTable('Table scorecards, round ' + round,table,'solo-score-table') + '</section>';
}

function scorecard(game, player, model, editable = false) {
  const faces = model.draft?.faces || '';
  const scope = model.scope === 'current' && !(editable && faces) ? 'current' : 'all';
  const rounds = roundColumns(game, scope);
  const column = game.ruleset === 'column13';
  const completed = player.scores.filter(score=>score.round === game.round).length;
  const atRound = completed >= (column ? 13 : 1);
  const ownTurn = !column || game.activeSlot != null && String(game.activeSlot) === String(player.id);
  const open = editable && game.status === 'playing' && ownTurn && !atRound;
  const optionsHistory = scoresForRound(game,player.scores);
  const options = open && /^[1-6]{5}$/.test(faces) ? scoreOptions([...faces].map(Number), optionsHistory) : [];
  const currentCell = options.length ? choiceCells(game,optionsHistory,options,model.draft.category,
    {disabled:model.busy || Boolean(model.connection && model.connection !== 'Live' && !model.pendingScore),pending:model.pendingScore}) : model.currentCell;
  const total = gameTotals(game,player.scores);
  const cardTotals = totals(optionsHistory);
  const runningTotals = new Map(), roundTotals = new Map();
  for (const round of rounds) {
    const entries = player.scores.filter(entry => entry.round === round);
    if (!entries.length) continue;
    runningTotals.set(round,gameTotals(game,player.scores.filter(entry=>entry.round <= round)));
    roundTotals.set(round,column ? totals(entries) : runningTotals.get(round));
  }
  const sumRow = (label, key, extraClass = '', values = roundTotals) => '<tr class="sum ' + extraClass + '"><th scope="row">' + label + '</th>' +
    rounds.map(round => values.has(round) ? '<td>' + values.get(round)[key] + '</td>' : emptyCell).join('') +
    '<td>' + total[key] + '</td></tr>';
  const section = label => '<tr class="section-heading"><th scope="row">' + label + '</th>' +
    '<td colspan="' + (rounds.length + 1) + '"></td></tr>';
  const latest = latestScore(player.scores);
  const rows = CATEGORIES.map((rules, category) => {
    const entries = player.scores.filter(score => score.category === category);
    return '<tr>' + categoryHeading(rules,category) +
      rounds.map(round => scoringCell(column ? entries.find(entry=>entry.round === round) : entries[0], category, round, game,
        open && !faces ? model.draft : null, model.busy, !atRound && currentCell,latest,player.id)).join('') +
      (entries.length ? '<td>' + entries.reduce((sum,entry)=>sum+Number(entry.value),0) + '</td>' : emptyCell) + '</tr>';
  });
  const markup = '<thead><tr><th scope="col">Category / dice</th>' + rounds.map(round => roundHeading(game, round)).join('') +
    '<th scope="col">Total</th></tr></thead><tbody>' + section('Upper section') + rows.slice(0, 6).join('') +
    sumRow('Upper subtotal', 'upper') + sumRow('Bonus (63) + 35', 'upperBonus') +
    section('Lower section') + rows.slice(6).join('') + sumRow('Lower subtotal', 'lower') +
    sumRow('Yahtzee bonus', 'extra') + (column ? sumRow('Round total','grand') : '') +
    sumRow('Running total', 'grand', 'grand-total',runningTotals) + '</tbody>';
  const viewOptions = editable && !faces ? '<div class="controls">' +
    button('This round', 'scope', { id: 'current', pressed: scope === 'current' }) +
    button('All rounds', 'scope', { id: 'all', pressed: scope === 'all' }) + '</div>' : '';
  const hint = model.hint || (options.length ? scoreChoiceHint() : open ? (column ? 'Enter a score in one open category. Enter 0 to cross it out.' : 'Enter points in one unused category. You can score zero.') :
    atRound && game.status === 'playing' && editable ? 'Round ' + game.round + ' confirmed. Waiting for the admin.' :
      column && editable && game.status === 'playing' ? 'Waiting for your turn.' :
      game.status === 'setup' ? 'The scorecard opens when the admin starts the game.' : '');
  const eligible = optionsHistory.some(entry => (column || entry.round < game.round) && entry.category === 11 && entry.value === 50);
  const bonus = eligible ? '<label class="check"><input type="checkbox" name="extra"' +
    (model.draft.extra ? ' checked' : '') + (model.busy ? ' disabled' : '') + '> Additional qualifying Yahtzee (+100)</label>' +
    '<details><summary>Joker placement rules</summary><p class="note">Use the matching upper category first if it is open. ' +
    'Otherwise use an open lower category, with the fixed scores for a full house or a straight. ' +
    'If all lower categories are used, score zero in another open upper category.</p></details>' : '';
  const assistant = '<label>Physical dice (optional)<input name="faces" inputmode="numeric" maxlength="5" placeholder="e.g. 22333" value="' +
    escape(faces) + '" aria-describedby="dice-help"' + (model.busy || model.pendingScore ? ' disabled' : '') + '></label><p id="dice-help" class="note">' +
    (faces && !options.length ? 'Enter all five faces as digits from 1 to 6.' : 'Enter five faces for calculated scores, or leave blank for manual scoring.') + '</p>' +
    (options.length && /^([1-6])\1{4}$/.test(faces) ? '<strong>Yahtzee!</strong>' : '');
  const table = scrollTable('Round scorecard', markup, 'category-table');
  const canSubmit = !model.busy && (model.pendingScore || (model.draft.category !== '' && model.draft.value !== ''));
  const submitLabel = model.pendingScore ? 'Check saved score' : column ? 'Confirm category' : 'Confirm &amp; lock round ' + game.round;
  const summary = model.tableOnly ? '' : '<section class="hero score-hero"><div class="hero-top"><h2>' + diceSetIcon(player) + avatarMarkup(player) + escape(playerName(player)) + '</h2>' +
    '<span class="pill">' + escape(roundLabel(game)) + '</span></div>' + scoreOutput(game, total.grand) +
    '<div class="hero-meta">' + (column ? '<span>Round ' + game.round + ' · ' + completed + '/13 categories</span>' +
      (editable && game.status === 'playing' && game.ordinal ? '<span>Turn ' + game.ordinal + ' of 13</span>' : '') : '') +
    '<span>Upper ' + cardTotals.upper + '/63 · +' + cardTotals.upperBonus + ' bonus</span>' +
    '<span>Yahtzee bonus +' + cardTotals.extra + '</span></div>' +
    '<progress max="' + (column ? 13 : escape(game.max_rounds)) + '" value="' + (column ? completed : player.scores.length) +
      '" aria-label="' + (column ? 'Categories scored this round' : 'Rounds scored') + '"></progress></section>';
  return summary + '<section class="panel card-panel"><div class="panel-head"><h2>Scorecard</h2>' + compareButton + viewOptions + '</div>' +
    (hint ? '<p class="note">' + escape(hint) + '</p>' : '') +
    (scope === 'all' ? '<p class="note">Scroll sideways to see every round.</p>' : '') +
    (currentCell ? '<p class="choice-key"><b>★</b> Highest score including bonuses <span>' +
      (column ? '× Cross out' : '0 Zero points') + '</span></p>' : '') +
    (open ? '<form data-action="score"' + (model.pendingScore ? ' novalidate' : '') +
      '><input type="hidden" name="category" value="' + escape(model.draft.category) + '">' +
      assistant + (faces ? '' : bonus) + table + (options.length ? '' : '<div class="score-actions"><button class="primary" type="submit"' +
      (canSubmit ? '' : ' disabled') + '>' + submitLabel + '</button></div>') + '</form>' : table) +
    '<p class="note">Dice pictures show examples for each category.</p></section>';
}

function standings(game, players) {
  const column = game.ruleset === 'column13';
  const sorted = players.map((player, index) => ({
    player,
    name: playerName(player, index),
    totals: gameTotals(game,player.scores),
  })).sort((a, b) => b.totals.grand - a.totals.grand);
  let rank = 0;
  const rounds = roundColumns(game);
  const rows = sorted.map(({ player, name, totals: total }, index) => {
    if (index === 0 || total.grand !== sorted[index - 1].totals.grand) rank = index + 1;
    const current = player.scores.filter(entry => entry.round === game.round).length;
    const state = game.status === 'setup' ? player.name ? 'Ready' : 'Needs a name' :
      game.status === 'finished' ? 'Finished' : column ? current + '/13 categories' : current ? 'Confirmed' : 'Pending';
    return '<tr><th scope="row"><span class="rank" aria-label="Rank ' + rank + '">' + rank + '</span>' +
      diceSetIcon(player) + avatarMarkup(player) + escape(name) + '</th><td class="total">' + total.grand + '</td><td>' + state + '</td>' +
      rounds.map(round => {
        const entries = player.scores.filter(score => score.round === round);
        return entries.length ? '<td class="locked">' + (column ? totals(entries).grand : escape(entries[0].value)) + '</td>' : emptyCell;
      }).join('') + '<td>' + total.upper + '</td><td>' + total.lower + '</td><td>' + total.upperBonus + '</td><td>' + total.extra + '</td></tr>';
  }).join('');
  const top = sorted[0]?.totals.grand ?? 0;
  const leaders = sorted.filter(entry => entry.totals.grand === top).map(entry => entry.name);
  const lead = game.status === 'finished' ? leaders.length === 1 ? 'Winner: ' : 'Tie: ' :
    leaders.length === 1 ? 'Leader: ' : 'Tied: ';
  const table = '<thead><tr><th scope="col">Player</th><th scope="col">Total</th><th scope="col">Status</th>' +
    rounds.map(round => roundHeading(game, round)).join('') +
    '<th scope="col">Upper subtotal</th><th scope="col">Lower subtotal</th><th scope="col">Upper bonus</th><th scope="col">Yahtzee bonus</th></tr></thead><tbody>' + rows + '</tbody>';
  return '<section class="hero"><h2>' + escape(roundLabel(game)) + '</h2>' + physicalTurn(game,players) +
    (players.length && game.status !== 'setup'
      ? '<p class="leader">' + lead + escape(nameList.format(leaders)) + '</p>' + scoreOutput(game, top) :
      '<p>Scores appear after players confirm a category.</p>') + '</section>' +
    '<section class="panel card-panel"><h2>Standings</h2>' +
    (players.length ? '<p class="note">Scroll sideways to see round points and bonuses.</p>' +
      scrollTable('Game standings', table, 'standings-table') : '<p>No players have joined yet.</p>') + '</section>';
}

function sharedRound(game,players) {
  return players.length && game.status!=='setup' ? soloScorecard({...game,players},players[0],game.round,null,false,{physical:'observer'}) : '';
}
function showMain(model, game, players) {
  const selected = players.find(player => player.id === model.tab);
  const tabs = button('MAIN', 'tab', { id: 'main', pressed: !selected }) +
    players.map((player, i) => button(playerName(player, i), 'tab', { id: player.id, pressed: selected === player })).join('');
  return languageChoice()+masthead(game.name, 'Physical / Scoreboard') + feedback(model) +
    '<div class="main-tools"><nav class="view-tabs" aria-label="Scoreboard views">' + tabs + '</nav>' +
    linkActions(button, 'main') + '</div>' +
    (selected ? scorecard(game, selected, { ...model, scope: 'all' }) : sharedRound(game,players)+standings(game, players));
}

export function trayPositionControl() {
  const bottom=globalThis.document?.documentElement.dataset.togetherDock==='bottom';
  return '<label>Dice tray position <select data-tray-position><option value="top">Top</option><option value="bottom"'+(bottom?' selected':'')+'>Bottom</option></select></label>';
}

export function teamMenu(game, label, controls) {
  return '<div class="team-menu"><details class="score-settings"><summary aria-label="Game menu"><span class="team-menu-label">' + escape(label) +
    '</span></summary><div class="team-menu-panel"><strong>' + escape(game.name) +
    ' · Round ' + Number(game.round) + '</strong>' + languageChoice() +
    '<button type="button" hidden data-device-alerts>Turn alerts</button><span role="status" data-alert-status></span>'+controls + '<button type="button" data-install-game>Add to Home Screen</button><a href="#">Games</a></div></details></div>';
}

function physicalBoard(model,game,player){
  if(game.status!=='playing')return game.status==='setup' || !model.data.players?.length?'':soloScorecard({...game,players:model.data.players},player,game.round,null,false,{physical:'observer',together:true});
  const column=game.ruleset==='column13';
  const history=scoresForRound(game,player.scores);
  const ownTurn=column?game.activeSlot===player.id:!player.scores.some(s=>s.round===game.round);
  const enabled=ownTurn&&!model.busy&&!model.pendingScore&&model.connection==='Live';
  const cell=k=>history.some(s=>s.category===k)?'':'<td><button type="button" class="physical-cell" data-action="physical-score" data-id="'+k+'" aria-label="Enter '+CATEGORIES[k].label+' score"'+(enabled?'':' disabled')+'>+</button></td>';
  return soloScorecard({...game,players:model.data.players||[player]},player,game.round,enabled?cell:null,false,{physical:true,together:true});
}
function showPlay(model, game, player) {
  if(game.status==='playing'){
    const active=model.data.players?.find(p=>p.id===game.activeSlot);
    const review=personalReview(game,player,scorecard(game,player,model,true),false);
    const menu=teamMenu(game,(active?.name || player.name)+' · Menu',
      '<button type="button" data-action="physical-settings">Dice color and print</button>'+
      trayPositionControl()+scorePreferenceControl()+profileEditor([player],{diceSetsEnabled:Boolean(game.readyGate)})+compareButton+review);
    const tray='<section class="together-tray physical-tray" aria-label="Physical dice">'+
      Array.from({length:5},()=>'<span class="unknown-die" aria-label="Unknown die">?</span>').join('')+menu+'</section>';
    return feedback(model)+'<div class="together-game">'+tray+physicalBoard(model,game,player)+'</div>';
  }
  return masthead(game.name, 'Player scorecard') + feedback(model) + profileEditor([player],{diceSetsEnabled:Boolean(game.readyGate)}) +
    '<details class="panel score-settings"><summary>Settings</summary>' + languageChoice()+scorePreferenceControl() + '</details>' +
    physicalBoard(model,game,player) + personalReview(game,player,scorecard(game, player, model, true),game.ruleset!=='column13');
}

export function render(model) {
  const { route, data } = model;
  if (route.kind === 'home') return home(model);
  if (route.kind === 'invalid' || model.denied) {
    return masthead('Yahtzee') + feedback(model) +
      '<section class="panel"><h2>This link is unavailable</h2><p>Open the link from your host or ask for a new one.</p>' +
      '<a class="button" href="#">Games</a></section>';
  }
  if (!data) {
    return masthead('Yahtzee') + feedback(model) + '<section class="panel"><h2>Open game</h2>' +
      button('Retry', 'retry', { disabled: model.busy }) + '</section>';
  }
  const page = route.kind === 'admin' ? showAdmin(model,data.game,data.players) :
    route.kind === 'play' ? showPlay(model,data.game,data.player) : showMain(model,data.game,data.players);
  if (model.connection !== 'Live') return page;
  const result = route.kind === 'play' ? data.roundResult : physicalRoundResult(data.game,data.players);
  if (!result) return page;
  const reopen = '<button type="button" data-podium-action="reopen">View round ' + result.round + ' results</button>';
  if (data.game.readyGate && !result.finished) {
    const readySlots = data.game.readySlots;
    const ready = route.kind === 'play' && readySlots.includes(data.player.id);
    const waiting = '<section class="panel" data-ready-area><h2>Round ' + (result.round + 1) + ' playground</h2><p>' +
      readySlots.length + ' of ' + data.game.seatCount + ' players ready</p>' +
      (route.kind === 'play' ? button(ready ? 'Ready ? waiting for players' : 'Ready','ready',
        {disabled:ready || model.busy}) : '') + '</section>';
    return (model.dismissedPodium === result.round ? waiting : '') + page +
      (model.dismissedPodium === result.round ? reopen : roundPodium({...result,countdownSeconds:model.countdownSeconds,playground:true}));
  }
  return page + (model.dismissedPodium === data.game.round ? reopen :
    roundPodium({...result,finalGame:result.finished && data.game.readyGate,canContinue:route.kind === 'admin' && !model.busy}));
}

export { escape, masthead, scorecard, standings, totals };
