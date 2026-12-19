import { createHash } from 'node:crypto';
import jpeg from 'jpeg-js';
import { isDiceSet } from '../js/dice-sets.mjs';
import { gameTotals, scoreOptions, scoresForRound, scoreTotals } from '../js/dice-scoring.mjs';

const idPattern = /^[0-9a-f]{32}$/;
const uidPattern = /^[A-Za-z0-9_-]{1,128}$/;
const timerOptions = [0, 30, 60, 90, 120];
const timeoutPolicies = ['warning', 'admin', 'extend-only', 'auto'];
const rollDurationMs = 900;
const openingResultMs = 1800;
const columnRuleset = 'column13';
const turnsPerColumn = 13;
const maxPlayers = 20;
const retainedEvents = 48;
const retainedReceipts = 256;
const robotNames = ['Pip', 'Dot', 'Ace'];
const robotPauseMs = 650;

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

const avatarPrefix = 'data:image/jpeg;base64,';
const avatarLimit = 16 * 1024;

function readAvatar(value) {
  const invalid = () => new GameError(400, 'Choose a JPEG up to 96 by 96 pixels and 16 KiB.');
  if (typeof value !== 'string' || value.length > avatarLimit || !value.startsWith(avatarPrefix)) throw invalid();
  const encoded = value.slice(avatarPrefix.length);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded || bytes.length < 4 ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) throw invalid();
  try {
    const pixels = jpeg.decode(bytes, {tolerantDecoding:false, maxResolutionInMP:96 * 96 / 1e6, maxMemoryUsageInMB:4});
    if (pixels.width < 1 || pixels.height < 1 || pixels.width > 96 || pixels.height > 96) throw invalid();
    // Encode only the decoded pixels. Uploaded comments and camera metadata stay out of room snapshots.
    const image = {width:pixels.width, height:pixels.height, data:pixels.data};
    for (const quality of [75, 50]) {
      const avatar = avatarPrefix + jpeg.encode(image, quality).data.toString('base64');
      if (avatar.length <= avatarLimit) return avatar;
    }
  } catch { /* All decode errors use the same public validation message. */ }
  throw invalid();
}

function readSettings({ timerSeconds, timeoutPolicy }, defaults) {
  const time = timerSeconds === undefined ? defaults.timerSeconds : timerSeconds;
  const policy = timeoutPolicy === undefined ? defaults.timeoutPolicy : timeoutPolicy;
  requireThat(timerOptions.includes(time) && timeoutPolicies.includes(policy), 400, 'Invalid timer settings.');
  return { timerSeconds: time, timeoutPolicy: policy, rollDurationMs: defaults.rollDurationMs ?? rollDurationMs };
}

function array(value) {
  return Object.values(value ?? {}).filter(item => item !== null);
}

function publicView(raw) {
  const game = { ...raw, players: array(raw.players).map(player => ({ ...player, scores: array(player.scores) })),
    turnOrder: array(raw.turnOrder), events: array(raw.events) };
  game.settings = { ...raw.settings, rollDurationMs: raw.openingRoll ? raw.settings.rollDurationMs : rollDurationMs };
  if (raw.opening) game.opening = { ...raw.opening, eligible: array(raw.opening.eligible), rolls: array(raw.opening.rolls) };
  if (raw.turn) game.turn = { ...raw.turn, dice: array(raw.turn.dice), held: array(raw.turn.held) };
  if (raw.winners) game.winners = array(raw.winners);
  return game;
}

