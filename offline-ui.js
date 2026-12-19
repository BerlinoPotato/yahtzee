import {translate} from './js/language.js';
import {installLanguage} from './js/language-ui.js';
import {createRoundUI} from './round-ui.js';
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
installLanguage();
const roundUI=createRoundUI();

const el = id => document.getElementById(id);
const setup = el('offline-setup'), match = el('offline-match'), card = el('offline-card');
const roundPanel = el('offline-round'), tableHost = el('offline-table');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const settings = el('offline-settings'), robotForm = el('robot-form');
const roster = robotForm.elements.robot;
const mountOfflinePlacement = createOfflinePlacement(document);
const finishEditor = mountFinishEditor(robotForm);
installOfflineCategoryHelp(card);
let game, table, viewRound, replacing = false, busy = false;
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
const rollDuration=()=>motion.matches?80:Number(speed.value);
const center = el('offline-center-dice'), scale = el('offline-focus-scale');
const trayColors = {mist:'#dceaf1', linen:'#f2eee4', lilac:'#edeaf3'};
const preferenceKey = 'yahtzee.offline.tableOptions';
let options = {};
try { options = JSON.parse(localStorage.getItem(preferenceKey)) || {}; } catch { /* Device storage is optional. */ }
if(options[speed.id]==='slow')options[speed.id]='2000';
if(options[speed.id]==='quick')options[speed.id]='1000';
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
  roundUI.invalidate(next?.version);
  if(next?.id!==game?.id)roundUI.closeScore();
  openingUntil=localAction&&next?.opening?.rolls.length>game?.opening?.rolls.length?Date.now()+rollDuration():0;
  if (game?.round !== next?.round || game?.id !== next?.id) viewRound = next?.round;
  const sameTurn = next?.turn && turnId(next) === turnId(game);
  const rolled = sameTurn && next.turn.rolls > game.turn.rolls;
  if (!sameTurn || rolled || !localAction) {
    rollAt = rolled && localAction ? Date.now() : 0;
    settlesAt = rollAt ? rollAt + rollDuration() : 0;
  }
  game = next;
}

// Keep generated display names separate from editable names and stored scores.
function displayName(player){
  const generated=player.defaultName??(player.robot && player.name===robots[Number(player.id)-1]);
  return generated?translate(player.name):player.name;
}
function displayGame(){
  return {...game,players:game.players.map(p=>({...p,name:displayName(p)}))};
}
document.addEventListener('player-language',()=>{
  if(!game)return;
  if(settings.open){
    const field=robotForm.elements.robotName;
    for(const option of roster.options)option.textContent=displayName(game.players[Number(option.value)]);
    if(field.value===field.defaultValue){
      field.value=field.defaultValue=displayName(game.players[Number(roster.value)]);
    }
  }
  draw();
});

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
    choiceCells(game, scoresForRound(game,human.scores), offlineScoreOptions(game), undefined,{online:true,disabled:busy,oneTap:false,offline:true}) : null;
  const scroll = card.querySelector('.score-scroll')?.scrollLeft || 0;
  card.innerHTML = soloScorecard({...displayGame(),max_rounds:game.rounds},human,viewRound,choose,false,{offline:true,profileAccess:()=>true});
  card.querySelector('.score-scroll').scrollLeft = scroll;
  for(const th of card.querySelectorAll('th[scope=col]:not(:first-child)')){
    th.tabIndex=0;
    th.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();th.click()}};
  }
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
  robotForm.elements.robotName.value = robotForm.elements.robotName.defaultValue = displayName(player);
  const strategy = el('profile-strategy');
  strategy.hidden = !player.robot;
  strategy.innerHTML = player.robot ? strategyChoices('Strategy','robotStrategy',!player.strategy || player.originalStrategyAvailable) : '';
  if (player.robot) robotForm.elements.robotStrategy.value = player.strategy ?? 'original';
  robotForm.classList.toggle('editing',player.robot);
  finishEditor.load(player.diceSet,player);
  el('robot-status').textContent = '';
}
el('finish-match').onclick=()=>{
  if(busy||!confirm(translate('Finish this match with the current standings?')))return;
  settings.close();
  act({type:'finish'});
};
function openSettings(playerId) {
  if (settings.open || !game) return;
  clearTimeout(timer);
  roster.replaceChildren(...game.players.map(p=>new Option(displayName(p),p.id)));
  if (typeof playerId === 'string') roster.value = playerId;
  loadProfile();
  if (table) el('offline-preferences').replaceChildren(table.settingsControls);
  const profileOnly=typeof playerId==='string';
  settings.classList.toggle('profile-only',profileOnly);
  el('offline-settings-heading').textContent=profileOnly?(game.players[Number(playerId)].robot?'Robot profile':'Player profile'):'Settings';
  el('close-settings').textContent=profileOnly?'Cancel':'Close';
  el('finish-match').hidden=profileOnly||game.status!=='round-complete'||viewRound!==game.round;
  settings.showModal();
  settings.scrollTop = 0;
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
  fields.playerName.dataset.edited='true';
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
  const field=robotForm.elements.robotName;
  const name=field.value===field.defaultValue?game.players[Number(roster.value)].name:field.value;
  const action = {type:'player-profile',id:roster.value,name,...finishEditor.selection()};
  if (robotForm.elements.robotStrategy) action.robotStrategy = robotForm.elements.robotStrategy.value;
  const saved = await save(()=>applyOfflineAction(profileSnapshot,action));
  if (saved) {
    roster.selectedOptions[0].textContent = displayName(game.players.find(p=>p.id===action.id));
    loadProfile();
    el('robot-status').textContent = 'Saved';
    if(settings.classList.contains('profile-only'))settings.close();
  } else {
    const previousId = roster.value;
    roster.replaceChildren(...game.players.map(p=>new Option(displayName(p),p.id)));
    if ([...roster.options].some(option=>option.value===previousId)) roster.value=previousId;
    loadProfile();
    el('robot-status').textContent = el('offline-error').textContent;
  }
};

