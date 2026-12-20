import {deviceSeat} from './js/device-alerts.js';
import {syncTurn,clearTurn} from './js/turn-alerts.js';
import {installLanguage,setAdminView,languageChoice,setLanguage} from './js/language-ui.js';
import {language,translate} from './js/language.js';
import {updateCodeEntry,setPassResolver,rememberSeat,forgetUnavailableSeat,rememberVerifiedSeat,savedPlayerHash} from './invite-ui.js';
import './js/score-compare.js';
import { scoreOptions, scoresForRound } from './js/dice-scoring.mjs';
import { FirebaseGame, createFirebaseClient, clearPhysicalInvites, listPhysicalGames, deletePhysicalGame } from './firebase-provider.js';
import { OnlineService, clearOnlineInvites, listOnlineGames, deleteOnlineGame } from './online-provider.js';
import {deliverResult} from './result-export.js';
import {rosterChanges} from './profile.js';
import { adminAccess, soloAccess, getAdminUser } from './admin-auth.js';
import * as config from './config.js';
import { getOneTapScoring, setOneTapScoring, deliverLink, playerInviteHash, gameLibrary, requiresAdmin, readRoute, reconcileScore, scoreRequest } from './client-state.js';
import { installOfflineCategoryHelp, CATEGORIES, escape, gameCatalog, lineSignInHandoff, loginView, preserveScoreFade, render, revealScorecardColumn, scorecardColumn } from './views.js';

const app = document.querySelector('#app');
installOfflineCategoryHelp(app);
const adminBar = document.querySelector('#admin-bar');
const catalog = document.querySelector('#admin-catalog');
function trayPosition() {
  try { return localStorage.getItem('yahtzee.togetherTray')==='bottom'?'bottom':'top'; }catch{return 'top';}
}
document.documentElement.dataset.togetherDock=trayPosition();
document.addEventListener('focusin',event=>{
  if(event.target.matches('[data-tray-position]'))event.target.value=document.documentElement.dataset.togetherDock;
});
document.addEventListener('change',event=>{
  if(!event.target.matches('[data-tray-position]'))return;
  document.documentElement.dataset.togetherDock=event.target.value;
  try {localStorage.setItem('yahtzee.togetherTray',event.target.value);}catch{/* Session preference. */}
});
document.addEventListener('pointerdown',event=>{
  const menu=app.querySelector('.team-menu > details[open]');
  if(menu && !menu.contains(event.target) && !document.querySelector('dialog[open]')) menu.open=false;
});
document.addEventListener('keydown',event=>{
  const menu=event.target.closest('.team-menu > details[open]');
  if(event.key==='Escape' && menu){menu.open=false;menu.querySelector('summary').focus();}
});
const accounts = {admin:{status:'checking'},solo:{status:'checking'}};
const observed = new Set();
let catalogState;
let storage;
try { storage = window.localStorage; } catch { /* Private browsing may disable storage. */ }
const library = gameLibrary(storage);
let current;
let lastHTML = '';
let composing = false;
const emptyDraft = () => ({ category: '', value: '', extra: false });
const isCurrent = state => current === state && state.hash === location.hash;

let physicalSession;
function physicalStamp(state) {
  const game=state.data?.game;
  return [state.hash,game?.round,game?.ordinal,game?.activeSlot,game?.status,state.data?.player?.scores?.length].join('|');
}
function closeStalePhysical() {
  if (!physicalSession) return;
  const {state,stamp,ui}=physicalSession;
  if (!isCurrent(state)||state.denied||state.connection!=='Live'||stamp!==physicalStamp(state)) {
    ui.closePhysicalDialogs();
    physicalSession=null;
  }
}
window.addEventListener('hashchange',closeStalePhysical);

// Keep the visible confirmation policy in sync when another game tab changes it.
window.addEventListener('storage', event => {
  if (event.key !== 'yahtzee.oneTapScoring' && event.key !== null) return;
  if (current?.route.mode === 'online') {
    const checkbox = app.querySelector('[data-one-tap-scoring]');
    if (checkbox) {
      checkbox.checked = getOneTapScoring();
      checkbox.dispatchEvent(new Event('change',{bubbles:true}));
    }
  } else draw();
});

