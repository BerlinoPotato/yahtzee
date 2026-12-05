import { createHash } from 'node:crypto';
import { scoreOptions, scoreTotals } from '../js/dice-scoring.mjs';

const idPattern = /^[0-9a-f]{32}$/;
const uidPattern = /^[A-Za-z0-9_-]{1,128}$/;
const timerOptions = [0, 30, 60, 90, 120];
const timeoutPolicies = ['warning', 'admin', 'extend-only', 'auto'];
const maxPlayers = 20;
const retainedEvents = 48;
const retainedReceipts = 256;

export class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireThat(condition, status, message) {
  if (!condition) throw new GameError(status, message);
}

const requireSetup = game => requireThat(game.status === 'setup', 409, 'The roster is locked after the game starts.');
const requirePlaying = game => requireThat(game.status === 'playing', 409, 'This game has no active turn.');

export function validGameId(value) {
  return typeof value === 'string' && idPattern.test(value);
}

function readName(value, optional = false) {
  const name = optional && value === undefined ? '' : value;
  requireThat(typeof name === 'string' && name.trim().length <= 60 && (optional || name.trim().length > 0),
    400, 'Enter a name of 1–60 characters.');
  return name.trim();
}

function readSettings({ timerSeconds, timeoutPolicy }, defaults) {
  const time = timerSeconds === undefined ? defaults.timerSeconds : timerSeconds;
  const policy = timeoutPolicy === undefined ? defaults.timeoutPolicy : timeoutPolicy;
  requireThat(timerOptions.includes(time) && timeoutPolicies.includes(policy), 400, 'Invalid timer settings.');
  return { timerSeconds: time, timeoutPolicy: policy };
}

function array(value) {
  return Object.values(value ?? {}).filter(item => item !== null);
}

function publicView(raw) {
  const game = { ...raw, players: array(raw.players).map(player => ({ ...player, scores: array(player.scores) })),
    turnOrder: array(raw.turnOrder), events: array(raw.events) };
  if (raw.turn) game.turn = { ...raw.turn, dice: array(raw.turn.dice), held: array(raw.turn.held) };
  if (raw.winners) game.winners = array(raw.winners);
  return game;
}

export function session(record, uid) {
  requireThat(record, 404, 'Game not found.');
  if (record.hostUid === uid) return { role: 'admin', public: publicView(record.public) };
  const slot = Object.keys(record.owners ?? {}).find(key => record.owners[key] === uid);
  requireThat(slot !== undefined, 403, 'This private game link is unavailable.');
  return { role: 'player', slot, public: publicView(record.public) };
}

function mark(game, context, type, payload = {}, turnId = game.turn?.id ?? '') {
  const seq = (game.event?.seq ?? 0) + 1;
  const event = {
    ...payload, id: game.id + ':' + seq, gameId: game.id, turnId, seq,
    version: game.version, type, at: context.now
  };
  game.events = [...game.events, event].slice(-retainedEvents);
  game.event = event;
}

function beginTurn(record, slot, context) {
  const game = record.public;
  const index = game.turnOrder.indexOf(slot);
  const nextSlot = index + 1 < game.turnOrder.length ? game.turnOrder[index + 1] :
    game.round < game.max_rounds ? game.turnOrder[0] : '';
  const duration = game.settings.timerSeconds * 1000;
  const deadlineAt = duration ? context.now + duration : 0;
  game.turn = {
    id: game.round + ':' + slot, slot, nextSlot, rolls: 0, dice: [], held: [false, false, false, false, false],
    startedAt: context.now, deadlineAt, settlesAt: 0, timedOut: false, yahtzee: false
  };
  record.nextDeadlineAt = deadlineAt;
  mark(game, context, 'turn-started', { slot, nextSlot, deadlineAt });
}

function confirm(record, option, context, timedOut) {
  const game = record.public;
  const { slot, id } = game.turn;
  const player = game.players[Number(slot)];
  const previousUpperBonus = scoreTotals(player.scores).upperBonus;
  const score = { round: game.round, ...option };
  player.scores.push(score);
  mark(game, context, 'score-confirmed', { slot, score, timedOut });
  const upperBonus = scoreTotals(player.scores).upperBonus - previousUpperBonus;
  if (upperBonus) mark(game, context, 'bonus-awarded', { slot, round: score.round, bonus: upperBonus, bonusType: 'upper' });
  if (score.extra) mark(game, context, 'bonus-awarded', { slot, round: score.round, bonus: 100, bonusType: 'yahtzee' });
  mark(game, context, 'turn-completed', { slot, round: score.round });
  if (game.turn.nextSlot && game.turnOrder.at(-1) !== slot) {
    beginTurn(record, game.turn.nextSlot, context);
    return;
  }
  mark(game, context, 'round-completed', { round: game.round });
  if (game.round < game.max_rounds) {
    game.round++;
    beginTurn(record, game.turnOrder[0], context);
    return;
  }
  game.status = 'finished';
  record.nextDeadlineAt = 0;
  delete game.turn;
  const ranked = game.players.map(player => ({ id: player.id, total: scoreTotals(player.scores).grand }));
  const best = Math.max(...ranked.map(player => player.total));
  game.winners = ranked.filter(player => player.total === best).map(player => player.id);
  mark(game, context, 'game-completed', { winners: game.winners }, id);
}