let presented;
function drawRound(replay=false) {
  const finished=game.status==='finished';
  const key=[game.id,game.round,game.status].join('/');
  roundPanel.innerHTML='<button type="button" id="round-results">Results</button><button type="button" id="round-settings">Settings</button><a href="./">Yahtzee Live</a>';
  if(!replay&&presented===key)return;
  presented=key;
  const extend=game.round===game.rounds;
  const actions=finished?'<button data-podium-action="new" id="new-match">New match</button>':
    '<button data-podium-action="next">Next Round</button>';
  roundUI.showResults({game:displayGame(),round:game.round,finished,own:'0',replay,actions,dismiss:()=>roundUI.closeResults(),
    onAction:async action=>{
      if(busy)return;
      if(action==='new'){roundUI.closeResults();replacing=true;draw();return}
      const change=extend?{type:'extend',rounds:1}:{type:'next'};
      roundUI.closeResults();
      presented=null;
      await act(change);
    }});
}

let openingUntil=0;
function drawOpening(){
  const {eligible,rolls}=game.opening;
  const slot=eligible[rolls.length];
  const remaining=Math.max(0,openingUntil-Date.now());
  const roll=()=>act({type:'opening-roll',slot});
  roundUI.showOpening({game:displayGame(),own:'0',duration:rollDuration(),remaining,enabled:!busy,roll,
    advance:tie=>act({type:tie?'redraw':'start-round'}),message:el('offline-error').textContent});
  if(remaining)timer=setTimeout(draw,remaining+10);
  else if(slot&&slot!=='0'&&!busy&&!document.hidden&&!botPaused)timer=setTimeout(roll,motion.matches?50:300);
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
  if(game.status==='opening'){drawOpening();return}
  roundUI.closeOpening();
  if(game.turn)roundUI.closeResults();
  const {turn} = game, human = game.players[0], player = turn && game.players[Number(turn.slot)];
  const current = viewRound === game.round;
  const back = el('offline-return-current');
  back.hidden = current;
  if (!current) back.textContent = 'Viewing round ' + viewRound + ' \u00b7 Return to round ' + game.round;
  const active = Boolean(current && turn && !player.robot);
  const remaining = Math.max(0,settlesAt-Date.now());
  const available = active && !remaining && !busy;
  el('offline-score').textContent = gameTotals(game,human.scores).grand;
  el('offline-title').textContent = turn ? active ? 'Your turn' : displayName(player) + ' is playing' : game.status === 'finished' ? 'Final score' : 'Round result';
  el('offline-progress').textContent = 'Round ' + game.round + ' of ' + game.rounds + (turn ? ' · Turn ' + game.ordinal + ' of 13' : '');
  el('offline-rail').toggleAttribute('data-player-rail',true);
  syncStatusColor();
  tableHost.hidden = !turn || !current;
  roundPanel.hidden = Boolean(turn) || !current;
  if (turn) {
    if (sampleAudio) { sampleAudio.dispose(); sampleAudio = null; }
    if (!table) table = mountDiceTable(tableHost,{mountPlacement:mountOfflinePlacement,allowOneTap:false,onSettings:openSettings,onOpenerMenu:openMenu,
      onThrow:()=>act({type:'roll'}), onSelect:index=>act({type:'hold',index})
    });
    table.render({version:game.version,active,focusAvailable:current,focusSize:Number(scale.value),
      autoFocus:center.value === 'all' || (active && center.value === 'mine'),activeName:displayName(player),turnId:turnId(game), rollId:turn.rolls ? turnId(game)+'/'+turn.rolls : '',
      dice:turn.dice,held:turn.held,rollsRemaining:3-turn.rolls,canRoll:available && turn.rolls<3 && !turn.held.every(Boolean),
      canHold:available && turn.rolls>0 && turn.rolls<3,rollAt,settlesAt,rollMs:settlesAt-rollAt,
      waitingPlayer:turn.rolls ? null : {...player,name:displayName(player),own:active},diceSet:offlineDiceSetId(player.diceSet),finish:offlineFinish(player),secondsLeft:null});
    if (remaining) timer = setTimeout(draw,remaining+10);
    else if (current && player.robot && !busy && !botPaused && !document.hidden && !settings.open && !menu.open) {
      timer = setTimeout(()=>act({type:'robot'}),motion.matches ? 45 : 320);
    }
  } else {
    table?.closeFocus();
    if(current)drawRound();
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
  return save(()=>applyOfflineAction(before,action),action.type === 'robot'||action.type==='opening-roll');
}

setup.querySelector('form').addEventListener('submit', event=>{
  event.preventDefault();
  if (replacing && !restartSnapshot && !confirm(translate('Replace the finished match and its scorecards with a new match?'))) return;
  const data = new FormData(event.target);
  const count = Number(data.get('robotCount'));
  const options = {defaultName:!setupForm.elements.playerName.dataset.edited,playerName:setupForm.elements.playerName.dataset.edited?data.get('playerName'):'You',robotCount:count,rounds:Number(data.get('rounds')),
    strategies:robots.slice(0,count).map((_,i)=>data.get('style'+i))};
  save(()=>createOfflineGame(options,restartSnapshot || game,{replaceCurrent:Boolean(restartSnapshot)}));
});
el('cancel-new').onclick = ()=>{ replacing=false; restartSnapshot=undefined; presented=null; draw(); };
roundPanel.addEventListener('click',event=>{
  if(event.target.id==='round-settings')openSettings();
  if(event.target.id==='round-results')drawRound(true);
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
card.addEventListener('keydown',event=>{
  const heading=event.target.closest('[data-profile-seat]');
  if(heading&&['Enter',' '].includes(event.key)){
    event.preventDefault();
    openSettings(heading.dataset.profileSeat);
  }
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
    const category=Number(button.dataset.id);
    const snapshot=game;
    roundUI.confirmScore({game,player:game.players[0],category,row:button.closest('tr'),
      accept:()=>game?.id===snapshot.id&&snapshot.version===game.version&&act({type:'score',category})});
  } else if (button.dataset.online === 'confirm') act({type:'score',category:Number(button.dataset.id)});
});
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refresh(); else clearTimeout(timer); });
window.addEventListener('pageshow',event=>{ if (event.persisted) refresh(); });
refresh();
