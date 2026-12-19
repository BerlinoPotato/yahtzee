import {diceSets} from '../js/dice-sets.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { elapse, session, transition } from './turn-engine.mjs';

const id = 'a'.repeat(32);
const host = 'host';
const alice = 'alice';
const bob = 'bob';
const dice = [1, 2, 3, 4, 5];
const at = (now = 1000, faces = dice, animationMs = 0) => ({ now, dice: faces, animationMs });
let serial = 0;
const nextId = () => String(++serial).padStart(32, '0');
const status = code => error => error.status === code;

function command(record, action, fields = {}) {
  return {
    gameId: id, requestId: nextId(), version: record?.public.version,
    turnId: record?.public.turn?.id, action, ...fields
  };
}

function lobby(settings) {
  let record = transition(null, host, command(null, 'create', { name: 'Table', rounds: 6, ...settings }), at(), true).record;
  record = move(record, host, 'add', { name: '', playerUid: alice });
  record = move(record, alice, 'name', { name: 'Alice' });
  return move(record, host, 'add', { name: 'Bob', playerUid: bob });
}

function legacyLobby(settings) {
  const record = lobby(settings);
  delete record.public.ruleset;
  return record;
}

test('only the current invitation survives a rotation, outside public room data and receipts', () => {
  const original = nextId(), replacement = nextId();
  let record = move(lobby(),host,'rotate',{slot:'0',playerUid:'replacement',inviteSeed:original});
  assert.equal(record.invites?.[0]?.seed,original);
  assert.equal(record.public.players[0].inviteSaved,true);
  for (const value of [session(record,'replacement'),session(record,host,true),record.receipts]) {
    assert.equal(JSON.stringify(value).includes(original),false);
  }
  record = move(record,host,'rotate',{slot:'0',playerUid:'replacement2',inviteSeed:replacement});
  assert.equal(record.invites[0].seed,replacement);
  assert.equal(JSON.stringify(record).includes(original),false);
  assert.throws(()=>move(record,host,'rotate',{slot:'0',playerUid:'invalid',inviteSeed:'bad'}),status(400));
  record = move(record,host,'rotate',{slot:'0',playerUid:'legacy-client'});
  assert.equal(record.invites[0],undefined);
  assert.equal(Boolean(record.public.players[0].inviteSaved),false);
});

test('new online games accept integer lengths from one through fifty', () => {
  for (const rounds of [1, 5, 6, 10, 13, 15, 37, 50]) {
    assert.equal(lobby({rounds}).public.max_rounds, rounds);
  }
  for (const rounds of [0, 51, 2.5, '5', null]) {
    assert.throws(() => lobby({rounds}), status(400));
  }
});

function move(record, actor, action, fields, time = at()) {
  return transition(record, actor, command(record, action, fields), time, actor === host).record;
}

function score(record, actor, category, time = at()) {
  const selected = move(record, actor, 'select', { category }, time);
  return move(selected, actor, 'confirm', undefined, time);
}

test('dice sets follow seat profile permissions and preserve the current roll',()=>{
  const room = move(lobby(),host,'start');
  for (const diceSet of Object.keys(diceSets)) {
    const selected = move(room,alice,'profile',{slot:'0',diceSet});
    assert.equal(selected.public.players[0].diceSet,diceSet);
    assert.deepEqual(selected.public.turn,room.public.turn);
  }
  assert.throws(()=>move(room,bob,'profile',{slot:'0',diceSet:'jade'}),status(403));
  assert.throws(()=>move(room,alice,'profile',{slot:'0',diceSet:'unknown'}),status(400));
});

test('batch profile changes commit together and enforce every seat permission',()=>{
  const room=move(lobby(),host,'start');
  const changes=[{slot:'0',name:'Amy'},{slot:'1',diceSet:'ice'}];
  const saved=move(room,host,'profiles',{changes});
  assert.equal(saved.public.players[0].name,'Amy');
  assert.equal(saved.public.players[1].diceSet,'ice');
  assert.throws(()=>move(room,alice,'profiles',{changes}),status(403));
  assert.throws(()=>move(room,host,'profiles',{changes:[changes[0],{slot:'1',diceSet:'bad'}]}),status(400));
  assert.equal(room.public.players[0].name,'Alice');
});

