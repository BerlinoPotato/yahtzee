import {languageChoice} from './js/language-ui.js';
import {getOneTapScoring,scorePreferenceControl} from './client-state.js';
import {avatarMarkup} from './profile.js';
import {soloSeats,tableSeats} from './lobby.js';
import { CATEGORIES, choiceCells, escape as e, gameLengthField, linkActions, masthead, modeMenu, optionLabel, personalReview, scorecard, standings } from './views.js';
import {resultActions, soloScorecard, soloRoundHistory, compareButton,trayPositionControl,teamMenu} from './views.js';
import { scoreOptions, scoresForRound, gameTotals } from './js/dice-scoring.mjs';

const list = value => Object.values(value || {}).filter(item => item != null);
const display = player => player?.name || (player ? 'Player ' + (Number(player.id) + 1) : '—');
const slotOf = (game, slot) => game.players.find(player => player.id === String(slot));
const disable = disabled => disabled ? ' disabled' : '';
const attr = (key, val) => val == null ? '' : ' data-' + key + '="' + e(val) + '"';
const button = (label, action, { id, disabled, primary, pressed, rounds } = {}) =>
  '<button type="button" data-online="' + action + '"' + attr('id', id) + (action==='issue-code'?attr('rounds',rounds):'') + disable(disabled) +
  (primary ? ' class="primary"' : '') + (pressed == null ? '' : ' aria-pressed="' + Boolean(pressed) + '"') + '>' + e(label) + '</button>';

