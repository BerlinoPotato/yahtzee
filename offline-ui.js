import {strategies} from './js/robot-strategy.mjs';
import './js/score-compare.js';
import {createDiceAudio} from './dice-audio.js';
import {robots, createOfflineGame, loadOfflineGame, applyOfflineAction, offlineScoreOptions} from './offline-game.js';
import {createOfflinePlacement} from './offline-placement.js';
import {mountDiceTable} from './dice-table.js';
import {choiceCells, soloScorecard, soloRoundHistory, installOfflineCategoryHelp} from './views.js';
import {gameTotals, scoresForRound} from './js/dice-scoring.mjs';
import {offlineFinish,offlineDiceSetId} from './js/dice-sets.mjs';
import {mountFinishEditor} from './offline-profile.js';
import {escape} from './js/html.js';

const el = id => document.getElementById(id);
const setup = el('offline-setup'), match = el('offline-match'), card = el('offline-card');
const roundPanel = el('offline-round'), tableHost = el('offline-table');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const settings = el('offline-settings'), robotForm = el('robot-form');
const roster = robotForm.elements.robot;
const mountOfflinePlacement = createOfflinePlacement(document);
const finishEditor = mountFinishEditor(robotForm);
installOfflineCategoryHelp(card);
let game, table, selected, viewRound, replacing = false, busy = false;
let restartSnapshot;
const strategyIcons = [
 ['#356492','<path d="M12 3v17M7 21h10M3 6h18M5 6l-4 9h8L5 6m14 0-4 9h8l-4-9"/><path fill="currentColor" d="M1 15q4 6 8 0m6 0q4 6 8 0"/><circle cx="12" cy="6" r="2" fill="currentColor"/>'],
 ['#22745e','<path fill="currentColor" fill-opacity=".15" d="M12 2 3.5 5v6Q4 18 12 22q8-4 8.5-11V5Z"/><path d="M12 6v11"/>'],
 ['#b8411d','<path fill="currentColor" fill-opacity=".16" d="M12 22C2 22 2 12 7 7q0 4 2 4 4-5 2-10 7 4 6 11l3-4c3 8-1 14-8 14Z"/><path fill="currentColor" d="M12 21q-5-1 0-7 5 6 0 7Z"/>'],
 ['#9c472b','<circle cx="11" cy="13" r="9"/><circle cx="11" cy="13" r="5"/><path d="M11 13 21 3m-4 4V4l3-3v3h3l-3 3Z" fill="currentColor"/>'],
 ['#704ba0','<path fill="currentColor" d="M14 2 4 14h7l-1 8 10-13h-7Z"/>'],
 ['#906100','<path d="M6 5H2q0 8 6 8m10-8h4q0 8-6 8M12 16v4m-5 1h10"/><path d="M6 3h12v5q0 8-6 8T6 8Z" fill="currentColor" fill-opacity=".19"/><path d="M12 6v5m-1-4 1-1"/>']
];

