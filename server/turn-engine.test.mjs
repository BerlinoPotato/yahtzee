import assert from 'node:assert/strict';
import test from 'node:test';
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
  let record = transition(null, host, command(null, 'create', { name: 'Table', rounds: 6, ...settings }), at()).record;
  record = move(record, host, 'add', { name: '', playerUid: alice });
  record = move(record, alice, 'name', { name: 'Alice' });
  return move(record, host, 'add', { name: 'Bob', playerUid: bob });
}

function move(record, actor, action, fields, time = at()) {
  return transition(record, actor, command(record, action, fields), time).record;
}

function score(record, actor, category, time = at()) {
  const selected = move(record, actor, 'select', { category }, time);
  return move(selected, actor, 'confirm', undefined, time);
}

test('lobby binds roles privately and respects an explicit turn order', () => {
  const record = lobby();
  assert.equal(session(record, host).role, 'admin');
  assert.equal(session(record, alice).slot, '0');
  assert.equal(Object.hasOwn(session(record, host).public, 'hostUid'), false);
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

for (const rounds of [6, 10, 13]) {
  test('authoritative scores lock and advance through a ' + rounds + '-round game', () => {
    const expectedPoints = [1, 2, 3, 4, 5, 0, 0, 0, 0, 30, 40, 0, 15];
    let record = move(lobby({ rounds, timerSeconds: 0 }), host, 'start');
    assert.equal(record.public.max_rounds, rounds);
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
  const admin = move(lobby({ timerSeconds: 30, timeoutPolicy: 'admin' }), host, 'start');
  const paused = elapse(admin, expiredAt);
  const adjudicated = move(paused, host, 'resolve-timeout', undefined, expiredAt);
  assert.equal(adjudicated.public.turn.slot, '1');
  assert.deepEqual(adjudicated.public.players[0].scores, [{ round: 1, category: 10, value: 40, extra: 0 }]);
});

test('auto timeout creates exactly one valid score even without a prior roll', () => {
  const started = move(lobby({ timerSeconds: 30, timeoutPolicy: 'auto' }), host, 'start');
  assert.equal(elapse(started, at(30999)), started);
  const elapsed = elapse(started, at(31000, [6, 6, 6, 6, 6]));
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
  assert.deepEqual(timedOut.public.players[0].scores.at(-1), { round: 4, category: 0, value: 4, extra: 0 });
  const events = timedOut.public.events.filter(event => event.type === 'bonus-awarded');
  assert.equal(events.length, 1);
  assert.equal(events[0].bonus, 35);
  assert.equal(events[0].bonusType, 'upper');
});
