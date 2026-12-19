import {chooseMove, strategies as styles} from './js/robot-strategy.mjs';
import { dotStyles, validLight, offlineFinish, isDiceSet, makeOfflineDiceSet } from './js/dice-sets.mjs';
import { scoreOptions, scoresForRound, scoreTotals } from './js/dice-scoring.mjs';

export const robots = ['Pip', 'Dot', 'Ace', 'Clover', 'Lucky'];
const check = (condition, message) => { if (!condition) throw new Error(message); };
const validRounds = (count, maximum) => Number.isInteger(count) && count >= 1 && count <= maximum;

function beginTurn(game, slot) {
  game.turn = {slot: String(slot), rolls: 0, dice: [], held: Array(5).fill(false)};
}

function beginRound(game) {
  game.firstSlot = '0';
  if (game.openingRoll === false) return beginTurn(game,0);
  game.status = 'opening';
  game.turn = null;
  game.opening = {attempt:1,eligible:game.players.map(p=>p.id),rolls:[]};
}

function openingAction(game,action,face) {
  const draw = game.opening;
  const next = draw.eligible[draw.rolls.length];
  if (next !== undefined) {
    check(action.type==='opening-roll' && action.slot===next,'Wait for the next eligible player.');
    draw.rolls.push({slot:next,face:face()});
    return;
  }
  const high = Math.max(...draw.rolls.map(r=>r.face));
  const leaders = draw.rolls.filter(r=>r.face===high).map(r=>r.slot);
  if (leaders.length>1) {
    check(action.type==='redraw','Only tied leaders roll again.');
    game.opening = {attempt:draw.attempt+1,eligible:leaders,rolls:[]};
    return;
  }
  check(action.type==='start-round','Start this round first.');
  game.firstSlot = leaders[0];
  game.status = 'playing';
  delete game.opening;
  beginTurn(game,Number(game.firstSlot));
}

function cleanName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  check(name.length >= 1 && name.length <= 60, 'Enter a name of 1–60 characters.');
  return name;
}

export function newOfflineGame({playerName, robotCount, rounds = 100, strategies, openingRoll = true, defaultName = false}) {
  const name = cleanName(playerName);
  check(validRounds(rounds, 100), 'Choose 1–100 whole rounds.');
  check(Number.isInteger(robotCount) && robotCount >= 1 && robotCount <= robots.length,
    'Choose one to five robots.');
  if (strategies === undefined) strategies = Array(robotCount).fill('balanced');
  check(Array.isArray(strategies) && strategies.length===robotCount && Array.from(strategies).every(id=>styles.includes(id)),
    'Choose a strategy for each robot.');
  const roster = [name, ...robots.slice(0, robotCount)];
  const game = {
    id: crypto.randomUUID(), version: 1, ruleset: 'column13', status: 'playing',
    round: 1, rounds, openingRoll, ordinal: 1, history: [],
    players: roster.map((name, index) => ({id: String(index), name, robot: index > 0, ...(index ? {strategy:strategies[index-1]} : {}), diceSet: 'offline:white:none', dotStyle:'raised', light:-7, scores: []}))
  };
  if(defaultName && name==='You')game.players[0].defaultName=true;
  beginRound(game);
  return game;
}

function markCustomName(player,name){
  // Only a custom name identical to this slot's generated name needs disambiguation.
  if(player.robot && name===robots[Number(player.id)-1])player.defaultName=false;
  else delete player.defaultName;
}

export function offlineScoreOptions(game) {
  if (!game.turn?.rolls) return [];
  const player = game.players[Number(game.turn.slot)];
  return scoreOptions(game.turn.dice, scoresForRound(game, player.scores));
}

function randomFace() {
  const sample = new Uint8Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0] >= 252);
  return 1 + sample[0] % 6;
}

function robotAction(game) {
  const {turn} = game;
  if (!turn.rolls) return {type: 'roll'};
  const robot = game.players[Number(turn.slot)];
  const style = robot.turnStrategy ?? robot.strategy;
  if (styles.includes(style)) return chooseMove(game,style);
  // Legacy saves only. Match hosted Solo's immediate gain, category tie-break and matching-face holds.
  const scores = scoresForRound(game, game.players[Number(turn.slot)].scores);
  const [best] = offlineScoreOptions(game).map(option => ({option, total: scoreTotals([...scores, option]).grand}))
    .sort((a, b) => b.total - a.total || a.option.category - b.option.category);
  if (turn.rolls === 3 || best.option.value >= 25 || turn.dice.every(face => face === turn.dice[0])) {
    return {type: 'score', category: best.option.category};
  }
  const counts = Array(7).fill(0);
  for (const face of turn.dice) counts[face]++;
  const target = counts.lastIndexOf(Math.max(...counts));
  const index = turn.dice.findIndex((face, i) => turn.held[i] !== (face === target));
  return index < 0 ? {type: 'roll'} : {type: 'hold', index};
}

function lockScore(game, category) {
  const option = offlineScoreOptions(game).find(entry => entry.category === category);
  check(option, 'Choose an available category after rolling.');
  const slot = Number(game.turn.slot);
  delete game.players[slot].turnStrategy;
  game.players[slot].scores.push({round: game.round, ordinal: game.ordinal, ...option,
    ...(option.value === 0 ? {crossed: true} : {})});
  const next = (slot+1)%game.players.length;
  if (next !== Number(game.firstSlot ?? 0)) return beginTurn(game,next);
  if (game.ordinal < 13) {
    game.ordinal++;
    return beginTurn(game,next);
  }
  const prior = game.history.at(-1);
  const standings = game.players.map(({id, scores}, i) => {
    const total = scoreTotals(scoresForRound(game, scores)).grand;
    return {id, total, runningTotal: (prior?.standings[i].runningTotal ?? 0) + total};
  });
  game.history.push({round: game.round, standings});
  game.turn = null;
  game.status = 'round-complete';
}