function recordRoll(game, context) {
  const turn = game.turn;
  const previousDice = turn.dice;
  turn.dice = context.dice.map((face, index) => turn.held[index] ? previousDice[index] : face);
  turn.rolls++;
  turn.yahtzee = turn.dice.every(face => face === turn.dice[0]);
  turn.settlesAt = context.now + (context.animationMs ?? 900);
  delete turn.selection;
  mark(game, context, 'roll', {
    slot: turn.slot, dice: turn.dice, held: turn.held, previousDice, rolls: turn.rolls,
    yahtzee: turn.yahtzee, settlesAt: turn.settlesAt
  });
}

function eligible(game) {
  return scoreOptions(game.turn.dice, game.players[Number(game.turn.slot)].scores);
}

function timeoutScore(record, context) {
  const game = record.public;
  if (!game.turn.rolls) recordRoll(game, { ...context, animationMs: 0 });
  const { scores } = game.players[Number(game.turn.slot)];
  const [best] = eligible(game).map(option => ({ option, total: scoreTotals([...scores, option]).grand }))
    .sort((a, b) => b.total - a.total || a.option.category - b.option.category);
  const { option } = best;
  confirm(record, option, context, true);
}

function updateVersion(game, now) {
  game.version++;
  game.updatedAt = now;
}

function normalizedRecord(record) {
  const next = structuredClone(record);
  next.public = publicView(next.public);
  return next;
}

export function elapse(record, context) {
  if (!record?.nextDeadlineAt || record.nextDeadlineAt > context.now || record.public.status !== 'playing') {
    return record;
  }
  const next = normalizedRecord(record);
  const game = next.public;
  const { turn } = game;
  if (game.settings.timeoutPolicy === 'auto' && turn.settlesAt > context.now) {
    next.nextDeadlineAt = turn.settlesAt;
    return next;
  }
  next.nextDeadlineAt = 0;
  turn.timedOut = true;
  updateVersion(game, context.now);
  mark(game, context, 'timer-expired', { policy: game.settings.timeoutPolicy });
  if (game.settings.timeoutPolicy === 'auto') timeoutScore(next, context);
  return next;
}

function bindSlot(record, slot, playerUid) {
  requireThat(typeof playerUid === 'string' && uidPattern.test(playerUid) && playerUid !== record.hostUid,
    400, 'Invalid player identity.');
  record.issued ??= {};
  const key = 'u_' + playerUid;
  requireThat(!Object.hasOwn(record.issued, key), 409, 'Issue a new player link before retrying.');
  record.issued[key] = true;
  record.owners ??= {};
  record.owners[slot] = playerUid;
}

function applyAdmin(record, request, context) {
  const game = record.public;
  const { turn, players } = game;
  switch (request.action) {
    case 'add': {
      requireSetup(game);
      requireThat(players.length < maxPlayers, 409, 'This game already has 20 players.');
      const slot = String(players.length);
      const name = readName(request.name, true);
      bindSlot(record, slot, request.playerUid);
      players.push({ id: slot, name, scores: [] });
      game.turnOrder.push(slot);
      mark(game, context, 'player-added', { slot });
      return slot;
    }
    case 'rotate': {
      const { slot } = request;
      requireThat(typeof slot === 'string' && players.some(player => player.id === slot), 404, 'Player not found.');
      bindSlot(record, slot, request.playerUid);
      mark(game, context, 'link-rotated', { slot });
      return slot;
    }
    case 'order': {
      requireSetup(game);
      const { slots } = request;
      requireThat(Array.isArray(slots) && slots.length === players.length &&
        players.every(player => slots.includes(player.id)), 400, 'Include each player once in the turn order.');
      game.turnOrder = slots.slice();
      mark(game, context, 'order-changed');
      break;
    }
    case 'settings':
      requireSetup(game);
      game.settings = readSettings(request, game.settings);
      mark(game, context, 'settings-changed');
      break;
    case 'start':
      requireSetup(game);
      requireThat(players.length >= 2 && players.every(player => player.name), 409, 'Start requires at least two named players.');
      game.status = 'playing';
      mark(game, context, 'game-started');
      beginTurn(record, game.turnOrder[0], context);
      break;
    case 'extend': {
      requirePlaying(game);
      const { seconds } = request;
      requireThat(Number.isInteger(seconds) && seconds >= 1 && seconds <= 300, 400, 'Choose an extension of 1–300 seconds.');
      requireThat(turn.deadlineAt > 0, 409, 'This turn has no timer.');
      requireThat(game.settings.timeoutPolicy !== 'auto' || context.now < turn.deadlineAt,
        409, 'Automatic timeout is already processing this turn.');
      turn.deadlineAt = Math.max(context.now, turn.deadlineAt) + seconds * 1000;
      turn.timedOut = false;
      record.nextDeadlineAt = turn.deadlineAt;
      mark(game, context, 'timer-extended', { deadlineAt: turn.deadlineAt });
      break;
    }
    case 'resolve-timeout':
      requirePlaying(game);
      requireThat(game.settings.timeoutPolicy === 'admin' && turn.deadlineAt > 0 &&
        context.now >= Math.max(turn.deadlineAt, turn.settlesAt), 409, 'This turn is not waiting for admin resolution.');
      if (!turn.timedOut) mark(game, context, 'timer-expired', { policy: 'admin' });
      timeoutScore(record, context);
      break;
    default:
      throw new GameError(403, 'Only the active player can use this control.');
  }
}

