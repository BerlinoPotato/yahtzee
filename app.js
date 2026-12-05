import { scoreOptions } from './js/dice-scoring.mjs';
import { FirebaseGame } from './firebase-provider.js';
import * as config from './config.js';
import { gameLibrary, readRoute, reconcileScore, scoreRequest } from './client-state.js';
import { CATEGORIES, render } from './views.js';

const app = document.querySelector('#app');
let storage;
try { storage = window.localStorage; } catch { /* Private browsing may disable storage. */ }
const library = gameLibrary(storage);
let current;
let lastHTML = '';
let composing = false;
const emptyDraft = () => ({ category: '', value: '', extra: false });
const isCurrent = state => current === state && state.hash === location.hash;

function draw() {
  if (composing || current?.route.mode === 'online') return;
  const html = render(current);
  if (html === lastHTML) return;
  const focused = document.activeElement;
  const controls = 'input,select,button,a';
  const identity = el => [el.tagName, el.name, el.dataset.category, el.dataset.action,
    el.dataset.id, el.getAttribute('href'), el.form?.dataset.action].join('|');
  const focusKey = app.contains(focused) && focused.matches(controls) ? identity(focused) : null;
  const selection = focusKey && focused.tagName === 'INPUT' ? focused.selectionStart : null;
  const end = selection === null ? null : focused.selectionEnd;
  const scroll = [...app.querySelectorAll('.score-scroll,.view-tabs')].map(el => el.scrollLeft);
  app.innerHTML = html;
  lastHTML = html;
  if (focusKey) {
    const replacement = [...app.querySelectorAll(controls)].find(el => identity(el) === focusKey);
    replacement?.focus({ preventScroll: true });
    if (replacement && selection !== null) replacement.setSelectionRange?.(selection, end);
  }
  app.querySelectorAll('.score-scroll,.view-tabs').forEach((el, index) => { el.scrollLeft = scroll[index] ?? 0; });
}

function openRoute() {
  const route = readRoute(location.hash);
  if (current?.hash === location.hash) return;
  current?.provider.close();
  composing = false;
  app.replaceChildren();
  lastHTML = '';
  if (route.mode === 'online') {
    let closed = false, unmount;
    current = {hash:location.hash, route, provider:{close() { closed = true; unmount?.(); }}};
    app.textContent = 'Opening online game…';
    import('./online-screen.js').then(({mountOnline}) => {
      if (!closed) unmount = mountOnline(app,route,config.ONLINE_ENDPOINT || '',library);
    }).catch(() => {
      if (!closed) app.innerHTML = '<h1>Online game unavailable</h1><p>Reconnect and reopen this link.</p><a href="#">Games</a>';
    });
    return;
  }
  current = {
    hash: location.hash, route, provider: new FirebaseGame(route), onlineEnabled:Boolean(config.ONLINE_ENDPOINT), data: null, recent: route.kind === 'home' ? library.recent() : [],
    links: {}, tab: 'main', scope: route.kind === 'play' ? 'current' : 'all', draft: emptyDraft(),
    form: { gameName: '', rounds: '13', playerName: '', displayName: '' },
    busy: false, denied: false, connection: route.kind === 'home' ? 'Local' : 'Connecting',
    notice: '', readVersion: 0, shareVersion: 0, copyLink: null, reading: false, resumeRequested: false, pendingScore: null
  };
  if (route.kind === 'invalid') {
    current.connection = 'Unavailable';
    current.notice = 'This game link is incomplete. Open the full link from the host.';
  }
  draw();
  refresh(current);
}

function updateLinks(state) {
  const { id, secret } = state.route;
  state.links = Object.fromEntries(state.data.players.map(p =>
    [p.id, Boolean(library.playerLink(id, secret, p.id))]));
}