function betweenRounds(game, action) {
  check(game.status === 'round-complete', 'Complete the current round first.');
  if (action.type === 'finish') {
    const {standings} = game.history.at(-1);
    const best = Math.max(...standings.map(entry => entry.runningTotal));
    game.winners = standings.filter(entry => entry.runningTotal === best).map(entry => entry.id);
    game.status = 'finished';
    return;
  }
  if (action.type === 'extend') {
    check(game.round === game.rounds && validRounds(action.rounds, 50), 'At the planned endpoint add 1–50 whole rounds.');
    game.rounds += action.rounds;
  } else {
    check(game.round < game.rounds, 'Choose how many rounds to add or finish the match.');
  }
  game.round++;
  game.ordinal = 1;
  game.status = 'playing';
  beginRound(game);
}

// Mutates the private working copy retrieved inside an IndexedDB transaction.
export function advanceOfflineGame(game, action, face = randomFace) {
  if (game.status==='opening' && action.type!=='player-profile' && action.type!=='robot-profile') {
    openingAction(game,action,face);
  } else if (action.type === 'player-profile') {
    const player = game.players.find(entry => entry.id === action.id);
    check(player, 'Choose a player in this match.');
    const name = cleanName(action.name);
    const diceSet = makeOfflineDiceSet(action.color, action.print);
    const previous = offlineFinish(player);
    const {dotStyle = previous.dotStyle, light = previous.light} = action;
    check(dotStyles.includes(dotStyle) && validLight(light), 'Choose a dot style and light direction.');
    const style = action.robotStrategy;
    if (style !== undefined) {
      const original = !player.strategy || player.originalStrategyAvailable;
      check(player.robot && (styles.includes(style) || (original && style === 'original')), 'Choose an available robot strategy.');
      if (style !== (player.strategy ?? 'original')) {
        // Keep the current hand consistent, including repeated edits before it ends.
        if (game.turn?.slot === player.id) player.turnStrategy ??= player.strategy ?? 'original';
        if (original) player.originalStrategyAvailable = true;
        if (style === 'original') delete player.strategy;
        else player.strategy = style;
      }
    }
    if(name!==player.name)markCustomName(player,name);
    Object.assign(player,{name,diceSet,dotStyle,light});
  } else if (action.type === 'robot-profile') {
    const robot = game.players.find(player => player.id === action.id && player.robot);
    check(robot, 'Choose a robot in this match.');
    const name = cleanName(action.name);
    check(isDiceSet(action.diceSet), 'Choose an available dice set.');
    if(name!==robot.name)markCustomName(robot,name);
    robot.name = name;
    robot.diceSet = action.diceSet;
  } else if (['extend', 'next', 'finish'].includes(action.type)) {
    betweenRounds(game, action);
  } else {
    check(game.status === 'playing', 'There is no active turn.');
    const {turn} = game;
    const isRobot = game.players[Number(turn.slot)].robot;
    check(isRobot === (action.type === 'robot'), 'This action belongs to another player.');
    const move = isRobot ? robotAction(game) : action;
    if (move.type === 'roll') {
      check(turn.rolls < 3, 'All three rolls have been used.');
      check(turn.held.some(held => !held), 'Release a die before rolling again.');
      turn.dice = turn.held.map((held, i) => held ? turn.dice[i] : face());
      turn.rolls++;
    } else if (move.type === 'hold') {
      check(turn.rolls > 0 && turn.rolls < 3 && Number.isInteger(move.index) && move.index >= 0 && move.index < 5,
        'Choose a die between rolls.');
      turn.held[move.index] = !turn.held[move.index];
    } else if (move.type === 'score') {
      lockScore(game, move.category);
    } else throw new Error('Unknown offline action.');
  }
  game.version++;
  return game;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('yahtzee-offline-solo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('games');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(update) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('games', update ? 'readwrite' : 'readonly');
      const store = tx.objectStore('games');
      const request = store.get('current');
      let game, failure;
      tx.oncomplete = () => resolve(game);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Could not save the offline match.'));
      request.onsuccess = () => {
        game = request.result ?? null;
        if (!update) return;
        try {
          game = update(game);
          store.put(game, 'current');
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  } finally { db.close(); }
}

function checkVersion(saved, expected) {
  check(saved?.id === expected?.id && saved?.version === expected?.version,
    'The saved match changed in another tab. Reload the latest turn.');
}

export function loadOfflineGame() { return transact(); }

export function createOfflineGame(options, expected = null, {replaceCurrent = false} = {}) {
  return transact(saved => {
    checkVersion(saved, expected);
    check(!saved || saved.status === 'finished' || (replaceCurrent && expected?.id === saved.id), 'Finish the saved match before starting another.');
    return newOfflineGame(options);
  });
}

export function applyOfflineAction(expected, action) {
  return transact(saved => {
    check(saved, 'There is no saved offline match.');
    checkVersion(saved, expected);
    return advanceOfflineGame(saved, action);
  });
}