function draw() {
  closeStalePhysical();
  if (!current || current.route.kind === 'pass' || current.gated || composing || current.route.mode === 'online') return;
  const state = current;
  clearTimeout(state.podiumTimer);
  const game = state.data?.game;
  const transition = game?.readyGate && game.status === 'playing' && game.round < game.max_rounds &&
    game.activeSlot === null && state.connection === 'Live';
  if (transition && state.route.kind === 'play' && game.readySlots.includes(state.data.player.id) && state.reopenedPodium !== game.round)
    state.dismissedPodium = game.round;
  if (transition && state.dismissedPodium !== game.round && state.reopenedPodium !== game.round) {
    if (state.podiumRound !== game.round) {
      state.podiumRound = game.round;
      state.podiumDeadline = (game.completedAt ? game.completedAt - (state.provider.clockOffset || 0) : Date.now()) + 5000;
    }
    const remaining = state.podiumDeadline - Date.now();
    state.countdownSeconds = Math.min(5,Math.ceil(remaining / 1000));
    if (remaining <= 0) state.dismissedPodium = game.round;
    else state.podiumTimer = setTimeout(() => { if (isCurrent(state)) draw(); },Math.min(remaining,1000));
  } else state.countdownSeconds = undefined;
  const player=state.data?.player;
  const valid=()=>isCurrent(state) && !state.denied && !state.busy && !state.pendingScore &&
    state.connection==='Live' && state.data?.game===game && navigator.onLine;
  syncTurn(player && {game,mode:'physical',name:player.name,slot:player.id,
    role:state.route.kind==='play'?'player':null,live:valid(),valid});
  const html = render(current);
  if (html === lastHTML) return;
  const focused = document.activeElement;
  const controls = 'input,select,button,a';
  const identity = el => [el.tagName, el.name, el.dataset.category, el.dataset.action, el.dataset.podiumAction,
    el.dataset.id, el.getAttribute('href'), el.form?.dataset.action, el.form?.dataset.profileSlot].join('|');
  const focusKey = app.contains(focused) && focused.matches(controls) ? identity(focused) : null;
  const selection = focusKey && focused.tagName === 'INPUT' ? focused.selectionStart : null;
  const end = selection === null ? null : focused.selectionEnd;
  const scroll = [...app.querySelectorAll('.score-scroll,.view-tabs')].map(el => el.scrollLeft);
  const previousColumn = scorecardColumn(app);
  const reviewOpen = app.querySelector('[data-score-review]')?.open;
  const settingsOpen = app.querySelector('.score-settings')?.open;
  const profilesOpen = app.querySelector('.profile-editor')?.open;
  const profileDrafts = [...app.querySelectorAll('form[data-profile-slot]')];
  const wasShowingPodium = Boolean(app.querySelector('.round-podium[open]'));
  const finishFade = preserveScoreFade(app);
  app.innerHTML = html;
  deviceSeat(state.route.kind==='play' && player && game?.status==='playing' && !state.denied ?
    {mode:'physical',slot:String(player.id),gameId:game.id,user:()=>state.provider.identity()}:null);
  finishFade();
  lastHTML = html;
  const settings = app.querySelector('.score-settings');
  if (settings && settingsOpen !== undefined) settings.open = settingsOpen;
  const editor = app.querySelector('.profile-editor');
  if (editor && profilesOpen !== undefined) editor.open = profilesOpen;
  for (const draft of profileDrafts) {
    const replacement = editor?.querySelector('[data-profile-slot="' + draft.dataset.profileSlot + '"]');
    if (!replacement) continue;
    const fields = draft.elements;
    if (fields.profileName.value !== fields.profileName.defaultValue)
      replacement.elements.profileName.value = fields.profileName.value;
    if (fields.profilePicture.files.length) replacement.elements.profilePicture.replaceWith(fields.profilePicture);
    const picked = draft.querySelector('[name="diceSet"]:checked');
    if (picked && !picked.defaultChecked && replacement.elements.diceSet) replacement.elements.diceSet.value=picked.value;
    if (fields.removePicture?.checked && replacement.elements.removePicture) replacement.elements.removePicture.checked = true;
  }
  if (focusKey) {
    const replacement = [...app.querySelectorAll(controls)].find(el => identity(el) === focusKey);
    replacement?.focus({ preventScroll: true });
    if (replacement && selection !== null) replacement.setSelectionRange?.(selection, end);
  }
  app.querySelectorAll('.score-scroll,.view-tabs').forEach((el, index) => { el.scrollLeft = scroll[index] ?? 0; });
  const review = app.querySelector('[data-score-review]');
  if (review && reviewOpen !== undefined) review.open = reviewOpen;
  if (scorecardColumn(app) !== previousColumn) revealScorecardColumn(app);
  const podium = app.querySelector('.round-podium');
  if (podium) {
    if (!wasShowingPodium) current.podiumReturnFocus = focusKey;
    podium.showModal();
    if (wasShowingPodium && focusKey) {
      [...podium.querySelectorAll('button')].find(el => identity(el) === focusKey)?.focus();
    }
  } else if (wasShowingPodium) {
    const previous = [...app.querySelectorAll(controls)].find(el => identity(el) === current.podiumReturnFocus && !el.disabled);
    const target = app.querySelector('[data-ready-area] button:enabled') || previous || app.querySelector('[data-podium-action="reopen"]') || app.querySelector('h1');
    if (target?.matches('h1')) target.tabIndex = -1;
    target?.focus({preventScroll:true});
    app.querySelector('[data-ready-area]')?.scrollIntoView({block:'center'});
    current.podiumReturnFocus = null;
  }
}

function drawCatalog(state) {
  if (catalogState !== state) return;
  catalog.innerHTML = '<div class="panel"><div class="panel-head"><h2>All games</h2>' +
    '<button type="button" data-action="reload-games"' + (state.busy ? ' disabled' : '') + '>Refresh</button></div>' +
    '<p class="note">Administrators can delete a game at any time.</p>' +
    (state.message ? '<p role="status">' + escape(state.message) + '</p>' : '') +
    (state.games.length ? gameCatalog(state.games, state.busy) :
      state.busy || state.message ? '' : '<p>No games yet.</p>') + '</div>';

}

