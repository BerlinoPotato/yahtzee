import './js/score-compare.js';
import {createOfflineGame, loadOfflineGame, applyOfflineAction, offlineScoreOptions} from './offline-game.js';
import {mountDiceTable} from './dice-table.js';
import {choiceCells, soloScorecard, soloRoundHistory} from './views.js';
import {getOneTapScoring} from './client-state.js';
import {gameTotals, scoresForRound} from './js/dice-scoring.mjs';
import {escape} from './js/html.js';

const el = id => document.getElementById(id);
const setup = el('offline-setup'), match = el('offline-match'), card = el('offline-card');
const roundPanel = el('offline-round'), tableHost = el('offline-table');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let game, table, selected, viewRound, replacing = false, busy = false;
let rollAt = 0, settlesAt = 0, timer, botPaused = false;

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
  }
  if (game?.round !== next?.round || game?.id !== next?.id) viewRound = next?.round;
  const sameTurn = next?.turn && turnId(next) === turnId(game);
  const rolled = sameTurn && next.turn.rolls > game.turn.rolls;
  if (!sameTurn || rolled || !localAction) {
    selected = undefined;
    rollAt = rolled && localAction ? Date.now() : 0;
    settlesAt = rollAt ? rollAt + (motion.matches ? 80 : 900) : 0;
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
    choiceCells(game, scoresForRound(game,human.scores), offlineScoreOptions(game), selected,{online:true,disabled:busy}) : null;
  const scroll = card.querySelector('.score-scroll')?.scrollLeft || 0;
  card.innerHTML = soloScorecard({...game,max_rounds:game.rounds},human,viewRound,choose);
  card.querySelector('.score-scroll').scrollLeft = scroll;
}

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
  roundPanel.innerHTML = '<h2>' + title + '</h2>' + outcome + results + controls;
}

function draw() {
  clearTimeout(timer);
  setup.hidden = Boolean(game) && !replacing;
  match.hidden = !game || replacing;
  el('cancel-new').hidden = !replacing;
  if (match.hidden) return;
  const {turn} = game, human = game.players[0], player = turn && game.players[Number(turn.slot)];
  const active = Boolean(turn && !player.robot);
  const remaining = Math.max(0,settlesAt-Date.now());
  const available = active && !remaining && !busy;
  el('offline-score').textContent = gameTotals(game,human.scores).grand;
  el('offline-title').textContent = turn ? active ? 'Your turn' : player.name + ' is playing' : game.status === 'finished' ? 'Final score' : 'Round result';
  el('offline-progress').textContent = 'Round ' + game.round + ' of ' + game.rounds + (turn ? ' · Turn ' + game.ordinal + ' of 13' : '');
  tableHost.hidden = !turn;
  roundPanel.hidden = Boolean(turn);
  if (turn) {
    if (!table) table = mountDiceTable(tableHost,{
      onThrow:()=>act({type:'roll'}), onSelect:index=>act({type:'hold',index})
    });
    table.render({version:game.version,active,turnId:turnId(game), rollId:turn.rolls ? turnId(game)+'/'+turn.rolls : '',
      dice:turn.dice,held:turn.held,rollsRemaining:3-turn.rolls,canRoll:available && turn.rolls<3 && !turn.held.every(Boolean),
      canHold:available && turn.rolls>0 && turn.rolls<3,rollAt,settlesAt,rollMs:settlesAt-rollAt,
      waitingPlayer:turn.rolls ? null : {...player,own:active},diceSet:player.diceSet,secondsLeft:null});
    if (remaining) timer = setTimeout(draw,remaining+10);
    else if (player.robot && !busy && !botPaused && !document.hidden) {
      timer = setTimeout(()=>act({type:'robot'}),motion.matches ? 45 : 320);
    }
  } else {
    table?.destroy();
    table = null;
    drawRound();
  }
  drawCard(active && !remaining);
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
  if (busy || Date.now()<settlesAt) return;
  return save(()=>applyOfflineAction(game,action),action.type === 'robot');
}

setup.querySelector('form').addEventListener('submit', event=>{
  event.preventDefault();
  if (replacing && !confirm('Replace the finished match and its scorecards with a new match?')) return;
  const data = new FormData(event.target);
  save(()=>createOfflineGame({playerName:data.get('playerName'),robotCount:Number(data.get('robotCount')),rounds:Number(data.get('rounds'))},game));
});
el('cancel-new').onclick = ()=>{ replacing=false; draw(); };
roundPanel.addEventListener('submit',event=>{
  event.preventDefault();
  const field = event.target.elements.additional;
  act(field ? {type:'extend',rounds:Number(field.value)} : {type:'next'});
});
roundPanel.addEventListener('click',event=>{
  if (event.target.id === 'new-match') { replacing=true; draw(); }
  if (event.target.id === 'finish-match' && confirm('Finish this match with the current standings?')) act({type:'finish'});
});
tableHost.addEventListener('change',event=>{
  if (event.target.matches('[data-one-tap-scoring]')) { selected=undefined; draw(); }
});
el('offline-history').addEventListener('change',event=>{
  const value = event.target.value;
  viewRound = value === 'main' ? game.round : Number(value.slice(6));
  draw();
});
card.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button || busy) return;
  if (button.dataset.online === 'select') {
    selected = Number(button.dataset.id);
    if (getOneTapScoring()) act({type:'score',category:selected});
    else { draw(); card.querySelector('[data-online="confirm"]')?.focus({preventScroll:true}); }
  } else if (button.dataset.online === 'confirm') act({type:'score',category:Number(button.dataset.id)});
});
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refresh(); else clearTimeout(timer); });
window.addEventListener('pageshow',event=>{ if (event.persisted) refresh(); });
refresh();