test('in-game profiles respect seat ownership, replay and turn continuity', () => {
  const started = move(lobby(), host, 'start');
  const cmd = command(started, 'profile', { slot:'1', name:'  Robert  ' });
  const { record, response } = transition(started, bob, cmd, at(2400));
  assert.equal(response.profiles, true);
  assert.equal(record.public.players[1].name, 'Robert');
  assert.deepEqual(record.public.turn, started.public.turn);
  assert.equal(record.nextDeadlineAt, started.nextDeadlineAt);
  assert.equal(transition(record, bob, cmd, at(2500)).replayed, true);
  assert.throws(() => move(record, alice, 'profile', { slot:'1', name:'Other' }), status(403));
  assert.throws(() => move(record, 'unknown', 'profile', { slot:'0', name:'Other' }), status(403));
  assert.throws(() => move(record, host, 'profile', { slot:'3', name:'Missing' }), status(404));
  assert.equal(move(record, host, 'profile', {slot:'0', name:'A'}).public.players[0].name, 'A');
  for (const fields of [{}, {name:''}, {name:'x'.repeat(61)}, {avatar:'https://example.org/a.jpg'},
    {avatar:'data:image/jpeg;base64,Zm9v'}, {avatar:'x'.repeat(16385)}]) {
    assert.throws(() => move(record, bob, 'profile', {slot:'1', ...fields}), status(400));
  }
});

test('avatars are bounded decoded JPEGs and are removed without retaining image history', () => {
  const room = lobby();
  const prefix = 'data:image/jpeg;base64,';
  const jpg = (width, height) => jpeg.encode({width, height, data:Buffer.alloc(width * height * 4, 120)}).data;
  const dataUrl = data => prefix + data.toString('base64');
  const jpegData = jpg(96, 96);
  const edit = (record, avatar) => move(record, alice, 'profile', {slot:'0', avatar});
  for (const data of [jpg(97, 1), jpg(1, 97), jpegData.subarray(0, -2), Buffer.concat([jpegData, Buffer.from('tail')])]) {
    assert.throws(() => edit(room, dataUrl(data)), status(400));
  }
  const record = edit(room, dataUrl(jpegData));
  const avatar = record.public.players[0].avatar;
  const decoded = jpeg.decode(Buffer.from(avatar.slice(prefix.length), 'base64'));
  assert.deepEqual([decoded.width, decoded.height], [96, 96]);
  assert.equal(record.public.players[0].name, 'Alice');
  assert.equal(move(record, alice, 'profile', {slot:'0', name:'Al'}).public.players[0].avatar, avatar);
  assert.doesNotMatch(JSON.stringify([record.public.events, record.receipts]), /data:image/);
  assert.equal(edit(record, null).public.players[0].avatar, undefined);
});

test('shared administration requires a trusted admin grant even for the saved host UID', () => {
  const create = command(null, 'create', {name:'Table', rounds:6});
  assert.throws(() => transition(null, host, create, at()), status(403));
  const record = transition(null, host, create, at(), true).record;
  assert.equal(record.public.createdAt, 1000);
  assert.throws(() => session(record, host), status(403));
  assert.throws(() => transition(record, host, create, at()), status(403));
  assert.equal(session(record, 'another-admin', true).role, 'admin');
});

test('lobby binds roles privately and respects an explicit turn order', () => {
  const record = lobby();
  assert.equal(session(record, host, true).role, 'admin');
  assert.equal(session(record, alice).slot, '0');
  assert.equal(Object.hasOwn(session(record, host, true).public, 'hostUid'), false);
  assert.equal(Object.hasOwn(session(record, alice).public.players[0], 'uid'), false);
  assert.throws(() => move(record, alice, 'start'), status(403));
  assert.throws(() => move(record, host, 'order', { slots: ['1', '1'] }), status(400));
  const ordered = move(record, host, 'order', { slots: ['1', '0'] });
  const started = move(ordered, host, 'start');
  assert.equal(started.public.turn.slot, '1');
  assert.equal(started.public.turn.nextSlot, '0');
  assert.equal(started.public.turn.deadlineAt, 61000);
  assert.throws(() => move(started, host, 'add', { name: 'New', playerUid: 'other' }), status(409));
  assert.throws(() => move(started, alice, 'name', { name: 'Late' }), status(409));
});