export function normalizeOnline(raw) {
  if (!raw) return null;
  return { ...raw,
    opening:raw.opening ? {...raw.opening,eligible:list(raw.opening.eligible).map(String),
      rolls:list(raw.opening.rolls).map(r=>({...r,slot:String(r.slot)}))} : null,
    settings:{rollDurationMs:900,...raw.settings},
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

export function rollWindow(game, offset) {
  const {turn} = game;
  const roll = [...game.events].reverse().find(event=>event.type === 'roll' && event.turnId === turn.id);
  const rollMs = roll?.durationMs || game.settings.rollDurationMs;
  const end = turn.settlesAt || 0;
  return {rollMs,rollAt:end ? (roll?.at ?? end-rollMs)-offset : 0,settlesAt:end ? end-offset : 0};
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
  if (s.route.solo || s.route.inviteSolo) {
    const invite = s.route.inviteSolo;
    return (invite?'':languageChoice())+masthead(invite ? 'Create a solo invitation' : 'Play alone') + (s.notice ? feedback(s) : '') +
      '<section class="panel lobby"><div data-seat-preview>' + soloSeats(form) + '</div><form data-online-form="create-solo"><div class="form-grid">' +
      inputName('gameName','Game name',form.gameName || 'Solo Yahtzee') +
      inputName('playerName',invite ? 'Player name' : 'Your name',form.playerName) +
      select('robotCount','Robot opponents',{1:'1 robot',2:'2 robots',3:'3 robots'},form.robotCount ?? 1) +
      gameLengthField(form.rounds) +
      '</div>' + submit(invite ? 'Create private game' : 'Start solo game',s.busy || s.pending) + '</form></section>' +
      (invite ? '<a href="#online">Back to online games</a>' : '<button type="button" data-auth="logout">Sign out</button>');
  }
  return masthead('Yahtzee') + (s.notice ? feedback(s) : '') + '<section class="panel lobby">' + tableSeats([],'Create a game') + modeMenu(true,true) +
    '<form data-online-form="create"><div class="form-grid">' + inputName('gameName','Game name',form.gameName) +
    gameLengthField(form.rounds) + '</div><details class="lobby-options"><summary>Turn settings</summary>' + timerFields(form) + select('rollDurationMs','Roll speed',{1000:'1 second',2000:'2 seconds',3000:'3 seconds'},form.rollDurationMs||1000) + '</details>' +
    submit('Create online game',s.busy || s.pending) + '</form></section><a class="button" href="#online/solo-invite">Create a solo invitation</a>';
}
function management(s) {
  const game = s.game, setup = game.status === 'setup', blocked = s.busy || s.pending || !s.online;
  const order = game.turnOrder.length ? game.turnOrder : game.players.map(p => p.id);
  const rows = order.map((id, i) => {
    const player = slotOf(game,id);
    return '<li><div><span class="rank">' + (i+1) + '</span><strong>' + e(display(player)) +
      '</strong>' + avatarMarkup(player) +
      (setup && automaticRoom(s) ? '<span class="arrival">' + (game.readySeats?.[id] ? 'Ready' : 'Waiting') + '</span>' : '') +
      (!player?.name ? '<span class="note"> · Needs a name</span>' : '') + '</div><div class="controls">' +
      (setup && i > 0 ? button('Move up','up',{id,disabled:blocked}) : '') +
      (setup && i < order.length-1 ? button('Move down','down',{id,disabled:blocked}) : '') +
      (s.links[id] ? linkActions(button,'player',{id,disabled:blocked,rounds:game.max_rounds}) :
        !player?.robot && (!game.solo || game.soloInvitation) ? '<small>Replace this link once to share it again.</small>' : '') +
      (player?.robot || (game.solo && !game.soloInvitation) ? '' : button('Replace link','rotate',{id,disabled:blocked})) + '</div></li>';
  }).join('');
  return '<section class="panel' + (setup ? ' lobby' : '') + '">' + (setup ? tableSeats(order.map(id=>slotOf(game,id)), 'Players and turn order') : '<h2>Player links</h2>') +
    '<ul class="game-list">' + rows + '</ul>' + (setup ? '<form data-online-form="add" class="add-form">' +
      inputName('playerName','Player name (optional)',s.form.playerName,false) + submit('Add player',blocked || game.players.length >= 20) + '</form>' : '') +
    '<p class="note">Share player invitations privately. Admin and MAIN links require an approved Google account. Replacing a player invitation revokes the old link.</p>' +
    '<div class="controls"><a class="button" href="#online/main/' + e(game.id) + '">View MAIN</a>' + linkActions(button,'main') +
    linkActions(button,'admin') + (s.profiles && game.players.length ? button('Player profiles','profiles') : '') + '</div></section>' + (s.role === 'admin' ? resultActions(button) : '') +
    (setup ? '<section class="panel"><h2>Turn settings</h2><form data-online-form="settings">' +
      timerFields(s.form) + submit('Save settings',blocked) + '</form></section><div class="online-start">' +
      button('Start game','start',{primary:true,disabled:blocked || game.players.length < 2 || game.players.some(p=>!p.name)}) + '</div>' :
      game.status === 'playing' && game.settings.timerSeconds > 0 ? '<section class="panel"><h2>Turn time</h2><div class="controls">' +
      button('Extend by 30 seconds','extend',{disabled:blocked}) + (game.settings.timeoutPolicy === 'admin' && game.turn?.timedOut ?
        button('Resolve timed-out turn','resolve-timeout',{disabled:blocked}) : '') + '</div></section>' : '');
}
function compactScores(game) {
  const progress = p => game.ruleset === 'column13' ? scoresForRound(game,p.scores).length + '/13 categories' :
    p.scores.length + '/' + game.max_rounds + ' scored';
  return '<ul class="online-runners" aria-label="Player scores">' + game.players.map(p =>
    '<li' + (p.id === game.turn?.slot ? ' class="at-table"' : '') + '><span>' + avatarMarkup(p) + e(display(p)) + (p.robot ? ' &middot; Robot' : '') + '</span><strong>' + gameTotals(game,p.scores).grand +
    '</strong><small>' + progress(p) + '</small></li>').join('') + '</ul>';
}
export function confirmationDice(event, events, now) {
  const until = event.at + 1500;
  if (!Number.isFinite(until) || now >= until || event.at > now + 1500) return null;
  const previousRoll = !event.dice && [...events].reverse().find(item => item.type === 'roll' &&
    item.turnId === event.turnId && item.seq < event.seq);
  const faces = list(event.dice || previousRoll?.dice);
  return faces.length === 5 && faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6)
    ? {faces,until} : null;
}
function lockedScore(player, score) {
  return e(display(player)) + (score.crossed ? ' crossed out ' : ' locked ') + e(CATEGORIES[score.category].label) +
    ' · ' + Number(score.value) + (score.value === 1 ? ' point' : ' points');
}
function recentScores(game) {
  if (!game.solo) return '';
  const rows = game.players.filter(player => player.scores.length).map(player => {
    const score = player.scores.at(-1);
    return '<li>' + lockedScore(player,score) + ' · R' + Number(score.round) + '</li>';
  });
  return rows.length ? '<details class="recent-scores"><summary>Recent scores</summary><ul>' + rows.join('') + '</ul></details>' : '';
}
function lastConfirmation(game) {
  const event = [...game.events].reverse().find(item=>item.type === 'score-confirmed');
  if (!event) return '';
  const bonuses = game.events.filter(item=>item.type === 'bonus-awarded' && item.turnId === event.turnId)
    .map(item=>' · +' + Number(item.bonus) + (item.bonusType === 'upper' ? ' upper bonus' : ' Yahtzee bonus')).join('');
  return '<p class="online-last" role="status">' + lockedScore(slotOf(game,event.slot),event.score) + bonuses +
    (event.timedOut ? ' · Timeout' : '') + '</p>';
}
function proposed(game, turn) {
  if (!turn.selection) return '';
  const {category,value,extra} = turn.selection;
  return '<p class="online-proposal" aria-live="polite"><strong>Proposed</strong> ' + e(CATEGORIES[category].label) +
    ' · ' + optionLabel(game,scoresForRound(game,slotOf(game,turn.slot).scores),{category,value,extra}) + '</p>';
}
function activeChoices(s, active, controls) {
  const {game} = s, turn = game.turn;
  const settled = turn.rolls && !s.rolling && s.now >= turn.settlesAt && turn.dice.length === 5;
  const scores = scoresForRound(game,active.scores);
  return settled ? choiceCells(game,scores,scoreOptions(turn.dice,scores),turn.selection?.category,
    {online:true,offline:!game.solo && game.ruleset==='column13',disabled:!controls.score,oneTap:!game.solo && getOneTapScoring()}) : null;
}
function table(s, menuOptions) {
  const {game} = s, turn = game.turn;
  const active = slotOf(game, turn.slot), next = slotOf(game,turn.nextSlot), controls = onlineControls(game,s,s.now);
  const label = controls.active ? 'Your turn' : display(active) + '’s turn';
  const playerView = s.route.kind === 'play';
  const own = slotOf(game,s.slot);
  const railScores = playerView ? '<details class="rail-scores"><summary>Scores</summary><div>' +
    (game.solo ? compactScores(game) : '<p>Your score &middot; ' + gameTotals(game,own?.scores || []).grand + '</p>') +
    (next ? '<p>Next &middot; ' + e(display(next)) + '</p>' : '') + (game.solo ? proposed(game,turn) : '') + lastConfirmation(game) + recentScores(game) +
    (s.profiles ? button('Player profiles','profiles') : '') + '</div></details>' : '';
  const hud = '<div class="online-hud"><div><p>Round ' + game.round + ' of ' + game.max_rounds +
    (game.ruleset === 'column13' ? ' · Turn ' + Number(turn.ordinal) + ' of 13' : '') + '</p><h2>' +
    avatarMarkup(active) + e(label) + '</h2><p>' + (controls.active ? e(display(active)) + ' · ' : '') + (next ? 'Next · ' + e(display(next)) : 'Final turn') +
    '</p></div>' + (playerView && !menuOptions ? compareButton : '') + '<div class="online-clock"><time data-online-clock>' + timerText(turn.deadlineAt,s.now) + '</time>' +
    '<small data-clock-label>Turn time</small></div>' + railScores + '</div><progress data-clock-progress' + (turn.deadlineAt ? '' : ' hidden') + ' max="1" value="1" aria-label="Time remaining"></progress>';
  if (menuOptions) {
    const showRoll = controls.active && turn.rolls < 3;
    const menu = teamMenu(game,showRoll ? 'Menu' : display(active)+' · Menu',
      hud+menuOptions+compareButton+personalReview(game,own,scorecard(game,own,{scope:'all',tableOnly:true,draft:{}}),false));
    return '<section class="online-turn together-tray team-dice-row'+(showRoll?'':' menu-only')+
      '" data-player-rail><div data-online-table></div>'+menu+'</section>';
  }
  return '<section class="online-turn"'+(playerView?' data-player-rail':'')+'>'+hud+
    '<div data-online-table></div></section>' + (playerView ? '' :
      compactScores(game) + proposed(game,turn));
}
function history(s) {
  const {game} = s;
  if (s.route.kind === 'play') {
    const player = slotOf(game,s.slot);
    const controls = onlineControls(game,s,s.now);
    if (!player) return '';
    const profileAccess = p=>s.profiles && s.role==='player' && (p.id===s.slot || (game.solo&&p.robot));
    if (game.solo) {
      const selected = Number(/^round-(\d+)$/.exec(s.tab)?.[1]);
      const round = selected >= 1 && selected < game.round ? selected : game.round;
      const currentCell = round === game.round && controls.active ? activeChoices(s,player,controls) : null;
      return (game.status === 'finished' ? standings(game,game.players) : '') +
        soloRoundHistory(game.round,round,completedRound(game)) +
        soloScorecard(game,player,round,currentCell,game.status !== 'playing' && round === game.round,{profileAccess});
    }
    const order=game.turnOrder||[];
    const first=order.indexOf(player.id);
    const seats=first<0?[]:order.slice(first).concat(order.slice(0,first)).map(id=>slotOf(game,id));
    const players=seats.length===game.players.length&&seats.every(Boolean)?seats:game.players;
    const common=soloScorecard({...game,players,activeSlot:game.turn?.slot},player,game.round,
      controls.active?activeChoices(s,player,controls):null,false,{physical:'observer',together:true,profileAccess});
    if (game.status==='playing' && game.turn) return common;
    const review=scorecard(game,player,{scope:'all',tableOnly:true,draft:{}});
    return common + personalReview(game,player,review,false);
  }
  const player = slotOf(game,s.tab);
  return '<nav class="view-tabs" aria-label="Scoreboard views">' + button('MAIN','tab',{id:'main',pressed:!player}) +
    game.players.map(p=>button(display(p),'tab',{id:p.id,pressed:p.id === s.tab})).join('') + '</nav>' +
    (player ? scorecard(game,player,{scope:'all',draft:{}}) : standings(game,game.players));
}

export function completedRound(game) {
  if (game?.status === 'playing') return Math.max(0,game.round - 1);
  return ['intermission','finished'].includes(game?.status) ? game.round : 0;
}

export function onlineRoundPodium({game, role, slot, route, replayRound}) {
  const round = completedRound(game);
  if (!round || (game.status === 'playing' && replayRound !== round)) return null;
  const players = game.players.map(player => {
    const through = n => gameTotals(game, player.scores.filter(entry => entry.round <= n)).grand;
    return {name:display(player), avatar:player.avatar, total:through(round) - through(round - 1)};
  });
  const finished = game.status === 'finished';
  return {round,players,finished,canContinue:game.status === 'intermission' && (
    (role === 'admin' && route.kind === 'admin') ||
    (game.solo === true && role === 'player' && game.players.some(p => p.id === slot && !p.robot))
  )};
}

function automaticRoom(s) {
  return s.autoReadySupported && !s.game.solo;
}

export function automaticReadyRound(s) {
  const {game,route,slot} = s;
  if (!game || !automaticRoom(s) || route.kind!=='play' || s.role!=='player' ||
      !s.online || s.denied || s.busy || s.pending || game.readySeats?.[slot]) return null;
  const own = slotOf(game,slot);
  if (!own || own.robot) return null;
  if (game.status==='setup') return 0;
  return game.status==='intermission' && game.round<game.max_rounds ? game.round : null;
}

function retryReady(s, round) {
  return s.readyError===round && !s.game.readySeats?.[s.slot] ?
    '<p role="status">Readiness not confirmed.</p>' + button('Retry','retry-ready',{disabled:!s.online || s.busy || s.pending}) : '';
}

function waitingTitle(s) {
  if (!automaticRoom(s) || s.role!=='player') return 'Waiting for the host';
  if (s.game.readySeats?.[s.slot]) return 'Ready · Waiting for the host';
  if (!s.online) return 'Waiting for connection';
  return s.readyError===0 ? 'Waiting for the host' : 'Checking your seat…';
}

function readyPanel(s) {
  const game = s.game;
  if (game.status !== 'intermission' || !(game.readyRounds || s.readySupported)) return '';
  const isReady = player => Boolean(player.robot || game.readySeats?.[player.id]);
  const roster = game.players.map(player => '<li>' + avatarMarkup(player) + e(display(player)) +
    '<strong>' + (isReady(player) ? 'Ready' : 'Waiting') + '</strong></li>').join('');
  const own = game.players.find(player => player.id === s.slot);
  const ready = own && s.role === 'player' && !own.robot && !isReady(own);
  const auto = automaticRoom(s);
  return '<section class="panel ready-panel"><h2>' + (auto ? 'Round ' + (game.round+1) : 'Ready for round ' + (game.round+1) + '?') + '</h2>' +
    '<p>Play starts when everyone is ready.</p><ul class="game-list">' + roster + '</ul>' +
    (ready && auto ? retryReady(s,game.round) : ready ? button('Ready','ready',{primary:true,disabled:!s.online || s.busy || s.pending}) : '') + '</section>';
}

function soloAccount(s) {
  return (s.accountEmail ? '<p>Signed in as <strong>' + e(s.accountEmail) + '</strong></p>' : '') +
    '<button type="button" data-auth="logout">Switch Google account</button>';
}

export function renderOnline(s) {
  if (s.denied && s.route.solo && s.route.kind === 'play') {
    const missing = s.deniedStatus === 404;
    return masthead('Continue Solo game','Online dice') +
      '<section class="panel"><h2>' + (missing ? 'Game not found' : 'Check your Google account') + '</h2>' +
      '<p>' + (missing ? 'This game may have expired or been deleted.' :
        'Open this link with the same Google account you used to start the game on your other device.') +
      '</p>' + soloAccount(s) + ' <a class="button" href="#solo">Solo games</a></section>';
  }
  if (s.unavailable || s.denied) return masthead('Online game','Online dice') + feedback(s) +
    '<section class="panel"><h2>' + (s.denied ? 'This link is unavailable' : 'Online play is unavailable on this site') +
    '</h2><a class="button" href="#">Games</a></section>';
  if (s.route.kind === 'home') return create(s);
  const game = s.game;
  if (!game) return masthead('Online game','Online dice') + feedback(s) + (!s.busy ? button('Reconnect','refresh') : '');
  const admin = s.route.kind === 'admin', play = s.route.kind === 'play';
  const head = (!admin?languageChoice():'')+masthead(game.name,admin ? 'Online · Host' : play ? 'Online · Player' : 'Online · MAIN') + feedback(s) +
    (s.historyOnly && game.status !== 'finished' ? '<p class="notice">View only. The game server is unavailable on this site.</p>' : '');
  if (game.status === 'setup') {
    return head + (admin ? management(s) : '<section class="panel"><h2>' + waitingTitle(s) + '</h2>' +
      (play && automaticRoom(s) ? retryReady(s,0) : '') + (play ? '' : compactScores(game)) +
      (play ? '<form data-online-form="name">' + inputName('displayName','Display name',s.form.displayName ?? slotOf(game,s.slot)?.name) +
      submit('Save name',s.busy || !s.online) + '</form>' + (s.profiles ? button('Player profiles','profiles') : '') : linkActions(button,'main')) + '</section>');
  }
  if(play && !game.solo && game.status==='playing' && game.turn){
    const ownTurn=onlineControls(game,s,s.now).active;
    const previous=completedRound(game);
    const options=trayPositionControl()+
      '<label>Roll button position <select data-roll-position><option value="">Free placement</option><option value="tray-left">Tray left</option><option value="tray-right">Tray right</option><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></label>'+scorePreferenceControl()+(previous?button('Round '+previous+' results','round-results'):'')+
      '<button type="button" data-open-dice>Show dice</button>';
    return feedback(s)+'<div class="together-game online-together'+(ownTurn?' own-turn':'')+'">'+table(s,options)+history(s)+'</div>';
  }
  if(play && !game.solo && ['opening','intermission','finished'].includes(game.status)){
    const results=completedRound(game)?button('Results','round-results'):'';
    return feedback(s)+'<div class="together-game online-together"><div class="controls">'+results+
      '<a href="#">Games</a></div>'+history(s)+'</div>'+readyPanel(s)+lastConfirmation(game);
  }
  const previous = completedRound(game);
  const controls = onlineControls(game,s,s.now);
  const focusButton = play && controls.active && s.online ?
    '<button type="button" class="dice-focus-open" data-open-dice aria-haspopup="dialog">Show dice</button>' : '';
  const summary = previous && !(game.solo && play) ?
    '<div class="controls">' + button('Round ' + previous + ' results','round-results') + '</div>' : '';
  return head + (admin&&game.status==='opening'?button('Show draw','show-opening'):'') + readyPanel(s) + summary + (game.status === 'playing' && game.turn ? table(s) : '') +
    (game.status === 'finished' && s.hadTable ? '<div data-online-table></div>' : '') +
    (play && game.status === 'playing' ? '' : lastConfirmation(game) + recentScores(game)) + (admin ? management(s) : '') +
    (!admin && !play ? '<div class="controls online-share">' + linkActions(button,'main') + '</div>' : '') + history(s) +
    (play && game.status === 'finished' && s.profiles ? button('Player profiles','profiles') : '') +
    (s.route.solo ? '<details class="panel"><summary>Google account</summary>' + soloAccount(s) +
      '</details><a class="button" href="#solo">Start another game</a>' : '') + focusButton;
}
