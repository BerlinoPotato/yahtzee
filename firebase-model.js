import {gameTotals} from './js/dice-scoring.mjs';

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
  for (const [round, card] of Object.entries(raw.cards || {})) {
    for (const [ordinal, record] of Object.entries(card || {})) {
      if (record) scores.push({ ...record, round: Number(round), ordinal: Number(ordinal) });
    }
  }
  return { id, name: raw.name, ...(raw.diceSet ? {diceSet:raw.diceSet} : {}), ...(raw.avatar ? {avatar: raw.avatar} : {}), scores };
}

export function gameData(id, raw) {
  if (!raw?.meta) throw problem('Game not found.', 404);
  const players = Object.entries(raw.players || {}).filter(([, player]) => player)
    .map(([slot, player]) => playerRecord(slot, player));
  const game = {id, ...raw.meta};
  if (raw.readyGate === true) {
    game.readyGate = true;
    game.readySlots = Object.keys(raw.ready?.[game.round] || {}).filter(slot => raw.ready[game.round][slot] === true);
    game.seatCount = players.length;
    game.lastSlot = players.at(-1)?.id;
    game.completedAt = raw.players?.[game.lastSlot]?.cards?.[game.round]?.[13]?.confirmedAt;
  }
  if (game.ruleset === 'column13') {
    const counts = players.map(player => player.scores.filter(score => score.round === game.round).length);
    const minimum = Math.min(13,...counts);
    game.ordinal = Math.min(13,minimum + 1);
    game.activeSlot = minimum < 13 && game.status === 'playing' ? players[counts.indexOf(minimum)].id : null;
  }
  return {game, players};
}

export function playerData(id, meta, slot, player) {
  if (!meta) throw problem('Game not found.', 404);
  return { game: { id, ...meta }, player: playerRecord(slot, player) };
}

export function physicalRoundResult(game, players) {
  const finished = game.status === 'finished';
  if (!players?.length || (!finished && (game.status !== 'playing' || game.round === game.max_rounds))) return null;
  const required = game.ruleset === 'column13' ? 13 : 1;
  if (!players.every(player => player.scores.filter(score => score.round === game.round).length === required)) return null;
  return {
    round:game.round, finished,
    players:players.map(({name,avatar,scores}, index) => {
      const total = gameTotals(game,scores).grand;
      const previous = gameTotals(game,scores.filter(score => score.round < game.round)).grand;
      return {name:name || 'Player ' + (index + 1),avatar,total:finished && game.readyGate ? total : total - previous};
    })
  };
}

export function advanceMeta({ name, max_rounds, round, status, ruleset }) {
  const rule = ruleset ? {ruleset} : {};
  if (status === 'setup') return { ...rule, name, max_rounds, round, status: 'playing' };
  if (status !== 'playing') throw problem('This game has finished.', 409);
  return round === max_rounds ? { ...rule, name, max_rounds, round, status: 'finished' } :
    { ...rule, name, max_rounds, round: round + 1, status };
}