test('turn owner rolls once per receipt, holds exact values, and cannot exceed three', () => {
  const started = move(lobby(), host, 'start');
  assert.throws(() => move(started, bob, 'roll'), status(403));
  assert.throws(() => move(started, host, 'roll'), status(403));
  assert.throws(() => move(started, alice, 'select', { category: 0 }), status(409));
  const request = command(started, 'roll');
  const first = transition(started, alice, request, at(1001, dice, 900)).record;
  assert.deepEqual(first.public.turn.dice, dice);
  assert.equal(first.public.turn.settlesAt, 1901);
  assert.throws(() => move(first, alice, 'hold', { index: 0, held: true }, at(1200)), status(409));
  const replay = transition(first, alice, request, at(2000, [6, 6, 6, 6, 6]));
  assert.equal(replay.record, first);
  assert.equal(replay.replayed, true);
  assert.throws(() => transition(first, alice, { ...request, action: 'confirm' }, at(2000)), status(409));
  assert.throws(() => transition(first, alice, { ...request, requestId: nextId() }, at(2000)), status(409));
  const held = move(first, alice, 'hold', { index: 0, held: true }, at(2000));
  const second = move(held, alice, 'roll', undefined, at(2000, [6, 6, 6, 6, 6]));
  assert.deepEqual(second.public.turn.dice, [1, 6, 6, 6, 6]);
  const third = move(second, alice, 'roll', undefined, at(2000));
  assert.equal(third.public.turn.rolls, 3);
  assert.throws(() => move(third, alice, 'roll', undefined, at(2000)), status(409));
  let full = second;
  for (let index = 1; index < 5; index++) full = move(full, alice, 'hold', { index, held: true }, at(2000));
  assert.throws(() => move(full, alice, 'roll', undefined, at(2000)), status(409));
});

test('opening rolls serialize by seat, retain only high ties and wrap the fixed order each round', () => {
  const actors = [alice, bob, 'chris'];
  const order = ['1', '0', '2'];
  let room = lobby({ openingRoll:true, rounds:2, timerSeconds:30, rollDurationMs:1000 });
  room = move(room, host, 'add', {name:'Chris',playerUid:actors[2]});
  room = move(room, host, 'order', {slots:order});
  room = move(room, host, 'start');
  assert.equal(room.public.status, 'opening');
  assert.equal(room.public.turn, undefined);
  assert.equal(session(room, alice).openingRollSupported, true);
  assert.throws(() => move(room, host, 'opening-roll'), status(403));
  assert.throws(() => move(room, alice, 'roll'), status(409));
  const request = command(room, 'opening-roll', {slot:'0', face:6});
  room = transition(room, bob, request, {now:1000,dice}).record;
  assert.deepEqual(session(room, alice).public.opening.rolls, [{slot:'1',face:1}]);
  assert.equal(transition(room, bob, request, at(1100)).replayed, true);
  assert.throws(() => transition(room, alice, request, at(2000)), status(409));
  assert.throws(() => move(room, alice, 'opening-roll', {}, at(1999)), status(409));
  assert.throws(() => move(room, bob, 'opening-roll', {}, at(2000)), status(409));
  const roll = (actor, now, face) => move(room, actor, 'opening-roll', {}, {now,dice:[face]});
  room = roll(actors[2], 2000, 5);
  room = roll(alice, 3000, 5);
  assert.equal(room.public.opening.resolvesAt, 5800);
  assert.equal(elapse(room, at(5799)), room);
  room = elapse(room, at(5800));
  assert.deepEqual(room.public.opening, {attempt:2,eligible:['0','2'],rolls:[],settlesAt:0});
  assert.throws(() => roll(bob, 5800, 6), status(403));
  room = roll(alice, 5800, 3);
  room = roll(actors[2], 6800, 6);
  room = elapse(room, at(9600));
  assert.equal(room.public.firstSlot, '2');
  assert.equal(room.public.opening, undefined);
  assert.equal(room.public.turn.deadlineAt, 39600);
  for (let category=0; category<13; category++) {
    for (const slot of ['2','1','0']) {
      assert.deepEqual(room.public.turnOrder,order);
      assert.equal(room.public.turn.slot,slot);
      assert.equal(room.public.turn.ordinal,category+1);
      const actor = actors[slot];
      room = move(room,actor,'roll',{},at(10000));
      room = score(room,actor,category,at(10000));
    }
  }
  assert.equal(room.public.round,2);
  assert.equal(room.public.status,'opening');
  assert.equal(room.public.firstSlot,undefined);
  assert.equal(room.public.turn,undefined);
  assert.deepEqual(room.public.opening.eligible,order);
  assert.deepEqual(room.public.players.map(player=>player.scores.length),[13,13,13]);
});

