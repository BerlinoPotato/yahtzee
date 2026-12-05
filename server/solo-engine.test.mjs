import test from 'node:test';
import assert from 'node:assert/strict';
import { transition, session, elapse } from './turn-engine.mjs';

const gameId = 'b'.repeat(32);
let serial = 0;
const request = (action, fields = {}) => ({ gameId, requestId: (++serial).toString(16).padStart(32, '0'), action, ...fields });
const create = fields => request('create-solo', { name: 'Solo table', rounds: 1, playerName: 'Sam', robotCount: 1, ...fields });
const at = (now = 1000, dice = [6, 6, 2, 3, 1]) => ({ now, dice });
const status = code => error => error.status === code;
const start = fields => transition(null, 'sam', create(fields), at(), false, true).record;
const human = (record, action, now, fields) => transition(record, 'sam',
  request(action, { version: record.public.version, turnId: record.public.turn.id, ...fields }), at(now), false, true).record;
function humanScore(record, category, now) {
  record = human(record, 'roll', now);
  record = human(record, 'select', now + 900, { category });
  return human(record, 'confirm', now + 900);
}

test('signed-in and invited solo humans can advance after the last robot finishes the round', () => {
  for (const invited of [false, true]) {
    const fields = { rounds: 2, roundPodium: true };
    const uid = invited ? 'visitor' : 'sam';
    let room = invited
      ? transition(null, 'admin', create({ ...fields, playerUid: uid }), at(), true).record
      : start(fields);
    for (let category = 0; category < 13; category++) {
      for (const action of ['roll', 'select', 'confirm']) {
        const cmd = request(action, { category, version: room.public.version, turnId: room.public.turn.id });
        room = transition(room, uid, cmd, at(room.public.updatedAt + 1000), false, !invited).record;
      }
      while (room.public.turn?.slot === '1') room = elapse(room, at(room.nextDeadlineAt));
    }
    assert.equal(room.public.status, 'intermission');
    assert.equal(room.nextDeadlineAt, 0);
    const cmd = request('next-round', { version: room.public.version });
    assert.throws(() => transition(room, 'other', cmd, at(), false, true), status(403));
    room = transition(room, uid, cmd, at(room.public.updatedAt + 1000), false, !invited).record;
    assert.equal(room.public.turn.id, '2:1:0');
  }
});

test('signed-in and invited solo humans can edit their robot profiles', () => {
  const invited = transition(null, 'admin', create({playerUid:'visitor'}), at(), true).record;
  for (const [room, uid, approved] of [[start(), 'sam', true], [invited, 'visitor', false]]) {
    const cmd = request('profile', {slot:'1', name:'Pocket', version:room.public.version});
    const {record} = transition(room, uid, cmd, at(), false, approved);
    assert.equal(record.public.players[1].name, 'Pocket');
    assert.equal(record.public.players[1].robot, true);
    assert.equal(room.public.players[1].name, 'Pip');
    assert.throws(() => transition(room, 'other', cmd, at(), false, true), status(403));
  }
});

test('solo creation binds one human, starts each supported robot roster and can be replayed', () => {
  for (const count of [1, 2, 3]) {
    const cmd = create({ robotCount: count });
    const { record, response } = transition(null, 'sam', cmd, at(), false, true);
    assert.equal(response.role, 'player');
    assert.equal(response.slot, '0');
    assert.equal(record.public.solo, true);
    assert.equal(Boolean(response.public.soloInvitation), false);
    assert.equal(record.public.turn.slot, '0');
    assert.equal(record.public.players.length, count + 1);
    assert.ok(record.public.players.slice(1).every(player => player.robot && player.name));
    assert.equal(new Set(record.public.players.slice(1).map(player => player.name)).size, count);
    assert.equal(record.soloOwnerUid, 'sam');
    assert.deepEqual(Object.keys(record.owners), ['0']);
    assert.equal(transition(record, 'sam', cmd, at(), false, true).replayed, true);
    assert.throws(() => session(record, 'sam'), status(403));
    assert.throws(() => session(record, 'outsider', false, true), status(403));
    assert.equal(session(record, 'sam', true, true).role, 'player');
  }
  for (const robotCount of [0, 4, '2', 1.5]) assert.throws(() => start({ robotCount }), status(400));
  assert.throws(() => transition(null, 'sam', create(), at()), status(403));
});

