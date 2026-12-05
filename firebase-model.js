const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
export const newSecret = () => hex(crypto.getRandomValues(new Uint8Array(16)));

export async function credentialsFor(seed) {
  async function digest(label) {
    const bytes = new TextEncoder().encode('yahtzee-live/' + label + '/v1:' + seed);
    return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  }
  const [email, password] = await Promise.all([digest('email'), digest('password')]);
  return { email: email + '@links.invalid', password };
}

export const problem = (message, status) => Object.assign(new Error(message), { status });

function playerRecord(id, raw) {
  if (!raw) throw problem('This player link is unavailable.', 403);
  const scores = Object.entries(raw.scores || {}).filter(([, record]) => record)
    .map(([round, record]) => ({ round: Number(round), ...record }))
    .sort((a, b) => a.round - b.round);
  return { id, name: raw.name, scores };
}

export function gameData(id, raw) {
  if (!raw?.meta) throw problem('Game not found.', 404);
  return {
    game: { id, ...raw.meta },
    players: Object.entries(raw.players || {}).filter(([, player]) => player)
      .map(([slot, player]) => playerRecord(slot, player))
  };
}

export function playerData(id, meta, slot, player) {
  if (!meta) throw problem('Game not found.', 404);
  return { game: { id, ...meta }, player: playerRecord(slot, player) };
}

export function advanceMeta({ name, max_rounds, round, status }) {
  if (status === 'setup') return { name, max_rounds, round, status: 'playing' };
  if (status !== 'playing') throw problem('This game has finished.', 409);
  return round === max_rounds ? { name, max_rounds, round, status: 'finished' } :
    { name, max_rounds, round: round + 1, status };
}