test('opening rooms use their validated duration on both opening and regular rolls', () => {
  for (const duration of [1000,2000,3000,4000,undefined]) {
    const expected = duration===4000 || duration===undefined ? 1000 : duration;
    let room = lobby({openingRoll:true,rollDurationMs:duration});
    room = move(room,host,'settings',{timerSeconds:30,rollDurationMs:5000});
    room = move(room,host,'start');
    room = move(room,alice,'opening-roll',{}, {now:1000,dice});
    assert.equal(room.public.opening?.settlesAt,1000+expected);
    room = move(room,bob,'opening-roll',{}, {now:4000,dice:[2]});
    room = elapse(room,at(9000));
    room = move(room,bob,'roll',{rollDurationMs:50},{now:9000,dice});
    assert.equal(room.public.turn.settlesAt,9000+expected);
  }
});

test('new rooms ignore legacy duration inputs on create and settings updates', () => {
  for (const rollDurationMs of [undefined, 900, 3000, 10000, '3000', null]) {
    const room = lobby({ rollDurationMs });
    assert.equal(room.public.settings.rollDurationMs, 900);
    const updated = move(room, host, 'settings', { rollDurationMs, timerSeconds: 30 });
    assert.equal(updated.public.settings.timerSeconds, 30);
    const started = move(updated, host, 'start');
    const rolled = move(started, alice, 'roll', { rollDurationMs }, { now: 2000, dice });
    assert.equal(rolled.public.event.durationMs, 900);
    assert.equal(rolled.public.turn.settlesAt, 2900);
    assert.throws(() => move(rolled, alice, 'hold', { index: 0, held: true }, at(2899)), status(409));
    assert.equal(move(rolled, alice, 'hold', { index: 0, held: true }, at(2900)).public.turn.held[0], true);
  }
});

test('saved rooms preserve the published settle time and use quick timing on the next roll', () => {
  const room = move(legacyLobby(), host, 'start');
  const rolling = move(room, alice, 'roll', undefined, at(2000, dice, 5000));
  rolling.public.settings.rollDurationMs = 5000;
  const snapshot = session(rolling, alice).public;
  assert.equal(snapshot.turn.settlesAt, 7000);
  assert.equal(snapshot.event.durationMs, 5000);
  assert.throws(() => move(rolling, alice, 'roll', undefined, at(6999)), status(409));
  const rerolled = move(rolling, alice, 'roll', undefined, { now: 7000, dice });
  assert.equal(rerolled.public.turn.settlesAt, 7900);
  assert.equal(rerolled.public.events.at(-2).settlesAt, 7000);
});

test('auto timeout defers scoring until an in-flight default roll settles', () => {
  const started = move(lobby({ timerSeconds: 30, timeoutPolicy: 'auto' }), host, 'start');
  const rolling = move(started, alice, 'roll', undefined, { now: 30500, dice });
  const deferred = elapse(rolling, at(31000));
  assert.equal(deferred.public.turn.slot, '0');
  assert.equal(deferred.public.turn.settlesAt, 31400);
  assert.equal(deferred.nextDeadlineAt, 31400);
  assert.deepEqual(deferred.public.players[0].scores, []);
  assert.equal(elapse(deferred, at(31399)), deferred);
  const scored = elapse(deferred, at(31400));
  assert.equal(scored.public.turn.slot, '1');
  assert.equal(scored.public.players[0].scores.length, 1);
});