async function loadCatalog(state, message = '') {
  state.busy = true;
  state.message = 'Loading games...';
  drawCatalog(state);
  try {
    const user = await getAdminUser();
    const results = await Promise.allSettled([listPhysicalGames(user),listOnlineGames(user)]);
    if (catalogState !== state) return;
    const games = [], errors = [];
    for (const [i,result] of results.entries()) {
      const mode = i === 0 ? 'physical' : 'online';
      if (result.status === 'fulfilled') games.push(...result.value.map(game => ({...game,mode})));
      else errors.push('Could not load ' + mode + ' games. Refresh to try again.');
    }
    state.games = games.sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0) || a.name.localeCompare(b.name));
    state.message = [message,...errors].filter(Boolean).join(' ');
  } catch (error) {
    state.games = [];
    state.message = error.message;
  } finally {
    state.busy = false;
    drawCatalog(state);
  }
}

function updateAccount(scope,next) {
  const previous = accounts[scope];
  accounts[scope] = next;
  if (scope === 'admin' && previous.status === 'allowed' && (next.status !== 'allowed' || previous.user.uid !== next.user?.uid)) {
    library.clear();
    clearPhysicalInvites();
    clearOnlineInvites();
  }
  const route = readRoute(location.hash);
  if (scope === 'solo' ? route.solo : requiresAdmin(route)) openRoute();
}

const playerEntry = document.querySelector('#player-entry');
const joinSeat = document.querySelector('#join-seat');
const transferSeat = document.querySelector('#transfer-seat');
let confirmedPaste='';
joinSeat.querySelector('form').onsubmit = event => {
  event.preventDefault();
  const input = joinSeat.querySelector('input');
  const hash = playerInviteHash(input.value,location.href);
  if (!hash) {
    joinSeat.querySelector('[role=status]').textContent='Paste your full private Yahtzee player link.';
    input.focus();
    return;
  }
  const thai=new URL(input.value.trim()).searchParams.get('lang')==='th';
  input.value='';
  if(thai){
    const url=new URL(location.href);
    url.searchParams.set('lang','th');
    history.replaceState(history.state,'',url);
  }
  // Raw player links retain their direct Join behavior. Badges still show the named pass.
  confirmedPaste=readRoute(hash).kind==='play'?'#pass/'+hash.slice(1):'';
  location.hash=confirmedPaste || hash;
};
installLanguage();
const guide=document.querySelector('#install-guide');
let installPrompt;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt=event;
});
window.addEventListener('appinstalled',()=>{
  installPrompt=null;
  document.documentElement.classList.add('app-installed');
});
document.addEventListener('click',async event=>{
  if(!event.target.closest('[data-install-game]') || standalone())return;
  if(installPrompt){
    const prompt=installPrompt;
    installPrompt=null;
    try{await prompt.prompt();return;}catch{ /* Show browser instructions instead. */ }
  }
  guide.querySelector('[data-guide]').textContent=/\bLine\//i.test(navigator.userAgent)
    ? 'Open this page in Safari or Chrome from the LINE menu. You can keep playing here.'
    : /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
    ? 'In Safari, tap Share → Add to Home Screen. Turn on Open as Web App, then tap Add.'
    : 'In your browser menu, choose Install app or Add to Home screen.';
  guide.showModal();
});
guide.onclose=()=>{
  guide.querySelector('input').value='';
  guide.querySelector('input').hidden=true;
  guide.querySelector('[role=status]').textContent='';
};
guide.querySelector('[data-copy-seat]').onclick=()=>copyInvitation(guide);
transferSeat.querySelector('button').onclick=()=>copyInvitation(transferSeat);
async function copyInvitation(panel) {
  const hash=playerInviteHash(location.href,location.href);
  if (!hash) return;
  const invite=new URL('./',location.href);
  if(language.get()==='th')invite.searchParams.set('lang','th');
  invite.hash=hash;
  try {
    await navigator.clipboard.writeText(invite.href);
    if(location.hash===hash)panel.querySelector('[role=status]').textContent='Copied. Open Yahtzee on your Home Screen.';
  } catch {
    if(location.hash!==hash)return;
    const input=panel.querySelector('input');
    input.value=invite.href;input.hidden=false;input.focus();input.select();
    panel.querySelector('[role=status]').textContent='Copy the selected link.';
  }
}
function showPlayerEntry(route) {
  const join=route.kind==='home' && !route.solo && !route.inviteSolo;
  if(guide.open)guide.close();
  const handoff=route.kind==='play' && !!route.secret && !standalone() && /\bLine\//i.test(navigator.userAgent);
  playerEntry.hidden=!join&&!handoff;
  updateCodeEntry(join);
  joinSeat.hidden=!join;transferSeat.hidden=!handoff;
  if(!join){joinSeat.open=false;joinSeat.querySelector('input').value='';joinSeat.querySelector('[role=status]').textContent='';}
  transferSeat.querySelector('input').value='';
  transferSeat.querySelector('input').hidden=true;
  transferSeat.querySelector('[role=status]').textContent='';
  transferSeat.open=handoff;
}

