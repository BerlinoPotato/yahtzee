const capability = /^[0-9a-f]{32}$/;

export function readRoute(hash) {
  const path = hash.replace(/^#/, '');
  if (!path) return { kind: 'home' };
  const parts = path.split('/');
  if (parts[0] === 'online') {
    const [, kind, id, secret] = parts;
    if (parts.length === 1) return {kind:'home', mode:'online'};
    if (parts.length === 3 && kind === 'main' && capability.test(id)) return {kind, id, mode:'online'};
    if (parts.length === 4 && ['admin','play'].includes(kind) && capability.test(id) && capability.test(secret)) {
      return {kind, id, secret, mode:'online'};
    }
    return {kind:'invalid'};
  }
  const [kind, first, second] = parts;
  if (parts.length === 2 && capability.test(first)) {
    if (kind === 'main') return { kind, id: first };
    if (kind === 'play') return { kind, secret: first };
  }
  if (parts.length === 3 && kind === 'admin' && capability.test(first) && capability.test(second)) {
    return { kind, id: first, secret: second };
  }
  return { kind: 'invalid' };
}

export function scoreRequest({ game, player }, draft) {
  if (game.status !== 'playing' || player.scores.some(s => s.round === game.round)) {
    throw new Error('This round is closed.');
  }
  const category = Number(draft.category);
  const value = Number(draft.value);
  if (draft.category === '' || !Number.isInteger(category) || category < 0 || category > 12 ||
      draft.value === '' || !Number.isInteger(value) || value < 0 || value > 50) {
    throw new Error('Enter a whole number in one unused category.');
  }
  if (player.scores.some(s => s.category === category)) throw new Error('This category is locked.');
  const fixedScores = [25, 30, 40, 50];
  const face = category + 1;
  let valid;
  if (category < 6) valid = value % face === 0 && value <= 5 * face;
  else if (category >= 8 && category <= 11) valid = value === fixedScores[category - 8];
  else valid = value >= 5 && value <= 30;
  if (value !== 0 && !valid) throw new Error('Check the points for this category. Zero is allowed.');
  if (draft.extra && !player.scores.some(s => s.category === 11 && s.value === 50 && s.round < game.round)) {
    throw new Error('An extra Yahtzee requires a 50-point Yahtzee in an earlier round.');
  }
  return { round: game.round, category, value, extra: draft.extra ? 1 : 0 };
}

export function reconcileScore({ player }, request) {
  const record = player.scores.find(s => s.round === request.round);
  if (!record) return 'absent';
  return ['category', 'value', 'extra'].every(key => record[key] === request[key]) ? 'confirmed' : 'different';
}

export function gameLibrary(storage) {
  const admins = new Map();
  const playerLinks = new Map();
  const key = 'yahtzee.live.recent';
  let records = [];
  let persistent = Boolean(storage);
  function history() {
    if (persistent) {
      try {
        const saved = JSON.parse(storage.getItem(key));
        records = Array.isArray(saved) ? saved.filter(item => item && capability.test(item.id) && typeof item.name === 'string')
          .map(({ id, name, mode }) => mode === 'online' ? { id, name, mode } : { id, name }) : [];
      } catch { persistent = false; }
    }
    return records;
  }
  return {
    get persistent() { return persistent; },
    adminLink(id, mode) { return admins.get(mode === 'online' ? 'online/' + id : id) || ''; },
    visit(id, name, secret, mode) {
      const online = mode === 'online';
      if (capability.test(secret)) admins.set(online ? 'online/' + id : id, secret);
      const items = history();
      const same = item => item?.id === id && (item.mode === 'online') === online;
      if (same(items[0]) && items[0].name === name) return;
      records = [online ? {id,name,mode} : {id,name}, ...items.filter(item => !same(item))].slice(0, 30);
      if (persistent) {
        try { storage.setItem(key, JSON.stringify(records)); }
        catch { persistent = false; }
      }
    },
    recent() {
      return history().map(item => ({ ...item, admin: admins.has(item.mode === 'online' ? 'online/' + item.id : item.id) }));
    },
    playerLink(id, adminSecret, playerId, value) {
      if (!adminSecret || admins.get(id) !== adminSecret) return '';
      const key = id + '.' + playerId;
      if (value === '') playerLinks.delete(key);
      else if (capability.test(value)) playerLinks.set(key, value);
      return playerLinks.get(key) || '';
    }
  };
}