for (const rounds of [6, 10, 13]) {
  test('saved legacy scores lock and advance through a ' + rounds + '-round game', () => {
    const expectedPoints = [1, 2, 3, 4, 5, 0, 0, 0, 0, 30, 40, 0, 15];
    let record = move(legacyLobby({ rounds, timerSeconds: 0 }), host, 'start');
    assert.equal(record.public.max_rounds, rounds);
    assert.equal(record.public.ruleset, undefined);
    assert.equal(record.public.turn.id, '1:0');
    for (let round = 1; round <= rounds; round++) {
      const category = round - 1;
      const value = expectedPoints[category];
      for (const actor of [alice, bob]) {
        assert.equal(record.public.round, round);
        assert.equal(record.public.status, 'playing');
        record = move(record, actor, 'roll', { dice: [6, 6, 6, 6, 6] });
        if (round > 1) assert.throws(() => move(record, actor, 'select', { category: 0 }), status(409));
        const selected = move(record, actor, 'select', { category });
        assert.equal(selected.public.turn.selection.value, value);
        const request = command(selected, 'confirm', { value: 999, extra: 1 });
        record = transition(selected, actor, request, at()).record;
        assert.deepEqual(record.public.players[actor === alice ? 0 : 1].scores.at(-1), {
          round, category, value, extra: 0
        });
        assert.equal(transition(record, actor, request, at()).replayed, true);
        assert.ok(record.public.events.some(event => event.type === 'score-confirmed'));
        assert.ok(record.public.events.some(event => event.type === 'turn-completed' && event.turnId === request.turnId));
        assert.throws(() => transition(record, actor, { ...request, requestId: nextId() }, at()), status(409));
      }
    }
    assert.equal(record.public.status, 'finished');
    assert.equal(record.public.round, rounds);
    assert.deepEqual(record.public.players.map(player => player.scores.length), [rounds, rounds]);
    assert.deepEqual(record.public.winners, ['0', '1']);
    assert.equal(record.public.event.type, 'game-completed');
  });
}

for (const rounds of [1, 6, 10, 13, 50]) {
  test('new ' + rounds + '-column games finish after thirteen turns per player per column', () => {
    const ids = new Set();
    let record = move(lobby({ rounds, timerSeconds: 0 }), host, 'start');
    assert.equal(record.public.ruleset, 'column13');
    for (let round = 1; round <= rounds; round++) {
      for (let ordinal = 1; ordinal <= 13; ordinal++) {
        const category = ordinal - 1;
        for (const [slot, actor] of [[0, alice], [1, bob]]) {
          assert.equal(record.public.status, 'playing');
          assert.equal(record.public.round, round);
          assert.equal(record.public.turn.ordinal, ordinal);
          assert.equal(record.public.turn.slot, String(slot));
          const turnId = round + ':' + ordinal + ':' + slot;
          assert.equal(record.public.turn.id, turnId);
          assert.equal(ids.has(turnId), false);
          ids.add(turnId);
          if (round === 1 && ordinal === 2 && slot === 0) {
            assert.throws(() => move(record, actor, 'roll', { turnId: '1:1:0' }), status(409));
          }
          const faces = category < 6 ? Array(5).fill(category + 1) : dice;
          record = move(record, actor, 'roll', undefined, at(1000, faces));
          if (ordinal > 1) assert.throws(() => move(record, actor, 'select', { category: 0 }), status(409));
          record = score(record, actor, category);
          const entry = record.public.players[slot].scores.at(-1);
          assert.equal(entry.round, round);
          assert.equal(entry.ordinal, ordinal);
          assert.equal(entry.crossed, entry.value === 0 ? true : undefined);
          if (ordinal === 5) {
            assert.ok(record.public.events.some(event => event.type === 'bonus-awarded' &&
              event.turnId === turnId && event.bonus === 35));
          }
        }
      }
    }
    assert.equal(record.public.status, 'finished');
    assert.equal(record.public.round, rounds);
    assert.deepEqual(record.public.winners, ['0', '1']);
    assert.deepEqual(record.public.players.map(player => player.scores.length), [13 * rounds, 13 * rounds]);
  });
}