let notificationTarget='';
function openRoute() {
  const url=new URL(location.href);
  const targetSeat=/^#return\/(physical|virtual)\/([a-f0-9]{32})\/(\d{1,2})$/.exec(location.hash);
  if(targetSeat){
    const original=location.hash;
    savedPlayerHash('alerts').then(hash=>{
      if(location.hash!==original)return;
      let expected;
      try{expected=localStorage.getItem('yahtzee.turnDevice');}catch{}
      notificationTarget=hash && expected===targetSeat.slice(1).join('/')?hash:'';
      location.replace(notificationTarget?'#pass/'+notificationTarget.slice(1):'#');
    });
    return;
  }
  const thai=url.searchParams.get('lang')==='th';
  let route = readRoute(location.hash);
  if(thai){
    // Consume the hint once. Direct transfers use the same validated entry as a pasted seat.
    url.searchParams.delete('lang');
    if(route.kind==='play' && route.secret){
      confirmedPaste='#pass/'+url.hash.slice(1);
      url.hash=confirmedPaste;
      route=readRoute(url.hash);
    }
    history.replaceState(history.state,'',url);
  }
  showPlayerEntry(route);
  if (route.kind === 'admin' && route.secret) {
    const canonical = (route.mode === 'online' ? '#online/admin/' : '#admin/') + route.id;
    history.replaceState(history.state, '', location.pathname + location.search + canonical);
    delete route.secret;
  }
  const scope = route.solo ? 'solo' : 'admin';
  const access = route.solo ? soloAccess : adminAccess;
  const account = accounts[scope];
  const protectedRoute = requiresAdmin(route) || route.solo;
  const gated = protectedRoute && account.status !== 'allowed';
  setAdminView(route.kind==='admin'||(route.kind==='home'&&!route.solo&&!gated));
  const uid = protectedRoute && !gated ? account.user.uid : null;
  if (current?.hash === location.hash && !gated && !current.gated && current.uid === uid) return;
  const pasted=confirmedPaste!=='' && confirmedPaste===location.hash;
  confirmedPaste='';
  const previous=current?.route.kind==='play' && current.route.secret ? current.hash : '';
  clearTimeout(current?.podiumTimer);
  clearTurn();
  deviceSeat(null);
  current?.provider?.close();
  setPassResolver(null);
  current = undefined;
  composing = false;
  app.replaceChildren();
  lastHTML = '';
  adminBar.hidden = !requiresAdmin(route) || gated;
  catalogState = null;
  catalog.hidden = true;
  catalog.replaceChildren();
  if (route.kind==='pass') {
    const seat=route.seat, online=seat.mode==='online';
    const provider=online ? new OnlineService(seat,config.ONLINE_ENDPOINT || '') : new FirebaseGame(seat);
    const state=current={hash:location.hash,uid,route,provider};
    const active=()=>isCurrent(state);
    app.textContent='Opening your player pass…';
    const read=async()=>{
      if(!online)return provider.read();
      if(!config.ONLINE_ENDPOINT)throw Error();
      const session=await provider.session();
      const game=session.public;
      return {game,player:Object.values(game.players||{}).find(p=>p && String(p.id)===String(session.slot))};
    };
    const target='#'+state.hash.slice('#pass/'.length);
    const fromAlert=notificationTarget===target;
    notificationTarget='';
    Promise.all([import('./boarding-pass.js'),savedPlayerHash()]).then(([{showGuestPass},saved])=>{
      if(!active())return;
      const prior=previous || (saved!==target?saved:'');
      const cancel=()=>location.replace(prior || '#');
      const start=async resumed=>{
        if(!resumed){
          const url=new URL('./',location.href);
          url.hash=target;
          try {await rememberSeat(url.href);} catch { /* Storage is optional. */ }
        }
        if(active())location.replace(target);
      };
      const onValid=()=>{if(thai&&saved!==target&&previous!==target)setLanguage('th');};
      const onUnavailable=async()=>{
        try{await forgetUnavailableSeat(target);}catch{/* Storage may be unavailable. */}
        if(active())location.replace('#');
      };
      return showGuestPass(app,read,active,start,{pasted,resume:fromAlert||(previous||saved)===target,cancel,onValid,
        onUnavailable:fromAlert||saved===target?onUnavailable:undefined});
    }).catch(()=>{if(active())app.textContent='Could not load your pass. Reconnect and reload this page.';});
    return;
  }
  if (gated) {
    current = {hash:location.hash, route, gated:true};
    app.innerHTML = (route.solo?languageChoice():'')+loginView(account.status,account.message,access.localEmulator(),route.solo,Boolean(config.ONLINE_ENDPOINT),lineSignInHandoff(navigator.userAgent,location.href),account.user?.email);
    if (!observed.has(scope)) {
      observed.add(scope);
      try { access.observe(next => updateAccount(scope,next),createFirebaseClient); }
      catch { updateAccount(scope,{status:'unavailable',message:'Google sign-in could not start. Reload to retry.'}); }
    }
    return;
  }
  if (route.kind === 'home' && !route.solo && !route.inviteSolo) {
    catalog.hidden = false;
    catalogState = {games:[],busy:false,message:''};
    loadCatalog(catalogState);
  }
  if (route.mode === 'online') {
    let closed = false, unmount;
    current = {hash:location.hash, uid, route, provider:{close() { closed = true; unmount?.(); }}};
    app.textContent = 'Opening online game…';
    import('./online-screen.js').then(({mountOnline}) => {
      if (!closed) unmount = mountOnline(app,route,config.ONLINE_ENDPOINT || '',route.solo ? account.user.email : '',setPassResolver);
    }).catch(() => {
      if (!closed) app.innerHTML = '<h1>Online game unavailable</h1><p>Reconnect and reopen this link.</p><a href="#">Games</a>';
    });
    return;
  }
  current = {
    hash: location.hash, uid, route, provider: new FirebaseGame(route), onlineEnabled:Boolean(config.ONLINE_ENDPOINT), data: null,
    links: {}, tab: 'main', scope: 'all', draft: emptyDraft(),
    form: { gameName: '', rounds: '13', playerName: '' },
    busy: false, denied: false, connection: route.kind === 'home' ? 'Local' : 'Connecting',
    notice: '', readVersion: 0, shareVersion: 0, copyLink: null, reading: false, resumeRequested: false, pendingScore: null
  };
  if(route.kind==='admin'){
    const provider=current.provider;
    setPassResolver(id=>provider.currentInvite(id));
  }
  if (route.kind === 'invalid') {
    current.connection = 'Unavailable';
    current.notice = 'This game link is incomplete. Open the full link from the host.';
  }
  draw();
  refresh(current);
}

