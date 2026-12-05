import { CATEGORIES, escape as e, masthead, modeMenu, scorecard, standings, totals } from './views.js';
import { scoreOptions } from './js/dice-scoring.mjs';

const list = value => Object.values(value || {}).filter(item => item != null);
const display = player => player?.name || (player ? 'Player ' + (Number(player.id) + 1) : '—');
const slotOf = (game, slot) => game.players.find(player => player.id === String(slot));
const disable = disabled => disabled ? ' disabled' : '';
const attr = (key, val) => val == null ? '' : ' data-' + key + '="' + e(val) + '"';
const button = (label, action, { id, disabled, primary, pressed } = {}) =>
  '<button type="button" data-online="' + action + '"' + attr('id', id) + disable(disabled) +
  (primary ? ' class="primary"' : '') + (pressed == null ? '' : ' aria-pressed="' + Boolean(pressed) + '"') + '>' + e(label) + '</button>';

export function normalizeOnline(raw) {
  if (!raw) return null;
  return { ...raw,
    players: list(raw.players).map(player => ({ ...player, id:String(player.id), scores:list(player.scores) })),
    turnOrder:list(raw.turnOrder).map(String), events:list(raw.events).sort((a,b) => a.seq - b.seq),
    winners:list(raw.winners).map(String),
    turn: raw.turn ? { ...raw.turn, slot:String(raw.turn.slot), dice:list(raw.turn.dice), held:list(raw.turn.held) } : null
  };
}

export function onlineControls(game, state, now) {
  const turn = game?.turn;
  const active = game?.status === 'playing' && turn && state.role === 'player' && String(state.slot) === turn.slot;
  const expired = Boolean(turn?.deadlineAt && now >= turn.deadlineAt);
  const available = Boolean(active && state.online && !state.busy && !state.pending && !state.rolling &&
    now >= (turn.settlesAt || 0) && (!expired || game.settings.timeoutPolicy === 'warning'));
  return {
    active:Boolean(active), expired,
    roll:available && turn.rolls < 3 && (turn.rolls === 0 || turn.held.filter(Boolean).length < 5),
    hold:available && turn.rolls > 0 && turn.rolls < 3,
    score:available && turn.rolls > 0
  };
}

export function timerText(deadline, now) {
  if (!deadline) return 'Unlimited';
  const seconds = Math.max(0, Math.ceil((deadline-now)/1000));
  return Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
}

export function clockDisplay(turn, now) {
  const {startedAt, deadlineAt} = turn;
  const seconds = deadlineAt ? Math.max(0,Math.ceil((deadlineAt-now)/1000)) : Infinity;
  return {
    text:timerText(deadlineAt,now), warn:seconds <= 10,
    label:seconds === 0 ? 'Time expired' : seconds <= 10 ? 'Final seconds' : 'Turn time',
    progress:deadlineAt ? Math.max(0,Math.min(1,(deadlineAt-now)/Math.max(1,deadlineAt-startedAt))) : null
  };
}

export function recheckAccess(incoming, lastSequence, slot) {
  return !incoming.length || incoming[0].seq > lastSequence + 1 ||
    incoming.some(event=>event.type === 'link-rotated' && String(event.slot) === slot);
}