test('opted-in tables pause after a full column and resume once on an administrator command', () => {
  let record = move(lobby({ rounds: 2, roundPodium: true }), host, 'start');
  assert.throws(() => move(record, host, 'next-round'), status(409));
  for (let round = 1; round <= 2; round++) {
    for (let category = 0; category < 13; category++) {
      for (const actor of [alice, bob]) {
        record = score(move(record, actor, 'roll'), actor, category);
      }
    }
    assert.equal(record.public.round, round);
    assert.equal(record.public.turn, undefined);
    assert.equal(record.nextDeadlineAt, 0);
    if (round === 1) {
      assert.equal(session(record, alice).public.status, 'intermission');
      assert.equal(record.public.event.type, 'round-completed');
      assert.equal(elapse(record, at(100000)), record);
      assert.throws(() => move(record, alice, 'next-round'), status(403));
      assert.throws(() => move(record, alice, 'roll'), status(409));
      const cmd = command(record, 'next-round');
      record = transition(record, host, cmd, at(), true).record;
      assert.equal(record.public.turn.id, '2:1:0');
      assert.equal(record.nextDeadlineAt, 61000);
      assert.equal(transition(record, host, cmd, at(), true).replayed, true);
      assert.throws(() => move(record, host, 'next-round'), status(409));
    }
  }
  assert.equal(record.public.status, 'finished');
  assert.deepEqual(record.public.winners, ['0', '1']);
  assert.throws(() => move(record, host, 'next-round'), status(409));
});