function updateLinks(state) {
  state.links = Object.fromEntries(state.data.players.map(p =>
    [p.id, Boolean(state.data.inviteSlots?.includes(p.id))]));
}

function acceptData(state, data) {
  const old = state.data;
  state.data = data;
  if (state.route.kind === 'play') {
    if(!old && data.player && data.game.status!=='finished')rememberVerifiedSeat(state.route);
    if (old?.game.round !== data.game.round || old?.game.status !== data.game.status ||
        (data.game.ruleset === 'column13' ? old?.game.ordinal !== data.game.ordinal || old?.game.activeSlot !== data.game.activeSlot : data.player.scores.some(s => s.round === data.game.round))) state.draft = emptyDraft();
    if (state.pendingScore) {
      const { request, failure } = state.pendingScore;
      const result = reconcileScore(data, request);
      if (result === 'confirmed') state.notice = (request.ordinal ? CATEGORIES[request.category].label + ' in round ' : 'Round ') + request.round + ' confirmed and locked.';
      else if (result === 'different') state.notice = 'A different score is already locked for this round. Check the scorecard.';
      else state.notice = failure || 'The score is still unconfirmed. Review your entry and try again.';
      state.pendingScore = null;
    }
  } else if (state.route.kind === 'admin') {
    updateLinks(state);
  }
}

function receive(state, data) {
  if (state.connection === 'Live' && !state.pendingScore && JSON.stringify(data) === JSON.stringify(state.data)) return;
  if (state.readError && state.notice === state.readError) state.notice = '';
  state.denied = false;
  state.connection = 'Live';
  acceptData(state, data);
  draw();
}

function readFailed(state, error) {
  if (error.status === 403 || error.status === 404 || error.status === 401) {
    state.provider.stopWatching();
    state.data = null;
    state.copyLink = null;
    state.links = {};
    state.draft = emptyDraft();
    state.pendingScore = null;
    state.denied = true;
    state.connection = 'Access denied';
  } else state.connection = navigator.onLine ? 'Reconnecting' : 'Offline';
  const previousError = state.readError;
  state.readError = state.pendingScore ? 'Confirmation is unknown. Reconnect and check the saved score.' : error.message;
  if (state.pendingScore || state.denied || !state.data || !state.notice || state.notice === previousError) {
    state.notice = state.readError;
  }
  draw();
}

function watch(state) {
  if (document.hidden) return;
  state.provider.watch(data => {
    if (!isCurrent(state) || state.denied || document.hidden) return;
    if (state.busy || state.reading) { state.liveUpdatePending = true; return; }
    if (state.pendingScore && reconcileScore(data, state.pendingScore.request) === 'absent') return;
    receive(state, data);
  }, connected => {
    if (!isCurrent(state) || state.denied) return;
    if (connected) {
      if (state.wasDisconnected) resume(true);
      state.wasConnected = true;
      state.wasDisconnected = false;
    } else if (state.wasConnected) {
      state.wasDisconnected = true;
      state.connection = navigator.onLine ? 'Reconnecting' : 'Offline';
      draw();
    }
  }, error => {
    if (!isCurrent(state)) return;
    ++state.readVersion;
    state.reading = false;
    readFailed(state, error);
  });
}