test('an admin can play as the human in their own solo room using admin approval alone', () => {
  const {record,response} = transition(null,'admin',create({robotCount:2}),at(),true,false);
  assert.equal(response.role,'player');
  assert.equal(session(record,'admin',true,false,'admin').role,'admin');
  const result = transition(record,'admin',request('roll',{version:record.public.version,turnId:record.public.turn.id}),at(),true,false);
  assert.equal(result.response.public.turn.rolls,1);
  assert.throws(() => session(record,'admin',false,false),status(403));
});

test('only admins issue a solo invitation and no invitation can be assigned to a robot', () => {
  const cmd = create({ playerUid: 'invited' });
  assert.throws(() => transition(null, 'sam', cmd, at(), false, true), status(403));
  const { record, response } = transition(null, 'admin', cmd, at(), true);
  assert.equal(response.slot, '0');
  assert.equal(response.role, 'admin');
  assert.equal(response.public.soloInvitation, true);
  assert.equal(session(record, 'invited').role, 'player');
  assert.throws(() => session(record, 'outsider'), status(403));
  assert.throws(() => transition(record, 'admin', request('rotate', {
    version: record.public.version, slot: '1', playerUid: 'replacement'
  }), at(), true), status(403));
});

test('persisted robot steps respect pacing, keep held values, and survive duplicate delivery', () => {
  let record = humanScore(start({rollDurationMs: 10000}), 0, 1000);
  assert.throws(() => human(record, 'roll', 2000), status(403));
  let due = record.nextDeadlineAt;
  assert.ok(due > 1900);
  assert.equal(elapse(record, at(due - 1)), record);
  record = elapse(record, at(due));
  assert.equal(record.public.event.type, 'roll');
  assert.equal(record.public.turn.settlesAt, due + 900);
  assert.equal(record.public.turn.rolls, 1);
  assert.ok(record.nextDeadlineAt >= record.public.turn.settlesAt);
  assert.equal(elapse(record, at(due)), record);
  let held;
  while (record.public.turn.rolls === 1) {
    due = record.nextDeadlineAt;
    assert.ok(due > record.public.updatedAt);
    record = elapse(structuredClone(record), at(due, [4, 4, 1, 2, 3]));
    if (record.public.event.type === 'hold') held = record.public.turn.held;
  }
  assert.deepEqual(held, [true, true, false, false, false]);
  assert.deepEqual(record.public.turn.dice, [6, 6, 1, 2, 3]);
});

test('three robots complete a full scorecard including crosses, without extra rolls or duplicate categories', () => {
  let record = start({ robotCount: 3 });
  for (let category = 0; category < 13; category++) {
    assert.equal(record.public.turn.slot, '0');
    record = humanScore(record, category, record.public.updatedAt + 1);
    let steps = 0;
    while (record.public.turn && record.public.turn.slot !== '0') {
      assert.ok(++steps <= 100);
      const due = record.nextDeadlineAt;
      const next = elapse(record, at(due));
      assert.ok(next.public.version > record.public.version);
      assert.ok((next.public.turn?.rolls ?? 0) <= 3);
      assert.equal(elapse(next, at(due)), next);
      record = next;
    }
  }
  assert.equal(record.public.status, 'finished');
  assert.equal(record.nextDeadlineAt, 0);
  for (const player of record.public.players) {
    assert.equal(player.scores.length, 13);
    assert.equal(new Set(player.scores.map(score => score.category)).size, 13);
    assert.ok(player.scores.some(score => score.value === 0 && score.crossed));
  }
});