test('Joker and additional Yahtzee eligibility restart in each new column', () => {
  const categoryOrder = [11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
  let record = move(lobby(), host, 'start');
  for (const [index, category] of categoryOrder.entries()) {
    for (const actor of [alice, bob]) {
      const faces = index < 2 ? [1, 1, 1, 1, 1] : dice;
      record = move(record, actor, 'roll', undefined, at(1000, faces));
      if (index === 1) assert.throws(() => move(record, actor, 'select', { category: 12 }), status(409));
      record = score(record, actor, category);
    }
  }
  assert.equal(record.public.round, 2);
  assert.equal(record.public.turn.ordinal, 1);
  assert.equal(record.public.players[0].scores[1].extra, 1);
  record = move(record, alice, 'roll', undefined, at(1000, [1, 1, 1, 1, 1]));
  const scored = score(record, alice, 11);
  assert.deepEqual(scored.public.players[0].scores.at(-1), { round: 2, ordinal: 1, category: 11, value: 50, extra: 0 });
});

for (const [seconds, firstDeadline, nextDeadline] of [
  [0, 0, 0], [30, 40000, 43000], [60, 70000, 73000], [90, 100000, 103000], [120, 130000, 133000]
]) {
  test((seconds ? seconds + '-second' : 'unlimited') + ' timer applies once per complete turn', () => {
    const started = move(lobby({ timerSeconds: seconds }), host, 'start', undefined, at(10000));
    assert.equal(started.public.settings.timerSeconds, seconds);
    assert.equal(started.public.turn.deadlineAt, firstDeadline);
    const rolled = move(started, alice, 'roll', undefined, at(12000));
    assert.equal(rolled.public.turn.deadlineAt, firstDeadline);
    const next = score(rolled, alice, 0, at(13000));
    assert.equal(next.public.turn.slot, '1');
    assert.equal(next.public.turn.startedAt, 13000);
    assert.equal(next.public.turn.deadlineAt, nextDeadline);
    assert.equal(next.nextDeadlineAt, nextDeadline);
  });
}

test('rotation revokes the old identity even when it retries an acknowledged command', () => {
  const started = move(lobby(), host, 'start');
  const request = command(started, 'roll');
  const active = transition(started, alice, request, at()).record;
  const rotated = move(active, host, 'rotate', { slot: '0', playerUid: 'replacement' });
  assert.throws(() => session(rotated, alice), status(403));
  assert.throws(() => transition(rotated, alice, request, at()), status(403));
  assert.throws(() => move(rotated, host, 'rotate', { slot: '0', playerUid: alice }), status(409));
  assert.equal(session(rotated, 'replacement').slot, '0');
  assert.deepEqual(rotated.public.turn.dice, dice);
});

test('warning, extension-only and admin timeouts have independent effects', () => {
  const expiredAt = at(31000);
  const warning = move(lobby({ timerSeconds: 30, timeoutPolicy: 'warning' }), host, 'start');
  const warned = elapse(warning, expiredAt);
  assert.equal(warned.public.turn.timedOut, true);
  assert.equal(elapse(warned, expiredAt), warned);
  assert.equal(move(warned, alice, 'roll', undefined, expiredAt).public.turn.rolls, 1);
  const extend = move(lobby({ timerSeconds: 30, timeoutPolicy: 'extend-only' }), host, 'start');
  const waiting = elapse(extend, expiredAt);
  assert.throws(() => move(extend, alice, 'roll', undefined, expiredAt), status(409));
  assert.throws(() => move(waiting, host, 'resolve-timeout', undefined, expiredAt), status(409));
  const extended = move(waiting, host, 'extend', { seconds: 30 }, expiredAt);
  assert.equal(extended.public.turn.deadlineAt, 61000);
  assert.equal(extended.public.turn.timedOut, false);
  assert.equal(move(extended, alice, 'roll', undefined, expiredAt).public.turn.rolls, 1);
  const admin = move(legacyLobby({ timerSeconds: 30, timeoutPolicy: 'admin' }), host, 'start');
  const paused = elapse(admin, expiredAt);
  const adjudicated = move(paused, host, 'resolve-timeout', undefined, expiredAt);
  assert.equal(adjudicated.public.turn.slot, '1');
  assert.deepEqual(adjudicated.public.players[0].scores, [{ round: 1, category: 10, value: 40, extra: 0 }]);
});

test('auto timeout creates exactly one valid score even without a prior roll', () => {
  const started = move(legacyLobby({ timerSeconds: 30, timeoutPolicy: 'auto' }), host, 'start');
  assert.equal(elapse(started, at(30999)), started);
  const elapsed = elapse(started, { now: 31000, dice: [6, 6, 6, 6, 6] });
  assert.equal(elapsed.public.events.find(event => event.type === 'roll').durationMs, 0);
  assert.deepEqual(elapsed.public.events.find(event => event.type === 'score-confirmed').dice,[6,6,6,6,6]);
  assert.equal(elapsed.public.turn.slot, '1');
  assert.deepEqual(elapsed.public.players[0].scores, [{ round: 1, category: 11, value: 50, extra: 0 }]);
  assert.equal(elapse(elapsed, at(31000)), elapsed);
  const secondTurn = elapse(elapsed, at(61000));
  const old = secondTurn.public.players[0].scores[0];
  const forced = elapse(secondTurn, at(91000, [6, 6, 6, 6, 6]));
  assert.deepEqual(forced.public.players[0].scores, [old, { round: 2, category: 5, value: 30, extra: 1 }]);
  const awarded = forced.public.events.filter(event => event.type === 'bonus-awarded');
  assert.equal(awarded.length, 1);
  assert.equal(awarded[0].bonus, 100);
});

test('timeout compares the extra 35 points when a category earns the upper bonus', () => {
  let record = move(lobby({ timerSeconds: 30, timeoutPolicy: 'auto' }), host, 'start');
  const upperEntries = [[1, [2, 2, 2, 2, 2]], [4, [5, 5, 5, 5, 5]], [5, [6, 6, 6, 6, 1]]];
  for (const [index, [category, faces]] of upperEntries.entries()) {
    record = move(record, alice, 'roll', undefined, at(1000, faces));
    record = score(record, alice, category);
    record = move(record, bob, 'roll');
    record = score(record, bob, index);
  }
  assert.equal(record.public.players[0].scores.reduce((sum, score) => sum + score.value, 0), 59);
  const timedOut = elapse(record, at(31000, [1, 1, 1, 1, 6]));
  assert.deepEqual(timedOut.public.players[0].scores.at(-1), { round: 1, ordinal: 4, category: 0, value: 4, extra: 0 });
  const events = timedOut.public.events.filter(event => event.type === 'bonus-awarded');
  assert.equal(events.length, 1);
  assert.equal(events[0].bonus, 35);
  assert.equal(events[0].bonusType, 'upper');
});

test('new game timeout crosses the only unused zero category and preserves turn order', () => {
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12];
  let record = move(lobby({ timerSeconds: 30, timeoutPolicy: 'auto' }), host, 'start');
  for (const category of order) {
    for (const actor of [alice, bob]) {
      record = move(record, actor, 'roll');
      record = score(record, actor, category);
    }
  }
  const resolved = elapse(record, at(31000));
  assert.deepEqual(resolved.public.players[0].scores.at(-1), {
    round: 1, ordinal: 13, category: 8, value: 0, extra: 0, crossed: true
  });
  assert.equal(resolved.public.turn.id, '1:13:1');
});
test('human seats independently ready the same round; the last seat starts its timer', () => {
  let room=move(lobby({rounds:2,roundPodium:true,readyRounds:true}),host,'start');
  room.public.status='intermission';delete room.public.turn;room.nextDeadlineAt=0;
  const ready=command(room,'ready',{round:1});
  const other=command(room,'ready',{round:1});
  assert.throws(()=>transition(room,host,ready,at(),true),status(403));
  assert.throws(()=>move(room,host,'next-round'),status(409));
  room=transition(room,alice,ready,at()).record;
  assert.equal(room.public.status,'intermission');
  assert.equal(room.public.readySeats['0'],true);
  assert.equal(room.nextDeadlineAt,0);
  room=transition(room,bob,other,at(9000)).record;
  assert.equal(room.public.round,2);assert.equal(room.public.turn.startedAt,9000);
  assert.equal(room.public.readySeats,undefined);
  assert.equal(transition(room,bob,other,at(10000)).replayed,true);
  assert.throws(()=>move(room,alice,'ready',{round:1}),status(409));
});

