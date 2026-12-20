import {deviceSeat} from './js/device-alerts.js';
import {syncTurn,clearTurn} from './js/turn-alerts.js';
import {rememberVerifiedSeat} from './invite-ui.js';
import {mountTeamPlacement} from './offline-placement.js';
import {mountDiceFocus} from './dice-focus.js';
import {soloSeats} from './lobby.js';
import {createRoundUI} from './round-ui.js';
import {profileEditor,rosterChanges} from './profile.js';
import {deliverResult} from './result-export.js';
import {getOneTapScoring, setOneTapScoring, deliverLink} from './client-state.js';
import { OnlineService } from './online-provider.js';
import { CATEGORIES, preserveScoreFade, revealScorecardColumn, scorecardColumn } from './views.js';
import {scoreRecapEnabled} from './dice-model.js';
import { automaticReadyRound, normalizeOnline, completedRound, onlineRoundPodium, onlineControls, clockDisplay, confirmationDice, recheckAccess, renderOnline, rollWindow } from './online-views.js';

const uncertainty = error => !error.status || error.status >= 500;

// Match the board by identity even when optional notices appear ahead of it.
function nodeKind(node) {
  if (node.nodeType === 1) {
    if (node.hasAttribute('data-online-table')) return 'dice-table';
    if (node.classList.contains('online-turn')) return 'turn-panel';
  }
  return node.nodeName;
}

function patchGameChildren(parent, template) {
  let node = parent.firstChild;
  for (const next of Array.from(template.childNodes)) {
    const kind = nodeKind(next);
    if (!node || nodeKind(node) !== kind) {
      let match = node;
      while (match && nodeKind(match) !== kind) {
        const existing = nodeKind(match);
        if (existing === 'turn-panel' || existing === 'dice-table') { match = null; break; }
        match = match.nextSibling;
      }
      if (!match) { parent.insertBefore(next,node); continue; }
      while (node !== match) { const after = node.nextSibling; node.remove(); node = after; }
    }
    if (node.nodeType === 3) {
      if (node.data !== next.data) node.data = next.data;
    } else if (node.nodeType === 1 && kind !== 'dice-table') {
      // A details panel's open state belongs to the person viewing it.
      const managed = attr => !(attr.name === 'open' && node.tagName === 'DETAILS');
      for (const attr of Array.from(node.attributes)) {
        if (managed(attr) && !next.hasAttribute(attr.name)) node.removeAttribute(attr.name);
      }
      for (const attr of next.attributes) {
        if (managed(attr) && node.getAttribute(attr.name) !== attr.value) node.setAttribute(attr.name,attr.value);
      }
      patchGameChildren(node,next);
    }
    node = node.nextSibling;
  }
  while (node) { const after = node.nextSibling; node.remove(); node = after; }
}

