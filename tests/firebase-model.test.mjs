import test from 'node:test';
import assert from 'node:assert/strict';
import { credentialsFor, gameData, playerData, advanceMeta } from '../firebase-model.js';

test('private links derive stable independent credentials without embedding the seed', async () => {
  const seed = 'ab'.repeat(16);
  const first = await credentialsFor(seed);
  assert.deepEqual(await credentialsFor(seed), first);
  assert.match(first.email, /^[a-f0-9]{64}@links\.invalid$/);
  assert.match(first.password, /^[a-f0-9]{64}$/);
  assert.ok(!first.email.startsWith(first.password) && !JSON.stringify(first).includes(seed));
  assert.notDeepEqual(await credentialsFor('ac'.repeat(16)), first);
});

test('RTDB numeric arrays and sparse score objects produce the same ordered round records', () => {
  const meta = { name: 'Friday', status: 'playing', round: 8, max_rounds: 13 };
  const first = { category: 11, value: 50, extra: 0 };
  const missed = { category: 5, value: 0, extra: 1 };
  const player = { name: 'A', scores: { 8: missed, 1: first } };
  const data = gameData('room', { meta, players: [player, { name: '' }] });
  assert.deepEqual(data.players.map(p => p.id), ['0', '1']);
  assert.deepEqual(data.players[0].scores, [{ round: 1, ...first }, {round: 8, ...missed}]);
  assert.deepEqual(data.players[1].scores, []);
  const avatar = 'data:image/jpeg;base64,/9j/2Q==';
  assert.equal(playerData('room', meta, '0', {...player, avatar}).player.avatar, avatar);
  const array = [];
  array[1] = first;
  array[8] = missed;
  assert.deepEqual(playerData('room', meta, '0', {name: 'A', scores: array}),
    { game: data.game, player: data.players[0] });
  assert.throws(() => gameData('missing', null), error => error.status === 404);
});

test('advancement writes the requested next state while preserving game metadata', () => {
  const base = { id: 'public', name: 'Friday', round: 1, max_rounds: 6, status: 'setup' };
  assert.deepEqual(advanceMeta(base), { name: 'Friday', round: 1, max_rounds: 6, status: 'playing' });
  assert.equal(advanceMeta({...base, status:'playing'}).round, 2);
  assert.deepEqual(advanceMeta({...base, status:'playing', round:6}),
    { name:'Friday', round:6, max_rounds:6, status:'finished' });
});