export function session(record, uid, isAdmin = false, isSoloApproved = false, accessScope) {
  requireThat(record?.public, 404, 'Game not found.');
  const features = {profiles:true, readySupported:true, autoReadySupported:true, diceSetsSupported:true, openingRollSupported:true};
  if (accessScope === 'admin') {
    requireThat(isAdmin, 403, 'Administrator access is required.');
    return { ...features, role: 'admin', public: publicView(record.public) };
  }
  if (record.soloOwnerUid === uid) {
    requireThat(isAdmin || isSoloApproved, 403, 'Solo player approval is required.');
    return { ...features, role: 'player', slot: '0', public: publicView(record.public) };
  }
  if (isAdmin) return { ...features, role: 'admin', public: publicView(record.public) };
  const slot = Object.keys(record.owners ?? {}).find(key => record.owners[key] === uid);
  requireThat(slot !== undefined, 403, 'This private game link is unavailable.');
  return { ...features, role: 'player', slot, public: publicView(record.public) };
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

function beginRound(record, context) {
  const game = record.public;
  if (!game.openingRoll) {
    game.status = 'playing';
    beginTurn(record, game.turnOrder[0], context);
    return;
  }
  delete game.turn;
  delete game.firstSlot;
  game.status = 'opening';
  beginDraw(record, context, game.turnOrder, 1);
}

function beginDraw(record, context, eligible, attempt) {
  const game = record.public;
  record.nextDeadlineAt = 0;
  game.opening = { attempt, eligible: [...eligible], rolls: [], settlesAt: 0 };
  mark(game, context, 'opening-started', { round: game.round, attempt, eligible });
}

function openingRoll(record, slot, context) {
  const game = record.public;
  const draw = game.opening;
  requireThat(game.status === 'opening', 409, 'This round has no opening roll.');
  requireThat(draw.eligible.includes(slot), 403, 'Only tied players can roll again.');
  requireThat(!draw.rolls.some(roll => roll.slot === slot), 409, 'You already rolled.');
  requireThat(context.now >= draw.settlesAt, 409, 'Wait for the die to settle.');
  const face = context.dice[0];
  const durationMs = game.settings.rollDurationMs;
  draw.rolls.push({ slot, face });
  draw.settlesAt = context.now + durationMs;
  if (draw.rolls.length === draw.eligible.length) {
    draw.resolvesAt = draw.settlesAt + openingResultMs;
    record.nextDeadlineAt = draw.resolvesAt;
  }
  mark(game, context, 'opening-roll', {
    round: game.round, attempt: draw.attempt, slot, face, durationMs, settlesAt: draw.settlesAt
  });
}

function resolveDraw(record, context) {
  const game = record.public;
  const { attempt, eligible, rolls } = game.opening;
  const high = Math.max(...rolls.map(roll => roll.face));
  const leaders = eligible.filter(slot => rolls.some(roll => roll.slot === slot && roll.face === high));
  if (leaders.length > 1) {
    beginDraw(record, context, leaders, attempt + 1);
    return;
  }
  delete game.opening;
  game.status = 'playing';
  game.firstSlot = leaders[0];
  mark(game, context, 'opening-won', { slot: game.firstSlot, round: game.round });
  beginTurn(record, game.firstSlot, context);
}

function roundOrder(game) {
  const order = game.turnOrder;
  const start = order.indexOf(game.firstSlot);
  return start > 0 ? [...order.slice(start), ...order.slice(0, start)] : order;
}

function beginTurn(record, slot, context, ordinal = 1) {
  const game = record.public;
  const order = roundOrder(game);
  const index = order.indexOf(slot);
  const column = game.ruleset === columnRuleset;
  const hasNext = game.round < game.max_rounds || (column && ordinal < turnsPerColumn);
  const nextSlot = order[index + 1] ?? (hasNext && !(game.openingRoll && ordinal === turnsPerColumn) ? order[0] : '');
  const duration = game.settings.timerSeconds * 1000;
  const deadlineAt = duration ? context.now + duration : 0;
  game.turn = {
    id: column ? game.round + ':' + ordinal + ':' + slot : game.round + ':' + slot,
    ...(column ? { ordinal } : {}), slot, nextSlot, rolls: 0, dice: [], held: [false, false, false, false, false],
    startedAt: context.now, deadlineAt, settlesAt: 0, timedOut: false, yahtzee: false
  };
  record.nextDeadlineAt = game.players[Number(slot)].robot ? context.now + robotPauseMs : deadlineAt;
  mark(game, context, 'turn-started', { slot, nextSlot, deadlineAt, ...(column ? { round: game.round, ordinal } : {}) });
}

function confirm(record, option, context, timedOut) {
  const game = record.public;
  const { slot, id, nextSlot, ordinal } = game.turn;
  const player = game.players[Number(slot)];
  const column = game.ruleset === columnRuleset;
  const previousUpperBonus = scoreTotals(scoresForRound(game, player.scores)).upperBonus;
  const score = { round: game.round, ...option };
  if (column) {
    score.ordinal = ordinal;
    if (score.value === 0) score.crossed = true;
  }
  player.scores.push(score);
  mark(game, context, 'score-confirmed', { slot, score, timedOut, dice: [...game.turn.dice] });
  const upperBonus = scoreTotals(scoresForRound(game, player.scores)).upperBonus - previousUpperBonus;
  if (upperBonus) mark(game, context, 'bonus-awarded', { slot, round: score.round, bonus: upperBonus, bonusType: 'upper' });
  if (score.extra) mark(game, context, 'bonus-awarded', { slot, round: score.round, bonus: 100, bonusType: 'yahtzee' });
  mark(game, context, 'turn-completed', { slot, round: score.round, ...(column ? { ordinal } : {}) });
  if (roundOrder(game).at(-1) !== slot) {
    beginTurn(record, nextSlot, context, ordinal);
    return;
  }
  if (column && ordinal < turnsPerColumn) {
    beginTurn(record, nextSlot, context, ordinal + 1);
    return;
  }
  mark(game, context, 'round-completed', { round: game.round });
  if (game.round < game.max_rounds) {
    if (game.roundPodium === true) {
      game.status = 'intermission';
      record.nextDeadlineAt = 0;
      delete game.turn;
      return;
    }
    beginNextRound(record, context);
    return;
  }
  game.status = 'finished';
  record.nextDeadlineAt = 0;
  delete game.turn;
  const ranked = game.players.map(player => ({ id: player.id, total: gameTotals(game, player.scores).grand }));
  const best = Math.max(...ranked.map(player => player.total));
  game.winners = ranked.filter(player => player.total === best).map(player => player.id);
  mark(game, context, 'game-completed', { winners: game.winners }, id);
}

function recordRoll(game, context) {
  const turn = game.turn;
  const previousDice = turn.dice;
  const durationMs = context.animationMs ?? game.settings.rollDurationMs;
  turn.dice = context.dice.map((face, index) => turn.held[index] ? previousDice[index] : face);
  turn.rolls++;
  turn.yahtzee = turn.dice.every(face => face === turn.dice[0]);
  turn.settlesAt = context.now + durationMs;
  delete turn.selection;
  mark(game, context, 'roll', {
    slot: turn.slot, dice: turn.dice, held: turn.held, previousDice, rolls: turn.rolls,
    yahtzee: turn.yahtzee, durationMs, settlesAt: turn.settlesAt
  });
}

function eligible(game) {
  return scoreOptions(game.turn.dice, scoresForRound(game, game.players[Number(game.turn.slot)].scores));
}

function bestOption(game) {
  const scores = scoresForRound(game, game.players[Number(game.turn.slot)].scores);
  const [best] = eligible(game).map(option => ({ option, total: scoreTotals([...scores, option]).grand }))
    .sort((a, b) => b.total - a.total || a.option.category - b.option.category);
  return best.option;
}

function timeoutScore(record, context) {
  const game = record.public;
  if (!game.turn.rolls) recordRoll(game, { ...context, animationMs: 0 });
  confirm(record, bestOption(game), context, true);
}

function robotAction(game) {
  const { turn } = game;
  if (turn.selection) return { action: 'confirm' };
  if (!turn.rolls) return { action: 'roll' };
  const best = bestOption(game);
  if (turn.rolls === 3 || best.value >= 25 || turn.yahtzee) return { action: 'select', category: best.category };
  // Build a set of matching dice, preferring higher faces on ties.
  const counts = Array(7).fill(0);
  for (const face of turn.dice) counts[face]++;
  const target = counts.lastIndexOf(Math.max(...counts));
  const index = turn.dice.findIndex((face, i) => turn.held[i] !== (face === target));
  return index === -1 ? { action: 'roll' } : { action: 'hold', index, held: turn.dice[index] === target };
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
  if (!record?.nextDeadlineAt || record.nextDeadlineAt > context.now || !['opening','playing'].includes(record.public.status)) {
    return record;
  }
  const next = normalizedRecord(record);
  const game = next.public;
  if (game.status === 'opening') {
    updateVersion(game, context.now);
    resolveDraw(next, context);
    return next;
  }
  const { turn } = game;
  if (game.players[Number(turn.slot)].robot) {
    updateVersion(game, context.now);
    applyPlayer(next, turn.slot, { ...robotAction(game), turnId: turn.id }, context);
    if (game.turn === turn) next.nextDeadlineAt = Math.max(context.now, turn.settlesAt) + robotPauseMs;
    return next;
  }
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

function bindSlot(record, slot, {playerUid, inviteSeed}) {
  requireThat(typeof playerUid === 'string' && uidPattern.test(playerUid) && playerUid !== record.hostUid,
    400, 'Invalid player identity.');
  record.issued ??= {};
  const key = 'u_' + playerUid;
  requireThat(!Object.hasOwn(record.issued, key), 409, 'Issue a new player link before retrying.');
  record.issued[key] = true;
  record.owners ??= {};
  record.owners[slot] = playerUid;
  delete record.public.readySeats?.[slot];
  const player = record.public.players[Number(slot)];
  if (inviteSeed !== undefined) {
    requireThat(validGameId(inviteSeed), 400, 'Invalid invitation.');
    record.invites ??= {};
    record.invites[slot] = {seed:inviteSeed, uid:playerUid};
    player.inviteSaved = true;
  } else {
    if (record.invites) delete record.invites[slot];
    delete player.inviteSaved;
  }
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
      players.push({ id: slot, name, scores: [] });
      bindSlot(record, slot, request);
      game.turnOrder.push(slot);
      mark(game, context, 'player-added', { slot });
      return slot;
    }
    case 'rotate': {
      const { slot } = request;
      requireThat(typeof slot === 'string' && players.some(player => player.id === slot), 404, 'Player not found.');
      requireThat(!players[Number(slot)].robot && !record.soloOwnerUid, 403, 'This seat has no invitation.');
      bindSlot(record, slot, request);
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
      delete game.readySeats;
      mark(game, context, 'game-started');
      beginRound(record, context);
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

function readyForRound(record, access, request, context) {
  const game = record.public;
  requireThat(access.role === 'player' && game.players[Number(access.slot)]?.robot !== true,
    403, 'Only a human player can mark their seat ready.');
  const setup = game.status === 'setup' && !game.solo && request.round === 0;
  requireThat(setup || (game.status === 'intermission' && game.round === request.round &&
    game.round < game.max_rounds), 409, 'This round is no longer waiting for players.');
  if (game.readySeats?.[access.slot]) return false;
  game.readySeats ??= {};
  game.readySeats[access.slot] = true;
  if (setup) {
    // Only readiness changed since this version. A simultaneous setup edit is still valid.
    record.arrivalsSince ??= game.version - 1;
    return true;
  }
  game.readyRounds = true;
  if (game.players.every(player => player.robot || game.readySeats[player.id])) {
    beginNextRound(record, context);
  }
  return true;
}

function startNextRound(record, access, context) {
  const game = record.public;
  requireThat(access.role === 'admin' || (game.solo === true && access.slot === '0'),
    403, 'Only an administrator or the solo player can start the next round.');
  requireThat(game.status === 'intermission' && game.round < game.max_rounds,
    409, 'This game is not waiting for the next round.');
  requireThat(!game.readyRounds,409,'Each player must mark their own seat ready.');
  beginNextRound(record, context);
}

function beginNextRound(record, context) {
  const game = record.public;
  delete game.readySeats;
  game.round++;
  beginRound(record, context);
}

function applyProfile(game, access, request) {
  const player = game.players.find(candidate => candidate.id === request.slot);
  requireThat(player, 404, 'Player not found.');
  requireThat(access.role === 'admin' || access.slot === player.id ||
    (game.solo === true && access.slot === '0' && player.robot === true), 403, 'This profile belongs to another player.');
  requireThat(request.name !== undefined || request.avatar !== undefined || request.diceSet !== undefined, 400, 'Choose a profile change.');
  if (request.diceSet !== undefined) {
    requireThat(isDiceSet(request.diceSet),400,'Choose a dice set.');
    player.diceSet = request.diceSet;
  }
  if (request.name !== undefined) player.name = readName(request.name);
  if (request.avatar === null) delete player.avatar;
  else if (request.avatar !== undefined) player.avatar = readAvatar(request.avatar);
}

function applyPlayer(record, slot, request, context) {
  const game = record.public;
  if (request.action === 'opening-roll') return openingRoll(record, slot, context);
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
  const solo = request.action === 'create-solo';
  requireThat(request.action === 'create' || solo, 404, 'Game not found.');
  requireThat(Number.isInteger(request.rounds) && request.rounds >= 1 && request.rounds <= 50,
    400, 'Choose a whole number of rounds from 1 to 50.');
  const game = {
    id: request.gameId, mode: 'online', ruleset: columnRuleset, name: readName(request.name), max_rounds: request.rounds, round: 1,
    status: 'setup', version: 1, createdAt: context.now, updatedAt: context.now,
    ...(request.roundPodium === true || request.readyRounds === true ? { roundPodium: true } : {}),
    ...(request.readyRounds === true ? { readyRounds: true } : {}),
    settings: readSettings(solo ? {} : request,
      { timerSeconds: solo ? 0 : 60, timeoutPolicy: 'warning' }),
    players: [], turnOrder: [], events: []
  };
  if (!solo && request.openingRoll === true) {
    game.openingRoll = true;
    game.settings.rollDurationMs = [1000, 2000, 3000].includes(request.rollDurationMs) ? request.rollDurationMs : 1000;
  }
  mark(game, context, 'game-created');
  const record = { hostUid: uid, nextDeadlineAt: 0, public: game };
  if (solo) {
    requireThat(Number.isInteger(request.robotCount) && request.robotCount >= 1 && request.robotCount <= robotNames.length,
      400, 'Choose one, two or three robots.');
    game.solo = true;
    game.players.push({ id: '0', name: readName(request.playerName), scores: [] });
    if (request.playerUid !== undefined) {
      bindSlot(record, '0', request);
      game.soloInvitation = true;
    } else {
      record.soloOwnerUid = uid;
      record.owners = { '0': uid };
    }
    robotNames.slice(0, request.robotCount).forEach((name, i) =>
      game.players.push({ id: String(i + 1), name, scores: [], robot: true }));
    game.turnOrder = game.players.map(player => player.id);
    applyAdmin(record, { action: 'start' }, context);
  }
  return record;
}

export function transition(record, uid, request, context, isAdmin = false, isSoloApproved = false) {
  requireThat(validGameId(request.gameId) && validGameId(request.requestId) && typeof request.action === 'string',
    400, 'Invalid game request.');
  if (request.action === 'create') requireThat(isAdmin, 403, 'Administrator access is required.');
  if (request.action === 'create-solo') {
    requireThat(isAdmin || (request.playerUid === undefined && isSoloApproved), 403,
      request.playerUid !== undefined ? 'Administrator access is required.' : 'Solo player approval is required.');
  }
  const key = 'u_' + uid + '_' + request.requestId;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(Object.fromEntries(Object.entries(request).sort(([a], [b]) => a.localeCompare(b)))))
    .digest('hex');
  let next, slot;
  if (!record) {
    next = createGame(uid, request, context);
    if (request.action === 'create-solo' && request.playerUid !== undefined) slot = '0';
  } else {
    const access = session(record, uid, isAdmin, isSoloApproved, request.accessScope);
    const receipt = record.receipts?.[key];
    if (receipt) {
      requireThat(receipt.fingerprint === fingerprint, 409, 'This request ID was already used.');
      return { record, response: { ...access, ...(receipt.slot === undefined ? {} : { slot: receipt.slot }) }, replayed: true };
    }
    const onlyArrivals = record.public.status === 'setup' && Number.isInteger(record.arrivalsSince) &&
      Number.isInteger(request.version) && request.version >= record.arrivalsSince && request.version < record.public.version;
    requireThat(request.action === 'ready' || onlyArrivals || record.public.version === request.version, 409, 'The game changed. Review its latest state before trying again.');
    next = normalizedRecord(record);
    updateVersion(next.public, context.now);
    if (request.action !== 'ready') delete next.arrivalsSince;
    const setupArrival = request.action === 'ready' && request.round === 0;
    if (request.readyRounds === true && !setupArrival) {
      next.public.readyRounds = true;
      next.public.roundPodium = true;
    }
    if (request.action === 'ready') {
      if (!readyForRound(next, access, request, context)) return {record,response:access,replayed:true};
    }
    else if (request.action === 'profile') applyProfile(next.public, access, request);
    else if (request.action === 'profiles') {
      const entries=request.changes;
      requireThat(Array.isArray(entries) && entries.length > 0 && entries.length <= 20 &&
        entries.every(entry=>entry && typeof entry.slot === 'string') &&
        new Set(entries.map(entry=>entry.slot)).size === entries.length,400,'Invalid profile changes.');
      for (const entry of entries) applyProfile(next.public,access,entry);
    }
    else if (request.action === 'next-round') startNextRound(next, access, context);
    else if (access.role === 'admin') slot = applyAdmin(next, request, context);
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
  const response = session(next, uid, isAdmin, isSoloApproved, request.accessScope);
  if (slot !== undefined) response.slot = slot;
  return { record: next, response, replayed: false };
}