export function mountOnline(root, route, endpoint, accountEmail = '', setPassResolver) {
  const events = new AbortController();
  const historyOnly = !endpoint && route.kind === 'main';
  const service = endpoint || historyOnly ? new OnlineService(route,endpoint) : null;
  if (service && route.kind==='admin') setPassResolver?.(id=>service.verifyInvite(id));
  const s = {
    route, accountEmail, game:null, role:'main', slot:null, historyOnly, unavailable:!service, online:false, connection:service ? 'Connecting' : 'Unavailable',
    busy:false, pending:null, rolling:false, form:{gameName:'',rounds:13,timerSeconds:60,timeoutPolicy:'warning',playerName:''},
    tab:'main', links:{}, notice:'', now:Date.now(), offset:0
  };
  let closed = false, authEpoch = 0, shareEpoch = 0, refreshing = false, capturedSeq = 0;
  let tableNode, renderer, renderPromise, silentSnapshot = true, cues = [], lastDice, nextPolicyCheck = '';
  let lastFallback = '', focusOpener, focusTray;
  let lastHTML = '', hadConnection = false, initialLive = false;
  let latestWhileChecking, retryHandle, retryDelay = 1500, composing = false;
  let pulseRoll, keyboardChoice, profileDialog;
  let confirmation, shownConfirmation, confirmationTimer;
  root.classList.add('online-screen');
  const current = () => !closed;
  const on = (target,name,handler) => target.addEventListener(name,handler,{signal:events.signal});
  const formValues = form => Object.fromEntries(new FormData(form));
  const serverNow = () => Date.now() + s.offset;

  function clearConfirmation() {
    clearTimeout(confirmationTimer);
    if (shownConfirmation) renderer?.showConfirmedDice([],0);
    confirmation = null;
    shownConfirmation = null;
    tableNode?.querySelector('.fallback-confirmed-dice')?.remove();
  }

  function tableState() {
    const game = s.game;
    if (!game) return null;
    const turn = game.turn;
    if (!turn && !lastDice) return null;
    const controls = onlineControls(game,s,s.now);
    if (turn) {
      lastDice = {dice:turn.dice, diceSet:game.players.find(p=>p.id === turn.slot)?.diceSet, held:turn.held, turnId:turn.id, rollId:turn.rolls ? turn.id + '/' + turn.rolls : '',
        ...rollWindow(game,s.offset),rollsRemaining:3-turn.rolls};
    }
    const player = turn && game.players.find(p => p.id === turn.slot);
    const waitingPlayer = player && !turn.rolls && game.status === 'playing'
      ? {name:player.name || 'Player ' + (Number(player.id)+1),avatar:player.avatar,own:controls.active} : null;
    return {...lastDice,waitingPlayer,activeName:player?.name,active:controls.active && s.online && !s.denied,version:game.version,canRoll:controls.roll,canHold:controls.hold,cues,silent:silentSnapshot,
      timerId:turn?.deadlineAt ? turn.id + ':' + turn.deadlineAt : '',
      secondsLeft:turn?.deadlineAt ? Math.max(0,Math.ceil((turn.deadlineAt-s.now)/1000)) : null};
  }

  function updateDice() {
    const state = tableState();
    if (focusTray && state) focusTray.render(state);
    if (!tableNode || !state) return;
    if (renderer) {
      try {
        renderer.render(state);
        silentSnapshot = false;
        if (confirmation && shownConfirmation !== confirmation && confirmation.until > serverNow()) {
          if (renderer.showConfirmedDice(confirmation.faces,confirmation.until-serverNow(),confirmation.score) !== false)
            shownConfirmation = confirmation;
        }
        return;
      }
      catch {
        try { renderer.destroy(); } catch { /* Retain working controls after a graphics failure. */ }
        renderer = null; s.rolling = false;
      }
    }
    // A failed renderer download must still leave the official results playable.
    const settling = Date.now() < state.settlesAt;
    const dice = state.dice.map((value,index) => {
      const held = Boolean(state.held[index]), moving = settling && !held;
      const label = moving ? 'Die ' + (index+1) + ' is rolling' :
        (held ? 'Release' : 'Hold') + ' die ' + (index+1) + ', ' + Number(value);
      return '<button type="button" data-online="hold" data-id="' + index + '" aria-pressed="' + held + '" aria-label="' +
        label + '"' + (state.canHold ? '' : ' disabled') + '>' + (moving ? '…' : Number(value)) + '</button>';
    }).join('');
    const feedback = scoreRecapEnabled() && confirmation && confirmation.until > serverNow()
      ? '<span class="fallback-confirmed-dice" aria-label="Confirmed dice: ' + confirmation.faces.join(', ') + '">' +
        confirmation.score.label + ' · ' + Number(confirmation.score.value) + ' · ' + confirmation.faces.join(', ') + '</span>' : '';
    const markup = '<div class="online-fallback">' + feedback + '<div>' + dice + '</div><button type="button" data-online="roll" class="primary"' +
      (state.canRoll ? '' : ' disabled') + '>Roll dice</button><span>' + state.rollsRemaining +
      (state.rollsRemaining === 1 ? ' roll left' : ' rolls left') + '</span></div>';
    if (markup !== lastFallback || !tableNode.firstElementChild?.classList.contains('online-fallback')) {
      tableNode.innerHTML = markup;
      lastFallback = markup;
    }
  }

  function startRenderer() {
    if (renderPromise || !tableNode) return;
    renderPromise = import('./dice-table.js').then(({mountDiceTable}) => {
      if (!current() || !tableNode) return;
      const together=Boolean(tableNode.closest('.online-together'));
      renderer = mountDiceTable(tableNode,{focusOpener:false,
        mountPlacement:together?mountTeamPlacement:undefined,
        onSettings:together?()=>{
          const panel=root.querySelector('.team-menu details');
          if(panel){ panel.open=true; panel.querySelector('summary').focus({preventScroll:true}); }
        }:undefined, allowOneTap:!s.game.solo,
        onThrow:() => play('roll'), onSelect:index => play('hold',index),
        onRollingChange:rolling => {
          if (current() && s.rolling !== rolling) { s.rolling = rolling; queueMicrotask(draw); }
        }
      });
      updateDice();
    }).catch(() => { if (current()) updateDice(); });
  }

  function tick() {
    if (!current() || document.hidden) return;
    s.now = serverNow();
    const turn = s.game?.turn;
    if (!turn) return;
    const t = root.querySelector('[data-online-clock]');
    if (t) {
      const display = clockDisplay(turn,s.now);
      t.textContent = display.text;
      const clock = t.parentElement;
      clock.classList.toggle('clock-low',display.warn);
      clock.querySelector('[data-clock-label]').textContent = display.label;
      const progress = root.querySelector('[data-clock-progress]');
      progress.hidden = display.progress === null;
      if (display.progress !== null) progress.value = display.progress;
    }
    const controls = onlineControls(s.game,s,s.now);
    const key = [controls.roll,controls.hold,controls.score,controls.expired].join('/');
    if (nextPolicyCheck !== key) { nextPolicyCheck = key; draw(); }
    else updateDice();
  }

  const roundUI=createRoundUI();
  let podiumDialog, dismissedPodium, openingTimer, managingOpening=false;
  function syncOpening(){
    clearTimeout(openingTimer);
    const {game}=s;
    roundUI.invalidate(s.denied||!s.online?null:game?.version);
    if(s.denied || game?.status!=='opening' || !game.opening){
      managingOpening=false;
      return roundUI.closeOpening();
    }
    if(managingOpening)return roundUI.closeOpening();
    const remaining=Math.max(0,game.opening.settlesAt-serverNow());
    roundUI.showOpening({game,own:s.role==='player'?s.slot:null,
      enabled:s.online&&!s.busy&&!s.pending,remaining,duration:game.settings.rollDurationMs,
      manage:route.kind==='admin'?()=>{managingOpening=true;syncOpening()}:null,
      roll:()=>act('opening-roll'),message:s.online?s.notice:s.connection});
    if(remaining)openingTimer=setTimeout(syncOpening,remaining+15);
  }
  function syncPodium() {
    const summary = !s.denied && onlineRoundPodium(s);
    const key = summary && 'yahtzee.podium.' + route.id + '.' + summary.round;
    if (podiumDialog && podiumDialog.dataset.key !== key) {
      roundUI.closeResults();
      podiumDialog=null;
    }
    if(!summary)return;
    if(dismissedPodium===undefined){
      try { dismissedPodium=sessionStorage.getItem(key)?key:null; } catch { dismissedPodium=null; }
    }
    if(dismissedPodium===key)return;
    if(!podiumDialog){
      const dismiss=()=>{
        dismissedPodium=key;
        try{sessionStorage.setItem(key,'1')}catch{}
        roundUI.closeResults();
        podiumDialog=null;
        arrive();
        root.querySelector('[data-round-history],[data-online="round-results"]')?.focus({preventScroll:true});
      };
      const ready=s.game.status==='intermission'&&(s.game.readyRounds||s.readySupported);
      const next=ready?s.role==='player':summary.canContinue;
      const actions=summary.finished?'<button data-podium-action="new">New match</button>':
        next?'<button data-podium-action="continue">Next Round</button>':'';
      podiumDialog=roundUI.showResults({...summary,game:s.game,own:s.role==='player'?s.slot:null,
        replay:s.replayRound===summary.round,actions,dismiss,onAction:async action=>{
          if(action==='new'){dismiss();location.hash=route.solo?'#solo':'#online';return}
          if(ready){
            dismiss();
            if((!s.autoReadySupported||s.game.solo)&&!s.game.readySeats?.[s.slot])act('ready',{round:summary.round});
          }else if(summary.canContinue)await act('next-round');
        }});
      podiumDialog.dataset.key=key;
    }
    const advance=podiumDialog.querySelector('[data-podium-action="continue"]');
    if(advance)advance.disabled=!!(s.busy||s.pending||!s.online);
    podiumDialog.querySelector('.podium-status').textContent=s.online?s.notice||'':s.connection;
  }

  // Readiness is scoped to one live player screen. It must never enter
  // the general pending-command queue, which may retry after navigation.
  let arriving = false;
  function visibleRound() {
    if (!current() || refreshing || document.hidden || !navigator.onLine ||
        podiumDialog || profileDialog?.open || !root.isConnected) return null;
    return automaticReadyRound(s);
  }
  async function arrive() {
    const round = visibleRound();
    if (round===null || arriving || s.readyError===round) return;
    const epoch = authEpoch;
    const valid = () => epoch===authEpoch && visibleRound()===round;
    arriving = true;
    try {
      const command = await service.prepare('ready',{round},s.game);
      if (!valid()) return;
      const result = await service.send(command,valid);
      if (current() && epoch===authEpoch && result) accept(result.public);
    } catch (error) {
      if (current() && epoch===authEpoch) {
        s.readyError = round;
        if ([401,403,404].includes(error.status)) fail(error,true);
      }
    } finally {
      arriving = false;
      if (current()) draw();
    }
  }

  function draw() {
    if (!current() || composing && !s.denied) return;
    s.now = serverNow();
    const html = renderOnline(s);
    if (html !== lastHTML) {
      const finishFade = preserveScoreFade(root);
      const focus = document.activeElement;
      const tableFocus = tableNode?.contains(focus) ? focus : null;
      const name = root.contains(focus) ? focus.name : null;
      const focusedAction = root.contains(focus) ? focus.dataset.online : null;
      const focusedId = focus?.dataset?.id;
      const caret = name && focus.tagName === 'INPUT' ? focus.selectionStart : null;
      const review = root.querySelector('[data-score-review]')?.open;
      const previousColumn = scorecardColumn(root);
      const scroll = [...root.querySelectorAll('.score-scroll,.view-tabs')].map(el=>el.scrollLeft);
      if (tableNode && s.game?.status === 'playing' && !s.denied && root.querySelector('.online-turn')) {
        const template = document.createElement('template');
        template.innerHTML = html;
        patchGameChildren(root,template.content);
      } else {
        root.innerHTML = html;
      }
      finishFade();
      lastHTML = html;
      const target = root.querySelector('[data-online-table]');
      if (target) {
        if (tableNode && target !== tableNode) target.replaceWith(tableNode);
        else tableNode = target;
        s.hadTable = true;
      } else if (tableNode) {
        renderer?.destroy(); renderer = null; tableNode = null; renderPromise = null;
      }
      const opener = root.querySelector('[data-open-dice]');
      if (opener !== focusOpener) {
        focusTray?.destroy();
        focusOpener = opener;
        focusTray = opener && mountDiceFocus(opener,{onThrow:()=>play('roll'),onSelect:index=>play('hold',index)});
      }
      const newReview = root.querySelector('[data-score-review]');
      if (newReview && review !== undefined) newReview.open = review;
      root.querySelectorAll('.score-scroll,.view-tabs').forEach((el,i) => { el.scrollLeft = scroll[i] || 0; });
      if (scorecardColumn(root) !== previousColumn) revealScorecardColumn(root);
      if (tableFocus?.isConnected && !tableFocus.disabled) {
        if (document.activeElement !== tableFocus) tableFocus.focus({preventScroll:true});
      }
      else if (name) {
        const field = [...root.querySelectorAll('input,select')].find(el=>el.name === name);
        field?.focus({preventScroll:true});
        if (field && caret != null) field.setSelectionRange?.(caret,caret);
      } else if (focusedAction) {
        const replacement = [...root.querySelectorAll('button[data-online]')].find(el =>
          el.dataset.online === focusedAction && el.dataset.id === focusedId);
        replacement?.focus({preventScroll:true});
      }
      if (keyboardChoice != null && !s.busy) {
        if (document.activeElement === document.body) {
          root.querySelector('button[data-online="confirm"][data-id="'+keyboardChoice+'"]')?.focus({preventScroll:true});
        }
        keyboardChoice = null;
      }
      const turn = s.game?.turn;
      const elapsed = turn && s.now-turn.settlesAt;
      if (turn && pulseRoll === turn.id+'/'+turn.rolls && elapsed >= 0 && elapsed < 1000) {
        const card = root.querySelector('.card-panel');
        card?.style.setProperty('--pulse-delay',-elapsed+'ms');
        card?.classList.add('new-roll-choices');
      }
    }
    updateDice();
    startRenderer();
    syncPodium();
    syncOpening();
    arrive();
    deviceSeat(route.kind==='play' && !route.solo && s.role==='player' && s.game?.status==='playing' ?
      {mode:'virtual',slot:s.slot,gameId:s.game.id,user:()=>service.login()}:null);
    const turnId=s.game?.turn?.id;
    const valid=()=>current() && !s.denied && navigator.onLine && s.game?.turn?.id===turnId &&
      !s.game?.turn?.rolls && onlineControls(s.game,s,serverNow()).roll;
    syncTurn(route.kind==='play' && !route.solo && {mode:'virtual',game:s.game,slot:s.slot,role:s.role,
      name:s.game?.players.find(p=>p.id===s.slot)?.name,live:valid(),valid,roll:()=>play('roll')});
  }

  function accept(raw, silent = false) {
    const game = normalizeOnline(raw), old = s.game;
    if (!game || (old && game.version < old.version)) return;
    if (!old || old.settings.timerSeconds !== game.settings.timerSeconds) s.form.timerSeconds = game.settings.timerSeconds;
    if (!old || old.settings.timeoutPolicy !== game.settings.timeoutPolicy) s.form.timeoutPolicy = game.settings.timeoutPolicy;
    const own = game.players.find(p=>p.id === s.slot);
    if (own && (s.form.displayName == null || s.form.displayName === old?.players.find(p=>p.id === s.slot)?.name)) s.form.displayName = own.name;
    service.updateInviteAvailability(game.players);
    s.links = Object.fromEntries(game.players.map(p=>[p.id,service.hasInvite(p.id)]));
    const incoming = game.events.filter(event=>event.seq > capturedSeq);
    const verify = !silent && route.kind === 'play' && old && game.version > old.version &&
      recheckAccess(incoming,capturedSeq,s.slot);
    if (silent || !old || verify || !s.online || document.hidden) {
      silentSnapshot = true; cues = []; pulseRoll = null; clearConfirmation();
    }
    else if (incoming.length) {
      const move = incoming.findLast(event => ['score-selected','score-confirmed','hold','roll'].includes(event.type));
      if (move) {
        clearConfirmation();
        const score = move.score || move.selection;
        if (score && Number.isInteger(score.category) && CATEGORIES[score.category]) {
          confirmation = confirmationDice(move,game.events,serverNow());
          if (confirmation) {
            confirmation.score = {...score,diceSet:game.players.find(p=>p.id === String(move.slot))?.diceSet || 'ivory',
              label:CATEGORIES[score.category].label,selected:move.type === 'score-selected'};
            confirmationTimer = setTimeout(clearConfirmation,confirmation.until-serverNow());
          }
        }
      }
      const roll = [...incoming].reverse().find(event=>event.type === 'roll' && event.turnId === game.turn?.id);
      if (roll) pulseRoll = roll.turnId+'/'+roll.rolls;
      cues = incoming.filter(event=>serverNow()-event.at < 4000).flatMap(event => {
        const type = event.type === 'turn-started' ? String(event.slot) === s.slot ? 'your-turn' : 'turn' :
          event.type === 'bonus-awarded' && event.bonusType === 'upper' ? 'upper-bonus' :
          event.type === 'score-confirmed' ? (event.score?.category === 11 && event.score?.value === 50 || event.score?.extra ? 'yahtzee-scored' : 'score') :
          null;
        return type ? [{id:event.id,type,at:event.at-s.offset}] : [];
      });
    }
    capturedSeq = Math.max(capturedSeq,...game.events.map(event=>event.seq));
    if (game.round !== old?.round || game.status !== old?.status) {
      s.replayRound = old?.status === 'playing' && game.status === 'playing' && game.round > old.round
        ? completedRound(game) : null;
    }
    s.game = game;
    if (verify) { refresh(); return; }
    draw();
  }

  function fail(error, identity = false) {
    if (!current()) return;
    if (identity && [401,403,404].includes(error.status)) {
      clearConfirmation();
      s.denied = true; s.deniedStatus = error.status; s.game = null; s.online = false; s.connection = 'Access denied'; s.copyLink = null;
      service.stopWatching(); s.pending = null;
    } else if (uncertainty(error)) {
      clearConfirmation();
      s.online = false; s.connection = navigator.onLine ? 'Reconnecting' : 'Offline';
    }
    s.notice = error.message;
    draw();
  }

  async function refresh() {
    if (!current() || s.denied || !service || route.kind === 'home' || document.hidden) return;
    const epoch = ++authEpoch;
    refreshing = true; s.online = false; s.connection = 'Connecting'; draw();
    try {
      const session = await service.session();
      if (!current() || epoch !== authEpoch) return;
      s.autoReadySupported = session.autoReadySupported === true;
      s.readyError = null;
      s.profiles = session.profiles === true; s.readySupported = session.readySupported === true;
      s.diceSetsEnabled = session.diceSetsSupported === true;
      s.role = session.role; s.slot = session.slot == null ? null : String(session.slot);
      s.online = true; s.connection = 'Live'; if (!s.pending) s.notice = '';
      if(!s.game && s.role==='player' && session.public.status!=='finished' && current())rememberVerifiedSeat(route);
      accept(session.public,true);
      if (document.hidden) return;
      service.watch(raw => {
        if (!current() || s.denied) return;
        if (refreshing) latestWhileChecking = raw;
        else accept(raw);
      },
        connected => {
          if (!current() || s.denied) return;
          if (!connected && !initialLive) return;
          initialLive = true;
          const resumed = !hadConnection && connected && !s.online;
          hadConnection = Boolean(connected);
          s.online = hadConnection && navigator.onLine;
          if (!s.online) clearConfirmation();
          s.connection = s.online ? 'Live' : 'Reconnecting';
          if (resumed && !refreshing) refresh(); else draw();
        },offset => { s.offset = offset; },error => fail(error,true));
      if (s.pending && !s.busy) send(s.pending);
    } catch (error) {
      if (current() && epoch === authEpoch) { fail(error,true); if (uncertainty(error)) retryLater(); }
    } finally {
      if (epoch === authEpoch) {
        refreshing = false;
        if (current() && !s.denied && latestWhileChecking) {
          const latest = latestWhileChecking; latestWhileChecking = null;
          if (s.online) accept(latest);
        }
        arrive();
      }
    }
  }

  function retryLater() {
    clearTimeout(retryHandle);
    retryHandle = setTimeout(() => {
      if (!current() || document.hidden || !navigator.onLine || s.denied || s.busy) return;
      if (s.pending) send(s.pending); else refresh();
    },retryDelay);
    retryDelay = Math.min(30000,retryDelay*2);
  }

  async function send(command) {
    if (!current() || s.busy) return;
    s.busy = true; s.notice = ''; draw();
    try {
      const result = await service.send(command);
      retryDelay = 1500; clearTimeout(retryHandle);
      const {action,gameId} = command.body;
      if (action === 'create' || action === 'create-solo') {
        if (current()) location.hash = (route.solo ? '#solo/' : '#online/admin/') + gameId;
        return;
      }
      if (!current()) return;
      s.pending = null;
      if (action === 'add') { s.form.playerName = ''; s.notice = 'Player added. Share the private invitation.'; }
      if (action === 'rotate') s.notice = 'Link replaced. Share the new invitation.';
      if (action === 'profile') s.notice = 'Profile saved.';
      if (action === 'settings') s.notice = 'Turn settings saved.';
      s.online = !initialLive || hadConnection; s.connection = s.online ? 'Live' : 'Reconnecting';
      accept(result.public);
      return result.public;
    } catch (error) {
      if (!current()) return;
      if (uncertainty(error)) {
        s.pending = command;
        s.notice = 'The server has not confirmed this action. Reconnect to check it.';
        s.online = false; s.connection = navigator.onLine ? 'Reconnecting' : 'Offline';
        retryLater();
      } else {
        s.pending = null;
        if (route.kind !== 'home') await refresh();
        if (!s.denied) s.notice = error.message;
      }
    } finally { if (current()) { s.busy = false; draw(); } }
  }

  async function act(action, params = {}) {
    if (s.busy || s.pending || !service || (route.kind !== 'home' && (!s.online || s.denied || refreshing))) return;
    s.busy = true; s.copyLink = null; s.notice = ''; draw();
    try {
      const command = await service.prepare(action,action === 'next-round' ? params : {...params,readyRounds:true},s.game);
      if (!current()) return;
      s.busy = false;
      return await send(command);
    } catch (error) { if (current()) { s.busy = false; fail(error); } }
  }
  async function play(action,id) {
    const controls = onlineControls(s.game,s,serverNow());
    if (action === 'roll' && controls.roll) act('roll');
    if (action === 'hold' && controls.hold) act('hold',{index:Number(id),held:!s.game.turn.held[id]});
    if (action === 'select' && controls.score) {
      const category = Number(id), turnId = s.game.turn.id, hash = location.hash;
      const version=s.game.version;
      const submit=async()=>{
        if(!current()||hash!==location.hash||s.game?.version!==version||
           !onlineControls(s.game,s,serverNow()).score)return;
        const selected=await act('select',{category});
        if(selected && current() && hash===location.hash && !document.hidden && navigator.onLine &&
            s.game?.version===selected.version && s.game.turn?.id===turnId &&
            s.game.turn.selection?.category===category && onlineControls(s.game,s,serverNow()).score){
          return act('confirm');
        }
      };
      if(!s.game.solo && getOneTapScoring())return submit();
      roundUI.confirmScore({game:s.game,player:s.game.players.find(p=>p.id===s.slot),category,
        row:root.querySelector('[data-online="select"][data-id="'+category+'"]')?.closest('tr'),accept:submit});
    }
    if (action === 'confirm' && controls.score && s.game.turn.selection?.category === Number(id)) act('confirm');
  }
  function openProfiles(seat) {
    if (profileDialog || !s.profiles || !s.game || s.denied) return;
    const players = s.game.players.filter(p=>seat==null||p.id===seat).filter(player => s.role === 'admin' ||
      (s.role === 'player' && (player.id === s.slot || (s.game.solo && player.robot))));
    if (!players.length) return;
    const dialog = document.createElement('dialog');
    profileDialog = dialog;
    dialog.className = 'profiles-dialog';
    dialog.setAttribute('aria-label','Player profiles');
    dialog.innerHTML = '<div class="panel-head"><h2>Player profiles</h2><button type="button" data-close>Close</button></div>' +
      profileEditor(players,{diceSetsEnabled:s.diceSetsEnabled}) + '<p role="status" class="profile-status"></p>';
    dialog.querySelector('details').open = true;
    document.body.append(dialog);
    const status = dialog.querySelector('[role="status"]');
    let saving = false;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.onclose = () => { dialog.remove(); profileDialog = null; arrive(); };
    dialog.onsubmit = async event => {
      event.preventDefault();
      if (saving) return;
      if (!s.online || s.denied) { status.textContent = 'Reconnect before saving your changes.'; return; }
      saving = true;
      const submit = dialog.querySelector('[data-save-profiles] button');
      submit.disabled = true;
      try {
        const changes = await rosterChanges(dialog);
        if (!current() || !dialog.open) return;
        const result = changes.length === 1 ? await act('profile',changes[0]) : await act('profiles',{changes});
        if (result) dialog.close();
        else status.textContent = s.notice || 'Wait for the current action and try again.';
      } catch (error) { status.textContent = error.message; }
      finally { saving = false; submit.disabled = false; }
    };
    dialog.showModal();
  }
  async function share(action, id, copyOnly = false) {
    if (action !== 'share-main' && (route.kind !== 'admin' || s.role !== 'admin')) return;
    const epoch = ++shareEpoch;
    const live = () => current() && epoch === shareEpoch && !s.denied;
    s.copyLink = null;
    try {
      const result = await deliverLink(async () => {
        let path = '#online/main/' + route.id;
        if (action === 'share-admin') path = '#online/admin/' + route.id;
        if (action === 'share-player') path = '#online/play/' + route.id + '/' + await service.verifyInvite(id);
        return location.origin + location.pathname + path;
      },'Yahtzee Live',copyOnly,live);
      if (!live()) return;
      if (result === 'copied') s.notice = 'Link copied.';
      if (result === 'cancelled') { s.copyLink = {action,id}; s.notice = 'Sharing closed. You can copy the link.'; }
    } catch (error) {
      if (live()) { s.notice = error.message; if (id != null) s.links[id] = service.hasInvite(id); }
    } finally { if (live()) draw(); }
  }

  on(root,'submit',event => {
    const action = event.target.dataset.onlineForm;
    if (!action) return;
    event.preventDefault();
    const form = formValues(event.target);
    const settings = {timerSeconds:Number(form.timerSeconds),timeoutPolicy:form.timeoutPolicy,rollDurationMs:Number(form.rollDurationMs)||s.game?.settings.rollDurationMs||1000};
    if (action === 'create-solo') act(action,{roundPodium:true,name:form.gameName.trim(),playerName:form.playerName.trim(),
      robotCount:Number(form.robotCount),rounds:Number(form.rounds),rollDurationMs:settings.rollDurationMs});
    if (action === 'create') act(action,{openingRoll:true,roundPodium:true,name:form.gameName.trim(),rounds:Number(form.rounds),...settings});
    if (action === 'add') act(action,{name:form.playerName.trim()});
    if (action === 'name') act(action,{name:form.displayName.trim()});
    if (action === 'settings') act(action,settings);
  });
  function input(event) {
    const field = event.target;
    if (event.type === 'change' && field.matches('[data-round-history]')) {
      if (field.value === 'results') {
        field.value = field.querySelector('option[selected]')?.value || 'main';
        s.replayRound = completedRound(s.game);
        dismissedPodium = null;
        syncPodium();
      } else {
        s.tab = field.value;
        draw();
      }
      return;
    }
    if (event.type === 'change' && field.matches('[data-one-tap-scoring]')) {setOneTapScoring(field.checked);draw();}
    if (field.form?.dataset.onlineForm && field.name) {
      s.form[field.name] = field.value;
      if (field.form.dataset.onlineForm === 'create-solo' && ['playerName','robotCount'].includes(field.name)) {
        const preview = root.querySelector('[data-seat-preview]');
        if (preview) preview.innerHTML = soloSeats(s.form);
      }
      if (field.name === 'timeoutPolicy') draw();
    }
  }
  on(root,'input',input); on(root,'change',input);
  on(root,'compositionstart',() => { composing = true; });
  on(root,'compositionend',event => { composing = false; input(event); requestAnimationFrame(draw); });
  on(root,'keydown',event=>{
    if(event.target.matches('[data-profile-seat]')&&['Enter',' '].includes(event.key)){
      event.preventDefault();
      openProfiles(event.target.dataset.profileSeat);
    }
  });
  on(root,'click',event => {
    const header=event.target.closest('[data-profile-seat]');
    if(header){openProfiles(header.dataset.profileSeat);return}
    if (event.target.closest('[data-score-review] > summary')) requestAnimationFrame(()=>revealScorecardColumn(root));
    const button = event.target.closest('button[data-online]');
    if (!button || button.disabled) return;
    const {online:action,id} = button.dataset;
    if (action === 'export-result' || action === 'share-result') {
      if (route.kind === 'admin' && s.role === 'admin' && s.game && !s.denied) {
        deliverResult(action,s.game,s.game.players,'online').catch(()=>'Could not save the result.').then(message=>{
          if (message && current()) { s.notice=message; draw(); }
        });
      }
      return;
    }
    if (action === 'show-opening') { managingOpening=false;syncOpening();return; }
    if (action === 'retry-ready') { refresh(); return; }
    if (action === 'ready' && s.role === 'player') { act('ready',{round:s.game.round}); return; }
    if (action === 'round-results') { s.replayRound = completedRound(s.game); dismissedPodium = null; syncPodium(); return; }
    if (action === 'profiles') { openProfiles(); return; }
    if (action === 'tab') { s.tab = id; draw(); return; }
    if (action === 'select' && event.detail === 0) keyboardChoice = Number(id);
    if (action === 'retry' && s.pending) { send(s.pending); return; }
    if (action === 'refresh') { refresh(); return; }
    if (['copy-main','copy-admin','copy-player'].includes(action)) { share(action.replace('copy-', 'share-'),id,true); return; }
    if (action.startsWith('share-')) { share(action,id); return; }
    if (action === 'copy' && s.copyLink) { share(s.copyLink.action,s.copyLink.id,true); return; }
    if (action === 'up' || action === 'down') {
      const slots = [...s.game.turnOrder], from = slots.indexOf(id), to = from + (action === 'up' ? -1 : 1);
      if (from >= 0 && to >= 0 && to < slots.length) { [slots[from],slots[to]] = [slots[to],slots[from]]; act('order',{slots}); }
    } else if (action === 'rotate') {
      if (window.confirm('Replace this player’s invitation? The previous link will stop working.')) act(action,{slot:id});
    } else if (action === 'resolve-timeout') {
      if (window.confirm('Apply the timeout score and finish this turn? The score will be locked.')) act(action);
    } else if (action === 'start') act(action);
    else if (action === 'extend') act(action,{seconds:30});
    else play(action,id);
  });
  on(document,'visibilitychange',() => {
    if (document.hidden) { service?.stopWatching(); s.online = false; silentSnapshot = true; clearConfirmation(); }
    else refresh();
  });
  on(window,'online',() => {
    if (route.kind === 'home' && s.pending && !s.busy) send(s.pending);
    else refresh();
  });
  on(window,'offline',() => { s.online = false; s.connection = 'Offline'; clearConfirmation(); draw(); });
  on(window,'pageshow',event => { if (event.persisted) refresh(); });
  draw();
  refresh();
  const timer = setInterval(tick,250);
  return () => {
    clearTurn();
    closed = true; clearTimeout(openingTimer); roundUI.destroy(); profileDialog?.close(); clearInterval(timer); clearTimeout(retryHandle); clearConfirmation(); events.abort(); focusTray?.destroy(); renderer?.destroy(); service?.close();
    root.classList.remove('online-screen');
  };
}
