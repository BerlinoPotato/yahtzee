import { scoresForRound } from './js/dice-scoring.mjs';

const capability = /^[0-9a-f]{32}$/;

export function readRoute(hash) {
  const path = hash.replace(/^#/, '');
  if (!path) return { kind: 'home' };
  if (/^join[/][0-9]{6}$/.test(path)) return {kind:'home',code:path.slice(5)};
  if (/^pass\/(?:online\/play\/[0-9a-f]{32}|play)\/[0-9a-f]{32}$/.test(path)) {
    return {kind:'pass',seat:readRoute(path.slice(5))};
  }
  const parts = path.split('/');
  if (parts[0] === 'solo') {
    if (parts.length === 1) return {kind:'home',mode:'online',solo:true};
    if (parts.length === 2 && capability.test(parts[1])) return {kind:'play',mode:'online',solo:true,id:parts[1]};
    return {kind:'invalid'};
  }
  if (path === 'online/solo-invite') return {kind:'home',mode:'online',inviteSolo:true};
  if (parts[0] === 'online') {
    const [, kind, id, secret] = parts;
    if (parts.length === 1) return {kind:'home', mode:'online'};
    if (parts.length === 3 && ['main','admin'].includes(kind) && capability.test(id)) return {kind, id, mode:'online'};
    if (parts.length === 4 && ['admin','play'].includes(kind) && capability.test(id) && capability.test(secret)) {
      return {kind, id, secret, mode:'online'};
    }
    return {kind:'invalid'};
  }
  const [kind, first, second] = parts;
  if (parts.length === 2 && capability.test(first)) {
    if (kind === 'main' || kind === 'admin') return { kind, id: first };
    if (kind === 'play') return { kind, secret: first };
  }
  if (parts.length === 3 && kind === 'admin' && capability.test(first) && capability.test(second)) {
    return { kind, id: first, secret: second };
  }
  return { kind: 'invalid' };
}

// Invitations travel between browser contexts through an explicit paste.
export function playerInviteHash(text, appUrl) {
  const root = new URL('./', appUrl);
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  if (url.origin !== root.origin || url.username || url.password ||
      ![root.pathname, root.pathname+'index.html'].includes(url.pathname)) return null;
  const route = readRoute(url.hash);
  return route.kind === 'pass' || (route.kind === 'play' && route.secret) ? url.hash : null;
}

export function scoreRequest({ game, player }, draft) {
  const column = game.ruleset === 'column13';
  const used = scoresForRound(game, player.scores);
  if (game.status !== 'playing' || (column ? game.activeSlot !== player.id : player.scores.some(s => s.round === game.round))) {
    throw new Error('This round is closed.');
  }
  const category = Number(draft.category);
  const value = Number(draft.value);
  if (draft.category === '' || !Number.isInteger(category) || category < 0 || category > 12 ||
      draft.value === '' || !Number.isInteger(value) || value < 0 || value > 50) {
    throw new Error('Enter a whole number in one unused category.');
  }
  if (used.some(s => s.category === category)) throw new Error('This category is locked.');
  const fixedScores = [25, 30, 40, 50];
  const face = category + 1;
  let valid;
  if (category < 6) valid = value % face === 0 && value <= 5 * face;
  else if (category >= 8 && category <= 11) valid = value === fixedScores[category - 8];
  else valid = value >= 5 && value <= 30;
  if (value !== 0 && !valid) throw new Error('Check the points for this category. Zero is allowed.');
  if (draft.extra && !used.some(s => s.category === 11 && s.value === 50 && (column || s.round < game.round))) {
    throw new Error(column ? 'First score a 50-point Yahtzee in this column.' : 'An extra Yahtzee requires a 50-point Yahtzee in an earlier round.');
  }
  return { round: game.round, ...(column ? {ordinal:game.ordinal} : {}), category, value, extra: draft.extra ? 1 : 0, ...(column && value === 0 ? {crossed:true} : {}) };
}

export function reconcileScore({ player }, request) {
  const record = player.scores.find(s => s.round === request.round && (request.ordinal === undefined || s.ordinal === request.ordinal));
  if (!record) return 'absent';
  return ['category', 'value', 'extra'].every(key => record[key] === request[key]) ? 'confirmed' : 'different';
}

export function requiresAdmin(route) {
  return !route.solo && route.kind !== 'play' && route.kind !== 'pass';
}

export function gameLibrary(storage) {
  // Retire the previous public recent-games cache on the first visit after upgrade.
  try { storage?.removeItem('yahtzee.live.recent'); } catch { /* Storage may be disabled. */ }
  const links = new Map();
  return {
    clear() { links.clear(); },
    playerLink(id, playerId, value) {
      const key = id + '/' + playerId;
      if (value === '') links.delete(key);
      else if (capability.test(value)) links.set(key, value);
      return links.get(key) || '';
    }
  };
}

// Begin a direct clipboard write during the tap, even when the invite needs
// an asynchronous revocation check. A failed check never supplies link text.
export async function deliverLink(resolveUrl, title, copyOnly, stillCurrent) {
  const urlPromise = resolveUrl();
  let eagerWrite;
  if (copyOnly && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const text = urlPromise.then(url => {
      if (!url || !stillCurrent()) throw new Error('Link unavailable');
      return new Blob([url],{type:'text/plain'});
    });
    // A platform may reject item construction before it takes ownership.
    text.catch(() => {});
    try {
      eagerWrite = navigator.clipboard.write([new ClipboardItem({'text/plain':text})])
        .then(() => true, () => false);
    } catch { /* The plain-text clipboard path is still available. */ }
  }
  const url = await urlPromise;
  if (!url || !stillCurrent()) return;
  if (eagerWrite && await eagerWrite) return 'copied';
  if (!stillCurrent()) return;
  if (!copyOnly && navigator.share) {
    try { await navigator.share({title,url}); return; }
    catch (error) {
      if (!stillCurrent()) return;
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  try { await navigator.clipboard.writeText(url); return 'copied'; }
  catch { if (stillCurrent()) window.prompt('Copy this link',url); }
}

const oneTapKey = 'yahtzee.oneTapScoring';
let sessionOneTap = false;

export function getOneTapScoring(storage) {
  try { return (storage ?? globalThis.localStorage).getItem(oneTapKey) === 'true'; }
  catch { return sessionOneTap; }
}

export function setOneTapScoring(enabled, storage) {
  sessionOneTap = enabled === true;
  try { (storage ?? globalThis.localStorage).setItem(oneTapKey,String(sessionOneTap)); }
  catch { /* Keep the setting for this session when storage is unavailable. */ }
}

export function scorePreferenceControl(storage) {
  return '<label class="one-tap-setting"><input type="checkbox" data-one-tap-scoring' +
    (getOneTapScoring(storage) ? ' checked' : '') + '> Lock scores with one tap</label>';
}