function applyPlayer(record, slot, request, context) {
  const game = record.public;
  if (request.action === 'name') {
    requireSetup(game);
    game.players[Number(slot)].name = readName(request.name);
    mark(game, context, 'name-changed', { slot });
    return;
  }
  requireThat(['roll', 'hold', 'select', 'confirm'].includes(request.action), 403, 'Only the host can use this control.');
  requirePlaying(game);
  const { turn } = game;
  requireThat(turn.slot === slot, 403, 'Only the active player can use this control.');
  requireThat(turn.id === request.turnId, 409, 'This turn already changed.');
  requireThat(game.settings.timeoutPolicy === 'warning' || turn.deadlineAt === 0 || context.now < turn.deadlineAt,
    409, 'The turn timer has expired.');
  requireThat(context.now >= turn.settlesAt, 409, 'Wait for the dice to settle.');
  if (request.action === 'roll') {
    requireThat(turn.rolls < 3 && turn.held.some(held => !held), 409, 'No dice can be rolled.');
    recordRoll(game, context);
    return;
  }
  requireThat(turn.rolls > 0, 409, 'Roll the dice before using this control.');
  if (request.action === 'hold') {
    const { index, held } = request;
    requireThat(Number.isInteger(index) && index >= 0 && index < 5 && typeof held === 'boolean',
      400, 'Choose a die to hold or release.');
    turn.held = turn.held.map((value, current) => current === index ? held : value);
    mark(game, context, 'hold', { slot, index, held: turn.held, dice: turn.dice });
    return;
  }
  if (request.action === 'select') {
    requireThat(Number.isInteger(request.category) && request.category >= 0 && request.category <= 12,
      400, 'Choose a scoring category.');
    const selection = eligible(game).find(option => option.category === request.category);
    requireThat(selection, 409, 'This category is unavailable.');
    turn.selection = selection;
    mark(game, context, 'score-selected', { slot, selection });
    return;
  }
  const selection = eligible(game).find(option => option.category === turn.selection?.category);
  requireThat(selection, 409, 'Choose an available category before confirming.');
  confirm(record, selection, context, false);
}

function createGame(uid, request, context) {
  requireThat(request.action === 'create', 404, 'Game not found.');
  requireThat([6, 10, 13].includes(request.rounds), 400, 'Choose 6, 10 or 13 rounds.');
  const game = {
    id: request.gameId, mode: 'online', name: readName(request.name), max_rounds: request.rounds, round: 1,
    status: 'setup', version: 1, updatedAt: context.now,
    settings: readSettings(request, { timerSeconds: 60, timeoutPolicy: 'warning' }),
    players: [], turnOrder: [], events: []
  };
  mark(game, context, 'game-created');
  return { hostUid: uid, nextDeadlineAt: 0, public: game };
}

export function transition(record, uid, request, context) {
  requireThat(validGameId(request.gameId) && validGameId(request.requestId) && typeof request.action === 'string',
    400, 'Invalid game request.');
  const key = 'u_' + uid + '_' + request.requestId;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(Object.fromEntries(Object.entries(request).sort(([a], [b]) => a.localeCompare(b)))))
    .digest('hex');
  let next, slot;
  if (!record) {
    next = createGame(uid, request, context);
  } else {
    const access = session(record, uid);
    const receipt = record.receipts?.[key];
    if (receipt) {
      requireThat(receipt.fingerprint === fingerprint, 409, 'This request ID was already used.');
      return { record, response: { ...access, ...(receipt.slot === undefined ? {} : { slot: receipt.slot }) }, replayed: true };
    }
    requireThat(record.public.version === request.version, 409, 'The game changed. Review its latest state before trying again.');
    next = normalizedRecord(record);
    updateVersion(next.public, context.now);
    if (access.role === 'admin') slot = applyAdmin(next, request, context);
    else applyPlayer(next, access.slot, request, context);
  }
  next.receipts ??= {};
  next.receipts[key] = { fingerprint, version: next.public.version };
  if (slot !== undefined) next.receipts[key].slot = slot;
  const keys = Object.keys(next.receipts);
  if (keys.length > retainedReceipts) {
    keys.sort((a, b) => next.receipts[a].version - next.receipts[b].version)
      .slice(0, keys.length - retainedReceipts).forEach(keyToRemove => delete next.receipts[keyToRemove]);
  }
  const response = session(next, uid);
  if (slot !== undefined) response.slot = slot;
  return { record: next, response, replayed: false };
}