async function refresh(state, force = false) {
  if (!['main', 'admin', 'play'].includes(state.route.kind) || !isCurrent(state) ||
      (!force && (state.reading || state.busy || state.denied || document.hidden))) return;
  const sequence = ++state.readVersion;
  state.reading = true;
  state.liveUpdatePending = false;
  try {
    const data = await state.provider.read();
    if (!isCurrent(state) || sequence !== state.readVersion) return;
    receive(state, data);
    watch(state);
  } catch (error) {
    if (isCurrent(state) && sequence === state.readVersion) readFailed(state, error);
  } finally {
    if (sequence === state.readVersion) {
      state.reading = false;
      if (state.liveUpdatePending && !state.busy) refresh(state);
    }
  }
}

const allowedForms = { home: ['create'], admin: ['add', 'advance', 'enable-ready', 'rotate', 'profile'], play: ['score', 'profile', 'ready'] };

async function change(action, playerId, profileForm, pickerConfirmed=false) {
  const state = current;
  const { kind, id } = state.route;
  if (state.busy || state.denied || !allowedForms[kind]?.includes(action)) return;
  if (kind !== 'home' && !state.data) return;
  let body;
  const form = state.form;
  try {
    switch (action) {
      case 'create':
        body = { name: form.gameName.trim(), rounds: Number(form.rounds) };
        if (!body.name) throw new Error('Enter a game name.');
        break;
      case 'add':
        body = { id, name: form.playerName.trim() };
        break;
      case 'profile': {
        state.busy = true;
        try { body = {changes:await rosterChanges(profileForm.closest('.profile-editor'))}; }
        finally { state.busy = false; }
        if (!isCurrent(state) || state.denied) return;
        break;
      }
      case 'enable-ready':
      case 'ready':
      case 'advance':
        body = { id, round: state.data.game.round, status: state.data.game.status };
        break;
      case 'rotate':
        body = { id, player: playerId };
        if (!window.confirm('Replace this player’s link? Their old link will stop working.')) return;
        break;
      case 'score': {
        if (state.pendingScore) { await refresh(state, true); return; }
        body = scoreRequest(state.data, state.draft);
        const label = CATEGORIES[body.category].label;
        const bonus = body.extra ? ' and a +100 Yahtzee bonus' : '';
        if (!pickerConfirmed && !state.draft.faces && !window.confirm(language.get()==='th'?
            (body.crossed?'ขีดทิ้ง ':'ยืนยัน ')+translate(label)+(body.crossed?'':' '+body.value+' คะแนน')+
            (body.extra?' และโบนัสยัตเซ +100':'')+' ในรอบที่ '+body.round+' หรือไม่ เมื่อยืนยันแล้วจะแก้ไขไม่ได้':
            (body.crossed ? 'Cross out ' + label : 'Lock ' + label + ' for ' + body.value + ' points') + bonus + ' in round ' +
            body.round + '? Confirmed scores cannot be edited.')) return;
        state.pendingScore = { request: body, failure: '' };
        break;
      }
    }
  } catch (error) {
    if (!isCurrent(state)) return;
    state.notice = error.message;
    draw();
    return;
  }
  ++state.readVersion;
  state.reading = false;
  state.busy = true;
  state.notice = '';
  draw();
  try {
    const result = await state.provider.change(action, body, state.data);
    if (!isCurrent(state)) return;
    if (action === 'create') {
      location.hash = '#admin/' + result.id;
      return;
    }
    if (action === 'add') {
      if (form.playerName.trim() === body.name) form.playerName = '';
      state.notice = 'Player added. Share their private link.';
    }
    if (action === 'rotate') { updateLinks(state); state.notice = 'Private link replaced. Share the new player link.'; }
    if (action === 'profile') {
      for (const entry of body.changes) app.querySelector('[data-profile-slot="' + entry.slot + '"]')?.reset();
      state.notice = 'All profile changes saved.';
    }
  } catch (error) {
    const uncertain = !error.status || error.status >= 500;
    if (!isCurrent(state)) return;
    if (action === 'rotate') updateLinks(state);
    if (action === 'score') {
      if (state.pendingScore) state.pendingScore.failure = uncertain ? '' : error.message;
    } else if (uncertain) {
      state.notice = action === 'create' ?
        'Game creation could not be confirmed. Check your connection before creating another game.' :
        action === 'rotate' ? 'Link replacement could not be confirmed. Replace it again before sharing.' :
        action === 'add' ? 'Player creation could not be confirmed. Check the roster and replace any missing link.' :
        'The change could not be confirmed. Check the refreshed game before trying again.';
    } else state.notice = error.message;
  } finally {
    if (isCurrent(state)) {
      if (kind !== 'home') await refresh(state, true);
      if (isCurrent(state)) {
        state.busy = false;
        draw();
        if (state.resumeRequested || state.liveUpdatePending) {
          state.resumeRequested = false;
          refresh(state);
        }
      }
    }
  }
}