const policies = {warning:'Warn and keep playing',admin:'Wait for host decision','extend-only':'Wait for extra time',auto:'Automatically score at timeout'};
function select(name, label, values, chosen) {
  return '<label>' + e(label) + '<select name="' + name + '">' + Object.entries(values).map(([v,title]) =>
    '<option value="' + e(v) + '"' + (String(chosen) === v ? ' selected' : '') + '>' + e(title) + '</option>').join('') + '</select></label>';
}
function timerFields(form) {
  return '<div class="form-grid">' + select('timerSeconds','Turn timer',{0:'Unlimited',30:'30 seconds',60:'60 seconds',90:'90 seconds',120:'120 seconds'},form.timerSeconds) +
    select('timeoutPolicy','When time runs out',policies,form.timeoutPolicy) + '</div>' +
    (['admin','auto'].includes(form.timeoutPolicy) ? '<p class="note">When a timed-out turn is resolved, the server rolls once if needed and takes the highest eligible score including bonuses. Ties use the first category on the scorecard.</p>' : '');
}
function inputName(name, label, value, required = true) {
  return '<label>' + label + '<input maxlength="60" name="' + name + '" value="' + e(value) + '"' + (required ? ' required' : '') + '></label>';
}
function submit(label, disabled) {
  return '<button type="submit" class="primary"' + disable(disabled) + '>' + e(label) + '</button>';
}
function feedback(s) {
  const text = s.connection || (s.online ? 'Live' : 'Connecting');
  return '<div class="feedback"><p class="connection' + (text === 'Live' ? ' live' : '') + '" role="status">' + e(text) + '</p>' +
    (s.notice ? '<p class="notice" role="status">' + e(s.notice) + '</p>' : '') +
    (s.pending && !s.busy ? button('Check action','retry') : '') +
    (s.copyLink ? button('Copy link','copy') : '') + '</div>';
}
function create(s) {
  const form = s.form;
  return masthead('Yahtzee Live') + (s.notice ? feedback(s) : '') + '<section class="panel"><h2>Create a game</h2>' + modeMenu(true,true) +
    '<form data-online-form="create"><div class="form-grid">' + inputName('gameName','Game name',form.gameName) +
    select('rounds','Game length',{13:'13 rounds · Classic',10:'10 rounds · Casual',6:'6 rounds · Quick'},form.rounds) + '</div>' +
    timerFields(form) + '<p class="note">Each player gets up to three rolls per turn. Scores and turns update for everyone.</p>' +
    submit('Create online game',s.busy || s.pending) + '</form></section>';
}
function management(s) {
  const game = s.game, setup = game.status === 'setup', blocked = s.busy || s.pending || !s.online;
  const order = game.turnOrder.length ? game.turnOrder : game.players.map(p => p.id);
  const rows = order.map((id, i) => {
    const player = slotOf(game,id);
    return '<li><div><span class="rank">' + (i+1) + '</span><strong>' + e(display(player)) +
      '</strong>' + (!player?.name ? '<span class="note"> · Needs a name</span>' : '') + '</div><div class="controls">' +
      (setup && i > 0 ? button('Move up','up',{id,disabled:blocked}) : '') +
      (setup && i < order.length-1 ? button('Move down','down',{id,disabled:blocked}) : '') +
      (s.links[id] ? button('Share player link','share-player',{id,disabled:blocked}) : '') +
      button('Replace link','rotate',{id,disabled:blocked}) + '</div></li>';
  }).join('');
  return '<section class="panel"><h2>' + (setup ? 'Players and turn order' : 'Player links') + '</h2>' +
    '<ul class="game-list">' + rows + '</ul>' + (setup ? '<form data-online-form="add" class="add-form">' +
      inputName('playerName','Player name (optional)',s.form.playerName,false) + submit('Add player',blocked || game.players.length >= 20) + '</form>' : '') +
    '<p class="note">Share invitations privately when created. Bookmark your host link. Replace a missing invitation to revoke its previous link.</p>' +
    '<div class="controls"><a class="button" href="#online/main/' + e(game.id) + '">View MAIN</a>' + button('Share MAIN link','share-main') +
    button('Share admin link','share-admin') + '</div></section>' +
    (setup ? '<section class="panel"><h2>Turn settings</h2><form data-online-form="settings">' +
      timerFields(s.form) + submit('Save settings',blocked) + '</form></section><div class="online-start">' +
      button('Start game','start',{primary:true,disabled:blocked || game.players.length < 2 || game.players.some(p=>!p.name)}) + '</div>' :
      game.status === 'playing' && game.settings.timerSeconds > 0 ? '<section class="panel"><h2>Turn time</h2><div class="controls">' +
      button('Extend by 30 seconds','extend',{disabled:blocked}) + (game.settings.timeoutPolicy === 'admin' && game.turn?.timedOut ?
        button('Resolve timed-out turn','resolve-timeout',{disabled:blocked}) : '') + '</div></section>' : '');
}
function compactScores(game) {
  return '<ul class="online-runners" aria-label="Player scores">' + game.players.map(p =>
    '<li' + (p.id === game.turn?.slot ? ' class="at-table"' : '') + '><span>' + e(display(p)) + '</span><strong>' + totals(p.scores).grand +
    '</strong><small>' + p.scores.length + '/' + game.max_rounds + ' scored</small></li>').join('') + '</ul>';
}
function lastConfirmation(game) {
  const event = [...game.events].reverse().find(item=>item.type === 'score-confirmed');
  if (!event) return '';
  const {category,value} = event.score;
  const bonuses = game.events.filter(item=>item.type === 'bonus-awarded' && item.turnId === event.turnId)
    .map(item=>' · +' + Number(item.bonus) + (item.bonusType === 'upper' ? ' upper bonus' : ' Yahtzee bonus')).join('');
  return '<p class="online-last" role="status">' + e(display(slotOf(game,event.slot))) + ' locked ' + e(CATEGORIES[category].label) +
    ' · ' + Number(value) + (value === 1 ? ' point' : ' points') + bonuses + (event.timedOut ? ' · Timeout' : '') + '</p>';
}
function categoryProgress(player) {
  const labels = ['1','2','3','4','5','6','3K','4K','FH','SS','LS','Y','C'];
  return '<span class="category-progress" aria-hidden="true">' + labels.map((label,i) => {
    const locked = player.scores.some(score=>score.category === i);
    return '<span' + (locked ? ' class="filled"' : '') + ' title="' + CATEGORIES[i].label +
      (locked ? ' · locked' : ' · unused') + '">' + (locked ? '✓ ' : '') + label + '</span>';
  }).join('') + '</span>';
}
function previewBonus(scores, option) {
  const upper = totals(scores).upper;
  return (option.extra ? ' + 100 Yahtzee bonus' : '') +
    (option.category < 6 && upper < 63 && upper + option.value >= 63 ? ' + 35 upper bonus' : '');
}
function proposed(game, turn) {
  if (!turn.selection) return '';
  const {category,value,extra} = turn.selection;
  return '<p class="online-proposal" aria-live="polite"><strong>Proposed</strong> ' + e(CATEGORIES[category].label) +
    ' · ' + value + (value === 1 ? ' point' : ' points') + previewBonus(slotOf(game,turn.slot).scores,{category,value,extra}) + '</p>';
}
function options(s, active, controls) {
  const {game} = s, turn = game.turn;
  if (!turn.rolls || turn.dice.length !== 5) return '';
  const allowed = new Map(scoreOptions(turn.dice,active.scores).map(o=>[o.category,o]));
  const rows = CATEGORIES.map(({label},i) => {
    const record = active.scores.find(row => row.category === i);
    const option = allowed.get(i);
    const points = option ? option.value + ' pts' + previewBonus(active.scores,option) : record ? 'Locked · ' + record.value : 'Joker rule';
    return '<button type="button" data-online="select"' + attr('id',i) + ' aria-pressed="' +
      (turn.selection?.category === i) + '"' + disable(!controls.score || !option) +
      '><span>' + e(label) + '</span><strong>' + e(points) + '</strong></button>';
  }).join('');
  return '<section class="panel"><h2>Choose a category</h2>' + proposed(game,turn) + '<div class="online-options">' + rows +
    '</div>' + button('Confirm score','confirm',{primary:true,disabled:!controls.score || !turn.selection}) +
    '<p class="note">Confirming locks this score and passes the dice.</p></section>';
}
function table(s) {
  const {game} = s, turn = game.turn;
  const active = slotOf(game, turn.slot), next = slotOf(game,turn.nextSlot), controls = onlineControls(game,s,s.now);
  const label = controls.active ? 'Your turn' : 'Watching ' + display(active);
  return '<section class="online-turn"><div class="online-hud"><div><p>Round ' + game.round + ' of ' + game.max_rounds + '</p><h2>' +
    e(label) + '</h2><p>' + (controls.active ? e(display(active)) + ' · ' : '') + (next ? 'Next · ' + e(display(next)) : 'Final turn') +
    '</p></div><div class="online-clock"><time data-online-clock>' + timerText(turn.deadlineAt,s.now) + '</time>' +
    '<small data-clock-label>Turn time</small></div></div><progress data-clock-progress max="1" value="1" aria-label="Time remaining"></progress>' +
    '<div data-online-table></div></section>' + compactScores(game) + lastConfirmation(game) +
    (controls.active ? options(s,active,controls) : proposed(game,turn));
}
function history(s) {
  const {game} = s;
  if (s.route.kind === 'play' && game.status !== 'finished') {
    const player = slotOf(game,s.slot);
    return '<details class="panel" data-score-review><summary>My scorecard · ' + (player?.scores.length || 0) + ' categories locked' +
      (player ? categoryProgress(player) : '') + '</summary>' +
      (player ? scorecard(game,player,{scope:'all',draft:{}}) : '') + '</details>';
  }
  const player = slotOf(game,s.tab);
  return '<nav class="view-tabs" aria-label="Scoreboard views">' + button('MAIN','tab',{id:'main',pressed:!player}) +
    game.players.map(p=>button(display(p),'tab',{id:p.id,pressed:p.id === s.tab})).join('') + '</nav>' +
    (player ? scorecard(game,player,{scope:'all',draft:{}}) : standings(game,game.players));
}

