import test from 'node:test';
import assert from 'node:assert/strict';
import * as finishes from '../js/dice-sets.mjs';
import * as model from '../offline-game.js';

const setup = { openingRoll:false, playerName: 'Sam', robotCount: 1, rounds: 50 };
const start = options => model.newOfflineGame({ ...setup, ...options });
test('offline finishes are per seat, validated and independent of the turn', () => {
  const game = start({robotCount:5});
  assert.ok(game.players.every(p=>p.dotStyle==='raised' && p.light===-7));
  act(game,'roll');
  act(game,'hold',{index:1});
  const turn=structuredClone(game.turn);
  const profile={id:'1',name:'Pip',color:'black',print:'panda'};
  act(game,'player-profile',{...profile,dotStyle:'recessed',light:12});
  act(game,'player-profile',profile);
  assert.deepEqual(game.turn,turn);
  assert.equal(game.players[1].light,12);
  assert.equal(game.players[1].dotStyle,'recessed');
  assert.equal(game.players[0].light,-7);
  const before=structuredClone(game);
  for(const invalid of [{light:13},{light:-13},{light:1.2},{light:'4'},{dotStyle:'other'}]){
    assert.throws(()=>act(game,'player-profile',{...profile,name:'Invalid',...invalid}));
    assert.deepEqual(game,before);
  }
  delete game.players[1].dotStyle;
  delete game.players[1].light;
  act(game,'player-profile',profile);
  assert.equal(game.players[1].dotStyle,'classic');
  assert.equal(game.players[1].light,-7);
});
const act = (game, type, fields = {}, face = () => 6) =>
  model.advanceOfflineGame(game, { type, ...fields }, face);

test('new matches default to 100 and accept one through 100 whole rounds', () => {
  assert.equal(model.newOfflineGame({playerName: 'Sam', robotCount: 1}).rounds, 100);
  for (const rounds of [1, 51, 100]) assert.equal(start({ rounds }).rounds, rounds);
  for (const rounds of [0, 101, 1.5]) assert.throws(() => start({ rounds }), /round/i);
});

test('setup limits apply to player names and the robot roster', () => {
  for (const robotCount of [0, 6, 1.5]) assert.throws(() => start({ robotCount }), /robot/i);
  assert.throws(() => start({ playerName: ' ' }), /name/i);
  assert.deepEqual(start({ robotCount: 3 }).players.map(p => p.name), ['Sam','Pip','Dot','Ace']);
});

test('independent holds survive rerolls, three throws exhaust the turn, invalid actors cannot play', () => {
  const game = start();
  const faces = [1,2,3,4,5];
  assert.throws(() => act(game, 'hold', {index: 0}));
  assert.throws(() => act(game, 'robot'));
  act(game, 'roll', {}, () => faces.shift());
  act(game, 'hold', {index: 1});
  act(game, 'hold', {index: 4});
  act(game, 'roll');
  assert.deepEqual(game.turn.dice, [6,2,6,6,5]);
  act(game, 'roll');
  assert.throws(() => act(game, 'roll'));
  act(game, 'score', {category: 0});
  assert.equal(game.players[0].scores[0].crossed, true);
  assert.throws(() => act(game, 'roll'));
  act(game, 'robot');
  assert.equal(game.turn.rolls, 1);
  act(game, 'robot');
  assert.equal(game.players[1].scores[0].value, 50);
  assert.equal(game.ordinal, 2);
});

test('holding all five dice preserves the next throw until a die is released', () => {
  const game = start();
  act(game, 'roll');
  for (let index = 0; index < 5; index++) act(game, 'hold', {index});
  assert.throws(() => act(game, 'roll'), /release/i);
  assert.equal(game.turn.rolls, 1);
  act(game, 'hold', {index: 2});
  act(game, 'roll', {}, () => 1);
  assert.deepEqual(game.turn.dice, [6,6,1,6,6]);
});