async function share(action, playerId, copyOnly = false) {
  const state = current;
  const { route, data } = state;
  if (!data) return;
  if (state.copyLink) { state.copyLink = null; draw(); }
  const sequence = ++state.shareVersion;
  const stillSharing = () => isCurrent(state) && sequence === state.shareVersion;
  const title = action === 'share-main' ? 'Yahtzee · Read-only scoreboard' :
    action === 'share-admin' ? 'Yahtzee · Admin link' : 'Yahtzee · Private player link';
  async function resolveUrl() {
    let path;
    if (action === 'share-main') {
      path = '#main/' + data.game.id;
    } else if (route.kind === 'admin' && action === 'share-admin') {
      path = '#admin/' + route.id;
    } else if (route.kind === 'admin' && action === 'share-player') {
      try {
        const token = await state.provider.currentInvite(playerId);
        if (!stillSharing() || state.busy) return;
        path = '#play/' + token;
      } catch (error) {
        if (!stillSharing()) return;
        state.notice = error.message;
        if (error.status === 409) {
          state.links[playerId] = false;
          state.copyLink = null;
        }
        draw();
        return;
      }
    } else return;
    return location.origin + location.pathname + path;
  }
  const result = await deliverLink(resolveUrl,title,copyOnly,stillSharing);
  if (!stillSharing()) return;
  if (result === 'copied') { state.notice = title + ' copied.'; draw(); }
  if (result === 'cancelled') {
    state.copyLink = {action,playerId};
    state.notice = 'Sharing closed. You can copy the link.';
    draw();
  }
}

function trackInput(event) {
  if (!current || current.gated || current.route.mode === 'online') return;
  const field = event.target;
  const state = current;
  if (field.matches('[data-one-tap-scoring]')) {
    if (event.type === 'change') {
      setOneTapScoring(field.checked);
      draw();
    }
    return;
  }
  if (field.name === 'faces' && state.draft.faces !== field.value) {
    state.draft = { ...emptyDraft(), faces: field.value };
    draw();
  } else if (field.matches('input[data-category]')) {
    state.draft.category = field.dataset.category;
    state.draft.value = field.value;
    app.querySelectorAll('input[data-category]').forEach(other => { if (other !== field) other.value = ''; });
    const form = app.querySelector('form[data-action="score"]');
    if (form?.elements.category) form.elements.category.value = state.draft.category;
    const confirm = form?.querySelector('button[type="submit"]');
    if (confirm) confirm.disabled = state.busy || (!state.pendingScore && !field.value);
  } else if (field.name === 'extra') state.draft.extra = field.checked;
  else if (Object.hasOwn(state.form, field.name)) state.form[field.name] = field.value;
}

app.addEventListener('input', trackInput);
app.addEventListener('change', trackInput);
app.addEventListener('compositionstart', () => { composing = true; });
app.addEventListener('compositionend', event => { composing = false; trackInput(event); requestAnimationFrame(draw); });
app.addEventListener('submit', event => {
  if (!current || current.gated || current.route.mode === 'online') return;
  event.preventDefault();
  if (event.target.closest('.profile-editor')) {
    change('profile', event.target.dataset.profileSlot, event.target);
    return;
  }
  change(event.target.dataset.action);
});
app.addEventListener('click', event => {
  const preset = event.target.closest('button[data-round-preset]');
  if (preset) {
    const rounds = preset.form.elements.rounds;
    rounds.value = preset.dataset.roundPreset;
    rounds.dispatchEvent(new Event('input', {bubbles:true}));
    return;
  }
  if (!current || current.gated || current.route.mode === 'online') return;
  const podiumAction = event.target.closest('button[data-podium-action]')?.dataset.podiumAction;
  if (podiumAction) {
    if (podiumAction === 'continue' && (current.route.kind !== 'admin' || current.busy || current.connection !== 'Live')) return;
    current.dismissedPodium = podiumAction === 'reopen' ? null : current.data.game.round;
    current.reopenedPodium = podiumAction === 'reopen' ? current.data.game.round : null;
    if (podiumAction === 'continue') change('advance');
    else draw();
    return;
  }
  if (event.target.closest('[data-score-review] > summary')) requestAnimationFrame(()=>revealScorecardColumn(app));
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, id } = button.dataset;
  if (action==='physical-score'||action==='physical-settings'){
    const state=current, stamp=physicalStamp(state);
    if(state.route.kind!=='play'||!state.data?.player)return;
    import('./physical-score-ui.js').then(ui=>{
      if(!isCurrent(state)||physicalStamp(state)!==stamp||state.denied||document.querySelector('dialog.physical-picker[open]'))return;
      const {game,player}=state.data;
      physicalSession={state,stamp,ui};
      if(action==='physical-settings'){ui.openPhysicalSettings(game,player);return}
      if(state.connection!=='Live'||state.busy||state.pendingScore)return;
      const category=Number(id);
      ui.openPhysicalScore({game,player,category,label:CATEGORIES[category].label,commit:draft=>{
        if(!isCurrent(state)||physicalStamp(state)!==stamp||state.connection!=='Live'||state.busy||state.pendingScore)return;
        state.draft=draft;change('score',undefined,undefined,true);
      }});
    }).catch(()=>{if(isCurrent(state)){state.notice='Could not open the score controls. Please try again.';draw()}});
    return;
  }
  if (action === 'export-result' || action === 'share-result') {
    const state = current;
    if (state.route.kind === 'admin' && accounts.admin.status === 'allowed' && !state.denied && state.data) {
      deliverResult(action,state.data.game,state.data.players,'physical').catch(()=>'Could not save the result.').then(message=>{
        if (message && isCurrent(state)) { state.notice = message; draw(); }
      });
    }
    return;
  }
  if (action === 'assisted' && current.connection === 'Live' && !current.busy && !current.pendingScore) {
    const {faces} = current.draft;
    if (!/^[1-6]{5}$/.test(faces)) return;
    const option = scoreOptions([...faces].map(Number),scoresForRound(current.data.game,current.data.player.scores))
      .find(entry=>entry.category === Number(id));
    if (!option) return;
    current.draft = {faces,category:id,value:String(option.value),extra:Boolean(option.extra)};
    if (getOneTapScoring()) { change('score'); return; }
    draw();
    if (!event.detail) app.querySelector('.inline-confirm')?.focus({preventScroll:true});
  }
  if (['copy-main','copy-admin','copy-player'].includes(action)) share(action.replace('copy-', 'share-'), id, true);
  if (action.startsWith('share-')) share(action, id);
  if (action === 'copy-link' && current.copyLink) share(current.copyLink.action, current.copyLink.playerId, true);
  if (action === 'retry' && !current.busy) refresh(current, true);
  if (action === 'tab') { current.tab = id; draw(); }
  if (action === 'scope') { current.scope = id; draw(); }
  if (['rotate','ready','enable-ready'].includes(action)) change(action,id);

});