const strategyNames = ['Balanced','Conservative','Aggressive','Bonus Hunter','Opportunist','Competitive'];
const setupForm = setup.querySelector('form');
const robotCount = setupForm.elements.robotCount;
const choices = el('robot-choices');
// All strings in these templates are fixed setup labels, never profile names.
function strategyChoices(name,group,original=false) {
  return `
  <fieldset class="robot-options"><legend>${name}</legend>
    ${strategies.map((id,j)=>{
      const [color,paths] = strategyIcons[j];
      return `<label><input type="radio" name="${group}" value="${id}" aria-label="${strategyNames[j]}" ${j===0?'checked':''}>
        <span aria-hidden="true"><svg focusable="false" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"
          style="color:${color}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${paths}</svg>${strategyNames[j]}</span></label>`;
    }).join('')}
    ${original ? '<label class="original"><input type="radio" name="robotStrategy" value="original" aria-label="Original"><span>Original</span></label>' : ''}
  </fieldset>`;
}
choices.innerHTML = robots.map((name,i)=>strategyChoices(name,'style'+i)).join('');
function showRobotChoices() {
  [...choices.children].forEach((group,i)=>{
    group.hidden = group.disabled = i >= Number(robotCount.value);
  });
}
el('robot-counts').onchange = showRobotChoices;
showRobotChoices();

let rollAt = 0, settlesAt = 0, timer, botPaused = false;

const menu = el('offline-menu');
const layout = el('offline-layout');
const tone = el('offline-tray-tone'), speed = el('offline-roll-speed');
const center = el('offline-center-dice'), scale = el('offline-focus-scale');
const trayColors = {mist:'#dceaf1', linen:'#f2eee4', lilac:'#edeaf3'};
const preferenceKey = 'yahtzee.offline.tableOptions';
let options = {};
try { options = JSON.parse(localStorage.getItem(preferenceKey)) || {}; } catch { /* Device storage is optional. */ }
for (const control of [tone, speed, center, layout]) {
  if ([...control.options].some(option => option.value === options[control.id])) control.value = options[control.id];
}
if (Number.isInteger(options.scale) && options.scale >= 10 && options.scale <= 100) scale.value = options.scale;
const compare = el('offline-compare');
compare.setAttribute('aria-pressed', String(options.compare === true));
function syncStatusColor() {
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.body).getPropertyValue('--offline-status-color').trim();
}
settings.addEventListener('click',event=>{
  if(event.target.closest('button[data-dock]')) syncStatusColor();
});
function applyPreferences() {
  document.body.dataset.layout = layout.value;
  el('app').toggleAttribute('data-comparing', compare.getAttribute('aria-pressed') === 'true');
  document.documentElement.style.setProperty('--offline-tray-color', trayColors[tone.value]);
  syncStatusColor();
  el('offline-size-label').textContent = scale.value + '%';
}
function storePreferences() {
  applyPreferences();
  const values = {scale:Number(scale.value), compare:compare.getAttribute('aria-pressed') === 'true'};
  for (const control of [tone,speed,center,layout]) values[control.id] = control.value;
  try { localStorage.setItem(preferenceKey,JSON.stringify(values)); } catch { /* Retain choices for this session. */ }
}
applyPreferences();
for (const control of [tone,speed,center,layout,scale]) control.addEventListener('input',storePreferences);

function report(message = '') {
  el('offline-error').textContent = message;
  el('offline-error').hidden = !message;
}

function turnId(saved) {
  return saved?.turn ? [saved.id,saved.round,saved.ordinal,saved.turn.slot].join('/') : '';
}

function setGame(next, localAction = false) {
  if (next?.id !== game?.id) {
    table?.destroy();
    table = null;
    replacing = false;
    restartSnapshot = undefined;
  }
  if (game?.round !== next?.round || game?.id !== next?.id) viewRound = next?.round;
  const sameTurn = next?.turn && turnId(next) === turnId(game);
  const rolled = sameTurn && next.turn.rolls > game.turn.rolls;
  if (!sameTurn || rolled || !localAction) {
    selected = undefined;
    rollAt = rolled && localAction ? Date.now() : 0;
    settlesAt = rollAt ? rollAt + (motion.matches ? 80 : speed.value === 'slow' ? 2400 : 900) : 0;
  }
  game = next;
}

function drawCard(available) {
  const history = el('offline-history');
  if (history.dataset.round !== String(game.round)) {
    history.innerHTML = soloRoundHistory(game.round,viewRound);
    history.dataset.round = String(game.round);
  }
  const picker = history.querySelector('select');
  if (picker) picker.value = viewRound === game.round ? 'main' : 'round-' + viewRound;
  const human = game.players[0];
  const choose = available && viewRound === game.round && game.turn?.rolls ?
    choiceCells(game, scoresForRound(game,human.scores), offlineScoreOptions(game), selected,{online:true,disabled:busy,oneTap:false,offline:true}) : null;
  const scroll = card.querySelector('.score-scroll')?.scrollLeft || 0;
  card.innerHTML = soloScorecard({...game,max_rounds:game.rounds},human,viewRound,choose,false,{offline:true});
  card.querySelector('.score-scroll').scrollLeft = scroll;
}

function sizeCard() {
  const scoreTable = card.querySelector('table');
  if (scoreTable && !match.hidden) {
    const workspace = el('app');
    const tableTop = scoreTable.getBoundingClientRect().top;
    if (el('offline-rail').hasAttribute('data-player-rail')) {
      // Measure both edges in workspace coordinates, including any scrolled content.
      const available = workspace.getBoundingClientRect().bottom - tableTop - workspace.scrollTop;
      card.style.setProperty('--offline-table-space', available + 'px');
    } else {
      card.style.setProperty('--offline-card-top', (tableTop + window.scrollY) + 'px');
    }
  }
}
window.addEventListener('resize', sizeCard);
matchMedia('(orientation:landscape) and (max-height:600px)').addEventListener('change',()=>{if (game) draw()});
const cardLayout = new ResizeObserver(sizeCard);
for (const id of ['app','offline-readiness','offline-error','offline-rail']) {
  cardLayout.observe(el(id));
}
let profileSnapshot;
function loadProfile() {
  profileSnapshot = {id:game.id,version:game.version};
  const player = game.players.find(p => p.id === roster.value);
  if (!player) return;
  robotForm.elements.robotName.value = player.name;
  const strategy = el('profile-strategy');
  strategy.hidden = !player.robot;
  strategy.innerHTML = player.robot ? strategyChoices('Strategy','robotStrategy',!player.strategy || player.originalStrategyAvailable) : '';
  if (player.robot) robotForm.elements.robotStrategy.value = player.strategy ?? 'original';
  robotForm.classList.toggle('editing',player.robot);
  finishEditor.load(player.diceSet,player);
  el('robot-status').textContent = '';
}
function openSettings(playerId) {
  if (settings.open || !game) return;
  clearTimeout(timer);
  roster.replaceChildren(...game.players.map(p=>new Option(p.name,p.id)));
  if (typeof playerId === 'string') roster.value = playerId;
  loadProfile();
  if (table) el('offline-preferences').replaceChildren(table.settingsControls);
  settings.showModal();
  settings.scrollTop = typeof playerId === 'string'
    ? robotForm.offsetTop - settings.querySelector('header').offsetHeight - 12 : 0;
}
roster.onchange = loadProfile;
el('close-settings').onclick = ()=>settings.close();
settings.addEventListener('close', draw);
el('restart-game').onclick = () => {
  if (busy || !game) return;
  restartSnapshot = {id:game.id,version:game.version};
  replacing = true;
  table?.destroy();
  table = null;
  rollAt = settlesAt = 0;
  settings.close();
  const fields = setup.querySelector('form').elements;
  fields.playerName.value = game.players[0].name;
  fields.robotCount.value = String(game.players.length - 1);
  game.players.slice(1).forEach((player,i)=>{
    fields['style'+i].value = player.strategy ?? 'balanced';
  });
  showRobotChoices();
  fields.rounds.value = String(Math.min(100,game.rounds));
  draw();
  fields.playerName.focus({preventScroll:true});
};
let menuAnchor;
function placeMenu() {
  if (!menu.open || !menuAnchor?.isConnected) return;
  const anchor = menuAnchor.getBoundingClientRect();
  const clamp = (value, max) => Math.max(4,Math.min(max-4,value));
  menu.style.left = clamp(anchor.right-menu.offsetWidth,innerWidth-menu.offsetWidth)+'px';
  const top = anchor.top-menu.offsetHeight-4;
  menu.style.top = clamp(top >= 4 ? top : anchor.bottom+4,innerHeight-menu.offsetHeight)+'px';
}
function openMenu(anchor) {
  if (menu.open || settings.open) return;
  clearTimeout(timer);
  menuAnchor = anchor;
  menu.showModal();
  placeMenu();
}
window.addEventListener('resize',placeMenu);
menu.addEventListener('close',draw);
menu.addEventListener('click',event=>{
  if (event.target !== menu) return;
  const box = menu.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) menu.close();
});
el('offline-show').onclick = ()=>{menu.close();table?.openFocus()};
el('offline-options').onclick = ()=>{menu.close();openSettings()};
compare.onclick = ()=>{
  compare.setAttribute('aria-pressed',String(compare.getAttribute('aria-pressed') !== 'true'));
  storePreferences();
  menu.close();
};
let sampleAudio;
el('offline-play-call').onclick = async ()=>{
  if (table) { table.announceYahtzee(); return; }
  if (!sampleAudio) {
    let storage;
    try { storage = window.localStorage; } catch { /* Device storage is optional. */ }
    sampleAudio = createDiceAudio({storage});
  }
  const sound = sampleAudio;
  if (sound.preferences.enabled && sound.preferences.volume && await sound.unlock()) await sound.playRecording('shout');
};
robotForm.onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const action = {type:'player-profile',id:roster.value,name:robotForm.elements.robotName.value,...finishEditor.selection()};
  if (robotForm.elements.robotStrategy) action.robotStrategy = robotForm.elements.robotStrategy.value;
  const saved = await save(()=>applyOfflineAction(profileSnapshot,action));
  if (saved) {
    roster.selectedOptions[0].textContent = game.players.find(p=>p.id===action.id).name;
    loadProfile();
    el('robot-status').textContent = 'Saved';
  } else {
    const previousId = roster.value;
    roster.replaceChildren(...game.players.map(p=>new Option(p.name,p.id)));
    if ([...roster.options].some(option=>option.value===previousId)) roster.value=previousId;
    loadProfile();
    el('robot-status').textContent = el('offline-error').textContent;
  }
};

function drawRound() {
  const finished = game.status === 'finished';
  const standings = [...game.history.at(-1).standings].sort((a,b)=>b.runningTotal-a.runningTotal);
  const names = game.players.map(player=>player.name);
  const winners = finished ? game.winners.map(id=>names[Number(id)]) : [];
  const title = finished ? 'Match finished' : 'Round ' + game.round + ' complete';
  const outcome = winners.length ? '<p>' + escape(winners.join(' & ')) + (winners.length === 1 ? ' wins.' : ' tie for first.') + '</p>' : '';
  const results = '<ol>' + standings.map(({id,total,runningTotal})=>'<li><strong>' + escape(names[Number(id)]) +
    '</strong> · ' + total + ' this round · ' + runningTotal + ' overall</li>').join('') + '</ol>';
  let controls;
  if (finished) controls = '<button id="new-match" type="button">New match</button>';
  else {
    const more = game.round === game.rounds ?
      '<label>Additional rounds<input name="additional" type="number" inputmode="numeric" min="1" max="50" value="1" required></label>' : '';
    controls = '<form>' + more + '<button class="primary" type="submit">Continue match</button></form>' +
      '<div class="controls"><button id="finish-match" type="button">Finish match</button></div>';
  }
  controls += '<button type="button" id="round-settings">Settings</button>';
  roundPanel.innerHTML = '<h2>' + title + '</h2>' + outcome + results + controls;
}

function draw() {
  clearTimeout(timer);
  setup.hidden = Boolean(game) && !replacing;
  match.hidden = !game || replacing;
  el('cancel-new').hidden = !replacing;
  const restarting = replacing && Boolean(restartSnapshot);
  el('restart-details').hidden = !restarting;
  el('cancel-new').textContent = restarting ? 'Resume current game' : 'Back to result';
  setup.querySelector('[type="submit"]').textContent = restarting ? 'Start new match' : 'Start match';
  if (match.hidden) { syncStatusColor(); return; }
  const {turn} = game, human = game.players[0], player = turn && game.players[Number(turn.slot)];
  const current = viewRound === game.round;
  const back = el('offline-return-current');
  back.hidden = current;
  if (!current) back.textContent = 'Viewing round ' + viewRound + ' \u00b7 Return to round ' + game.round;
  const active = Boolean(current && turn && !player.robot);
  const remaining = Math.max(0,settlesAt-Date.now());
  const available = active && !remaining && !busy;
  el('offline-score').textContent = gameTotals(game,human.scores).grand;
  el('offline-title').textContent = turn ? active ? 'Your turn' : player.name + ' is playing' : game.status === 'finished' ? 'Final score' : 'Round result';
  el('offline-progress').textContent = 'Round ' + game.round + ' of ' + game.rounds + (turn ? ' · Turn ' + game.ordinal + ' of 13' : '');
  el('offline-rail').toggleAttribute('data-player-rail',Boolean(turn));
  syncStatusColor();
  tableHost.hidden = !turn || !current;
  roundPanel.hidden = Boolean(turn) || !current;
  if (turn) {
    if (sampleAudio) { sampleAudio.dispose(); sampleAudio = null; }
    if (!table) table = mountDiceTable(tableHost,{mountPlacement:mountOfflinePlacement,allowOneTap:false,onSettings:openSettings,onOpenerMenu:openMenu,
      onThrow:()=>act({type:'roll'}), onSelect:index=>act({type:'hold',index})
    });
    table.render({version:game.version,active,focusAvailable:current,focusSize:Number(scale.value),
      autoFocus:center.value === 'all' || (active && center.value === 'mine'),activeName:player.name,turnId:turnId(game), rollId:turn.rolls ? turnId(game)+'/'+turn.rolls : '',
      dice:turn.dice,held:turn.held,rollsRemaining:3-turn.rolls,canRoll:available && turn.rolls<3 && !turn.held.every(Boolean),
      canHold:available && turn.rolls>0 && turn.rolls<3,rollAt,settlesAt,rollMs:settlesAt-rollAt,
      waitingPlayer:turn.rolls ? null : {...player,own:active},diceSet:offlineDiceSetId(player.diceSet),finish:offlineFinish(player),secondsLeft:null});
    if (remaining) timer = setTimeout(draw,remaining+10);
    else if (current && player.robot && !busy && !botPaused && !document.hidden && !settings.open && !menu.open) {
      timer = setTimeout(()=>act({type:'robot'}),motion.matches ? 45 : 320);
    }
  } else {
    table?.closeFocus();
    drawRound();
  }
  drawCard(active && !remaining);
  sizeCard();
}

async function refresh() {
  if (busy) return;
  busy = true;
  if (game?.turn) draw();
  try {
    const latest = await loadOfflineGame();
    if (!game || latest?.id !== game.id || latest?.version !== game.version) setGame(latest);
    botPaused = false;
    report();
  } catch (error) {
    botPaused = true;
    report('Could not open the saved match. ' + error.message + ' Reload to try again.');
    if (!game) { setup.hidden = true; return; }
  } finally {
    busy = false;
    el('offline-loading').hidden = true;
  }
  draw();
}

async function save(operation, robot = false) {
  if (busy) return;
  busy = true;
  clearTimeout(timer);
  if (game?.turn && !robot) draw();
  try {
    const next = await operation();
    setGame(next,true);
    report();
    return true;
  } catch (error) {
    report(error.message);
    try {
      const latest = await loadOfflineGame();
      const changed = latest?.id !== game?.id || latest?.version !== game?.version;
      setGame(latest);
      botPaused = robot && !changed;
    } catch {
      botPaused = true;
    }
    if (botPaused) report(error.message + ' Reload to retry this turn.');
  } finally {
    busy = false;
    draw();
  }
}

function act(action) {
  if (busy || viewRound !== game.round || Date.now()<settlesAt) return;
  const before = game;
  return save(()=>applyOfflineAction(before,action),action.type === 'robot');
}

setup.querySelector('form').addEventListener('submit', event=>{
  event.preventDefault();
  if (replacing && !restartSnapshot && !confirm('Replace the finished match and its scorecards with a new match?')) return;
  const data = new FormData(event.target);
  const count = Number(data.get('robotCount'));
  const options = {playerName:data.get('playerName'),robotCount:count,rounds:Number(data.get('rounds')),
    strategies:robots.slice(0,count).map((_,i)=>data.get('style'+i))};
  save(()=>createOfflineGame(options,restartSnapshot || game,{replaceCurrent:Boolean(restartSnapshot)}));
});
el('cancel-new').onclick = ()=>{ replacing=false; restartSnapshot=undefined; draw(); };
roundPanel.addEventListener('submit',event=>{
  event.preventDefault();
  const field = event.target.elements.additional;
  act(field ? {type:'extend',rounds:Number(field.value)} : {type:'next'});
});
roundPanel.addEventListener('click',event=>{
  if (event.target.id === 'round-settings') openSettings();
  if (event.target.id === 'new-match') { replacing=true; draw(); }
  if (event.target.id === 'finish-match' && confirm('Finish this match with the current standings?')) act({type:'finish'});
});
el('offline-return-current').onclick = ()=>{
  viewRound = game.round;
  draw();
  (card.querySelector('[data-online="confirm"]') || tableHost.querySelector('[data-dice-action="roll"]'))?.focus({preventScroll:true});
};
el('offline-history').addEventListener('change',event=>{
  const value = event.target.value;
  viewRound = value === 'main' ? game.round : Number(value.slice(6));
  if (settings.open) settings.close();
  draw();
  if (viewRound !== game.round) el('offline-return-current').focus({preventScroll:true});
});
card.addEventListener('click',event=>{
  const heading = event.target.closest('th[scope="col"]');
  if (heading && heading.cellIndex >= 1 && game) {
    openSettings(game.players[heading.cellIndex-1].id);
    return;
  }
  const button = event.target.closest('button');
  if (!button || busy) return;
  if (button.dataset.online === 'select') {
    selected = Number(button.dataset.id);
    draw();
    card.querySelector('[data-online="confirm"]')?.focus({preventScroll:true});
  } else if (button.dataset.online === 'confirm') act({type:'score',category:Number(button.dataset.id)});
});
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refresh(); else clearTimeout(timer); });
window.addEventListener('pageshow',event=>{ if (event.persisted) refresh(); });
refresh();