export function renderOnline(s) {
  if (s.unavailable || s.denied) return masthead('Online game','Online dice') + feedback(s) +
    '<section class="panel"><h2>' + (s.denied ? 'This link is unavailable' : 'Online play is unavailable on this site') +
    '</h2><a class="button" href="#">Games</a></section>';
  if (s.route.kind === 'home') return create(s);
  const game = s.game;
  if (!game) return masthead('Online game','Online dice') + feedback(s) + (!s.busy ? button('Reconnect','refresh') : '');
  const admin = s.route.kind === 'admin', play = s.route.kind === 'play';
  const head = masthead(game.name,admin ? 'Online · Host' : play ? 'Online · Player' : 'Online · MAIN') + feedback(s) +
    (s.publicOnly && game.status !== 'finished' ? '<p class="notice">View only. The game server is unavailable on this site.</p>' : '');
  if (game.status === 'setup') {
    return head + (admin ? management(s) : '<section class="panel"><h2>Waiting for the host</h2>' + compactScores(game) +
      (play ? '<form data-online-form="name">' + inputName('displayName','Display name',s.form.displayName ?? slotOf(game,s.slot)?.name) +
      submit('Save name',s.busy || !s.online) + '</form>' : button('Share MAIN link','share-main')) + '</section>');
  }
  return head + (game.status === 'playing' && game.turn ? table(s) : '') + (admin ? management(s) : '') +
    (!admin && !play ? '<div class="controls online-share">' + button('Share MAIN link','share-main') + '</div>' : '') + history(s) +
    (game.status === 'finished' && s.hadTable ? '<div data-online-table></div>' : '');
}