app.addEventListener('cancel', event => {
  if (current?.route.mode === 'online' || !event.target.matches('.round-podium')) return;
  event.preventDefault();
  current.dismissedPodium = current.data.game.round;
  draw();
}, true);

function resume(event) {
  if(document.hidden)clearTurn();
  if (!current || current.gated || current.route.mode === 'online') return;
  if (document.hidden) { current.provider.stopWatching(); return; }
  if (!current.busy) refresh(current);
  else if (event) current.resumeRequested = true;
}

window.addEventListener('hashchange', openRoute);
document.addEventListener('visibilitychange', resume);
window.addEventListener('pageshow', resume);
window.addEventListener('online', resume);
window.addEventListener('offline', () => {
  if (current?.data) { current.connection = 'Offline'; draw(); }
});
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-auth]');
  if (!button || button.disabled) return;
  button.disabled = true;
  const route = readRoute(location.hash);
  const access = route.solo ? soloAccess : adminAccess;
  const account = accounts[route.solo ? 'solo' : 'admin'];
  try {
    if (button.dataset.auth === 'logout') await access.logout();
    else {
      const field = app.querySelector('[name="emulatorEmail"]');
      if (field && !field.reportValidity()) return;
      await access.signIn(field?.value);
    }
  } catch (error) {
    if (current?.gated) app.innerHTML = loginView(account.status,error.message,access.localEmulator(),route.solo,Boolean(config.ONLINE_ENDPOINT),lineSignInHandoff(navigator.userAgent,location.href),account.user?.email);
  } finally { button.disabled = false; }
});

catalog.addEventListener('click', async event => {
  const state = catalogState;
  const button = event.target.closest('button[data-action]');
  if (!state || state.busy || !button || button.disabled) return;
  if (button.dataset.action === 'reload-games') { await loadCatalog(state); return; }
  if (button.dataset.action !== 'delete-game') return;
  const key = button.closest('[data-game]')?.dataset.game;
  const game = state.games.find(item => item.mode+'/'+item.id === key);
  if (!game) return;
  const mode = game.mode === 'online' ? 'Online' : 'Physical';
  if (!window.confirm('Permanently delete "' + game.name + '" (' + mode + ' dice), including all players and scores?')) return;
  state.busy = true;
  state.message = 'Deleting game...';
  drawCatalog(state);
  let message;
  try {
    const user = await getAdminUser();
    const remove = game.mode === 'online' ? deleteOnlineGame : deletePhysicalGame;
    await remove(user,game.id);
    message = 'Deleted "' + game.name + '".';
  } catch (error) { message = error.message || 'Could not confirm deletion. Check the refreshed game list.'; }
  if (catalogState === state) await loadCatalog(state,message);
});

const standalone=()=>navigator.standalone || matchMedia('(display-mode: standalone)').matches;
async function launch(){
  if(standalone())document.documentElement.classList.add('app-installed');
  // Only an icon launch at the app root resumes. Games and explicit routes still work.
  if(standalone() && !location.hash && !location.search){
    const saved=await Promise.race([savedPlayerHash(),new Promise(resolve=>setTimeout(()=>resolve(''),2500))]);
    if(current || location.hash)return;
    if(saved){location.replace('#pass/'+saved.slice(1));return;}
  }
  openRoute();
}
launch();