function acceptData(state, data) {
  const old = state.data;
  state.data = data;
  if (state.route.kind === 'play') {
    if (!old || state.form.displayName === old.player.name) state.form.displayName = data.player.name;
    if (old?.game.round !== data.game.round || old?.game.status !== data.game.status ||
        data.player.scores.some(s => s.round === data.game.round)) state.draft = emptyDraft();
    if (state.pendingScore) {
      const { request, failure } = state.pendingScore;
      const result = reconcileScore(data, request);
      if (result === 'confirmed') state.notice = 'Round ' + request.round + ' confirmed and locked.';
      else if (result === 'different') state.notice = 'A different score is already locked for this round. Check the scorecard.';
      else state.notice = failure || 'The score is still unconfirmed. Review your entry and try again.';
      state.pendingScore = null;
    }
  } else {
    if (!old || old.game.name !== data.game.name) library.visit(data.game.id, data.game.name, state.route.secret);
    if (state.route.kind === 'admin') {
      updateLinks(state);
      if (!library.persistent && !state.notice) state.notice = 'Recent games are available only in this tab. Bookmark the game links you need.';
    }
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

const allowedForms = { home: ['create'], admin: ['add', 'advance', 'rotate'], play: ['name', 'score'] };

async function change(action, playerId) {
  const state = current;
  const { kind, id, secret } = state.route;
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
      case 'name':
        body = { name: form.displayName.trim() };
        if (!body.name) throw new Error('Enter your display name.');
        break;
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
        if (!window.confirm('Lock ' + label + ' for ' + body.value + ' points' + bonus + ' in round ' +
            body.round + '? Confirmed scores cannot be edited.')) return;
        state.pendingScore = { request: body, failure: '' };
        break;
      }
    }
  } catch (error) {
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
    if (action === 'create') {
      library.visit(result.id, body.name, result.secret);
      if (isCurrent(state)) location.hash = '#admin/' + result.id + '/' + result.secret;
      return;
    }
    if (action === 'add' || action === 'rotate') {
      library.playerLink(id, secret, action === 'add' ? result.id : body.player, result.secret);
    }
    if (!isCurrent(state)) return;
    if (action === 'add') {
      if (form.playerName.trim() === body.name) form.playerName = '';
      state.notice = 'Player added. Share their private link.';
    }
    if (action === 'rotate') { updateLinks(state); state.notice = 'Private link replaced. Share the new player link.'; }
    if (action === 'name') {
      if (form.displayName.trim() === body.name) form.displayName = body.name;
      state.notice = 'Display name saved.';
    }
  } catch (error) {
    const uncertain = !error.status || error.status >= 500;
    if (action === 'rotate' && uncertain) library.playerLink(id, secret, body.player, '');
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
  let path;
  let title;
  if (action === 'share-main') {
    path = '#main/' + data.game.id;
    title = 'Yahtzee Live · Read-only scoreboard';
  } else if (route.kind === 'admin' && action === 'share-admin') {
    path = '#admin/' + route.id + '/' + route.secret;
    title = 'Yahtzee Live · Private host link';
  } else if (route.kind === 'admin' && action === 'share-player') {
    const token = library.playerLink(route.id, route.secret, playerId);
    if (!token) {
      updateLinks(state);
      state.notice = 'This browser has no saved link for this player. Replace the link to share it.';
      draw();
      return;
    }
    try {
      await state.provider.verifyPlayer(playerId, token);
    } catch (error) {
      if (!stillSharing() || library.playerLink(route.id, route.secret, playerId) !== token) return;
      if ([401, 403, 404].includes(error.status)) {
        library.playerLink(route.id, route.secret, playerId, '');
        updateLinks(state);
        state.notice = 'This player link has been replaced. Generate a new link to share.';
      } else state.notice = 'Could not check this private link. Reconnect and share it again.';
      draw();
      return;
    }
    if (!stillSharing() || state.busy || library.playerLink(route.id, route.secret, playerId) !== token) return;
    path = '#play/' + token;
    title = 'Yahtzee Live · Private player link';
  } else return;
  const url = location.origin + location.pathname + path;
  try {
    if (!copyOnly && navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch (error) {
        if (!stillSharing() || !state.data) return;
        if (error.name === 'AbortError') {
          state.copyLink = { action, playerId };
          state.notice = 'Sharing closed. You can copy the link.';
          draw();
          return;
        }
      }
    }
    await navigator.clipboard.writeText(url);
    if (stillSharing()) { state.notice = title + ' copied.'; draw(); }
  } catch {
    if (stillSharing()) window.prompt('Copy this link', url);
  }
}

function trackInput(event) {
  if (current.route.mode === 'online') return;
  const field = event.target;
  const state = current;
  if (field.name === 'faces' && state.draft.faces !== field.value) {
    state.draft = { ...emptyDraft(), faces: field.value };
    draw();
  } else if (field.name === 'assisted') {
    const faces = state.draft.faces;
    const option = scoreOptions([...faces].map(Number), state.data.player.scores)
      .find(entry => String(entry.category) === field.value);
    state.draft = option ? { faces, category: String(option.category), value: String(option.value), extra: Boolean(option.extra) } : { ...emptyDraft(), faces };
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
  if (current.route.mode === 'online') return;
  event.preventDefault();
  change(event.target.dataset.action);
});
app.addEventListener('click', event => {
  if (current.route.mode === 'online') return;
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, id } = button.dataset;
  if (action.startsWith('share-')) share(action, id);
  if (action === 'copy-link' && current.copyLink) share(current.copyLink.action, current.copyLink.playerId, true);
  if (action === 'retry' && !current.busy) refresh(current, true);
  if (action === 'tab') { current.tab = id; draw(); }
  if (action === 'scope') { current.scope = id; draw(); }
  if (action === 'rotate') change(action, id);
  if (action === 'open-admin' && current.route.kind === 'home') {
    const online = id.startsWith('online/'), gameId = online ? id.slice(7) : id;
    const secret = library.adminLink(gameId,online ? 'online' : 'physical');
    if (secret) location.hash = (online ? '#online/admin/' : '#admin/') + gameId + '/' + secret;
  }
});

function resume(event) {
  if (!current || current.route.mode === 'online') return;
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
window.addEventListener('storage', () => {
  if (current?.route.mode === 'online') return;
  if (current.route.kind === 'home') current.recent = library.recent();
  if (current.route.kind === 'admin' && current.data) updateLinks(current);
  draw();
});
openRoute();