test('57 complete rounds retain every column, joker bonuses and running totals across repeated extensions', () => {
  const game = start();
  const id = game.id;
  for (let round = 1; round <= 58; round++) {
    while (game.status === 'playing') {
      if (game.turn.slot === '0') {
        act(game, 'roll');
        const choices = model.offlineScoreOptions(game);
        const category = choices.find(option => option.category === 11)?.category ?? choices[0].category;
        act(game, 'score', {category});
      } else act(game, 'robot');
    }
    assert.equal(game.status, 'round-complete');
    const entry = game.history.at(-1);
    assert.equal(entry.round, round);
    for (const player of game.players) {
      const column = player.scores.slice(-13);
      assert.equal(new Set(column.map(score => score.category)).size, 13);
      assert.equal(column.filter(score => score.extra === 1).length, 12);
      assert.equal(player.scores.length, 13 * round);
    }
    const [human] = entry.standings;
    // Five sixes every throw: 30 upper, 50 Yahtzee, 30+30+25+30+40+30 lower and twelve bonuses.
    assert.equal(human.total, 1465);
    assert.equal(human.runningTotal, 1465 * round);
    if (round === 50 || round === 57) {
      assert.throws(() => act(game, 'next'));
      assert.throws(() => act(game, 'extend', {rounds: 51}));
      act(game, 'extend', {rounds: round === 50 ? 7 : 1});
    } else if (round < 58) act(game, 'next');
  }
  act(game, 'finish');
  assert.equal(game.status, 'finished');
  assert.equal(game.rounds, 58);
  assert.equal(game.id, id);
  assert.deepEqual(game.winners, ['0','1']);
  assert.throws(() => act(game, 'extend', { rounds: 1 }));
});

test('editing a saved robot profile during its turn preserves the match and advances its version', () => {
  const game = start({robotCount: 2});
  act(game, 'roll');
  act(game, 'score', {category: 11});
  act(game, 'robot');
  const expected = structuredClone(game);
  expected.players[1].name = 'Robin';
  expected.players[1].diceSet = 'navy';
  expected.version++;
  act(game, 'robot-profile', {id: '1', name: ' Robin ', diceSet: 'navy'});
  assert.deepEqual(game, expected);
  act(game, 'robot');
  assert.equal(game.players[1].scores[0].value, 50);
});

test('invalid robot edits leave the saved game intact', () => {
  const game = start();
  const before = structuredClone(game);
  for (const invalid of [{id:'0'}, {id:'5'}, {name:'  '}, {name:'a'.repeat(61)}, {diceSet:'constructor'}]) {
    assert.throws(() => act(game, 'robot-profile', {id:'1', name:'Robin', diceSet:'jade', ...invalid}),
      /robot|name|dice set/i);
    assert.deepEqual(game, before);
  }
});

test('six-player offline match gives every seat white dice and thirteen turns', () => {
  const game = start({robotCount:5});
  assert.equal(game.players.length,6);
  assert.ok(game.players.every(player=>player.diceSet==='offline:white:none'));
  while (game.turn) {
    if (game.turn.slot!=='0') act(game,'robot');
    else {
      act(game,'roll');
      act(game,'score',{category:model.offlineScoreOptions(game)[0].category});
    }
  }
  assert.deepEqual(game.players.map(player=>player.scores.length),[13,13,13,13,13,13]);
  assert.equal(game.history[0].standings.length,6);
});

test('human and robot finishes accept independent colors and prints, including legacy dice', () => {
  const game = start();
  for (const [id,color,print] of [['0','sky','panda'],['1','mint','daisy']]) {
    act(game,'player-profile',{id,name:'Edited',color,print});
    assert.equal(game.players[Number(id)].diceSet,`offline:${color}:${print}`);
  }
  const snapshot = structuredClone(game);
  assert.throws(()=>act(game,'player-profile',{id:'0',name:'Invalid',color:'sky',print:'constructor'}),/print/i);
  assert.deepEqual(game,snapshot);
});

test('additional offline colors round-trip through saved player profiles', () => {
  const game = start();
  for (const [color,body,pip] of [
    ['burgundy','#79203d','#fff5df'],['darkgreen','#165139','#ffffff'],
    ['yellow','#ffe138','#222c36'],['pink','#ff94bf','#222c36'],['black','#212329','#ffffff'],
    ['fire','#ed4a21','#222c36'],['gold','#dca932','#222c36'],['purple','#663f9d','#ffffff'],
    ['darkgrey','#4c5259','#ffffff'],['brown','#744b38','#ffffff'],['silver','#c9cdd4','#222c36']
  ]) {
    act(game,'player-profile',{id:'1',name:'Robot',color,print:'panda'});
    const theme = finishes.diceSetFor(game.players[1].diceSet);
    assert.deepEqual([theme.body,theme.pip,theme.print],[body,pip,'panda']);
    assert.equal(finishes.isDiceSet(game.players[1].diceSet),false);
  }
});

test('legacy finishes preserve their body and artwork without adding hosted choices', () => {
  assert.equal(typeof finishes.offlineDiceSetId,'function');
  const from = id=>finishes.diceSetFor(finishes.offlineDiceSetId(id));
  for (const [id,legacy] of Object.entries(finishes.diceSets)) {
    assert.equal(from(id).body,legacy.body);
    assert.equal(Boolean(from(id).printLayers?.length),Boolean(legacy.portrait || legacy.motif));
  }
  assert.equal(from(undefined).body,finishes.diceSets.ivory.body);
  assert.equal(finishes.isDiceSet('offline:mint:panda'),false);
});