test('setup arrivals show only verified seats, never start the clock and do not invalidate a concurrent Start',()=>{
  let room=lobby();
  assert.equal(session(room,alice).autoReadySupported,true);
  const start=command(room,'start');
  const arrive=command(room,'ready',{round:0,slot:'1'});
  assert.throws(()=>transition(room,host,arrive,at(),true),status(403));
  assert.throws(()=>transition(room,'unknown',arrive,at()),status(403));
  assert.throws(()=>move(room,alice,'ready',{round:1}),status(409));
  room=transition(room,alice,arrive,at()).record;
  assert.deepEqual(room.public.readySeats,{'0':true});
  assert.deepEqual(move(room,alice,'ready',{round:0}),room);
  room=transition(room,bob,arrive,at()).record;
  assert.equal(room.public.status,'setup');
  assert.ok(!room.public.turn && !room.nextDeadlineAt);
  room=transition(room,host,start,at(1234),true).record;
  assert.equal(room.public.turn.startedAt,1234);
  assert.equal(room.public.readySeats,undefined);
  assert.throws(()=>move(room,alice,'ready',{round:0}),status(409));
});
test('seat rotation clears arrival and real setup edits still invalidate stale Start',()=>{
  let room=lobby();
  const stale=command(room,'start');
  room=move(room,alice,'ready',{round:0});
  room=move(room,host,'rotate',{slot:'0',playerUid:'newOwner'});
  assert.ok(!room.public.readySeats?.['0']);
  assert.throws(()=>move(room,alice,'ready',{round:0}),status(403));
  room=move(room,'newOwner','ready',{round:0});
  assert.throws(()=>transition(room,host,stale,at(),true),status(409));
  room=move(room,host,'start');
  room.public.status='intermission';delete room.public.turn;
  assert.throws(()=>move(room,bob,'ready',{round:0}),status(409));
  room=move(room,bob,'ready',{round:1});
  assert.deepEqual(move(room,bob,'ready',{round:1}),room);
  room=move(room,host,'rotate',{slot:'1',playerUid:'nextBob'});
  assert.ok(!room.public.readySeats?.['1']);
  room=move(room,'newOwner','ready',{round:1});
  assert.equal(room.public.status,'intermission');
  room=move(room,'nextBob','ready',{round:1});
  assert.equal(room.public.round,2);
  assert.equal(room.public.status,'playing');
});

test('a setup arrival does not opt legacy games into new round progression',()=>{
  const room=legacyLobby();
  const next=move(room,alice,'ready',{round:0,readyRounds:true});
  assert.equal(next.public.readyRounds,room.public.readyRounds);
  assert.equal(next.public.roundPodium,room.public.roundPodium);
  assert.equal(next.public.readySeats['0'],true);
});
