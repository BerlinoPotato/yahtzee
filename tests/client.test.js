import assert from 'node:assert/strict';
import test from 'node:test';
import { readRoute, scoreRequest, reconcileScore, gameLibrary } from '../client-state.js';

const id = '0123456789abcdef0123456789abcdef';
const secret = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const playerId = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const playerSecret = 'cccccccccccccccccccccccccccccccc';
const active = { game: { status: 'playing', round: 2 }, player: { scores: [
  { round: 1, category: 11, value: 50, extra: 0 }
] } };

test('hash parser accepts exactly the three game link shapes and an empty home', () => {
  assert.deepEqual(readRoute('#'), { kind: 'home' });
  assert.deepEqual(readRoute('#main/' + id), { kind: 'main', id });
  assert.deepEqual(readRoute('#admin/' + id + '/' + secret), { kind: 'admin', id, secret });
  assert.deepEqual(readRoute('#play/' + secret), { kind: 'play', secret });
  for (const malformed of ['#main/' + id + '/' + secret, '#play/', '#admin/' + id, '#other', '#main/%2F']) {
    assert.deepEqual(readRoute(malformed), { kind: 'invalid' });
  }
});

test('a draft keeps an explicit zero distinct from an empty field and a prior Yahtzee unlocks an extra', () => {
  assert.deepEqual(scoreRequest(active, { category: 0, value: '0', extra: true }),
    { round: 2, category: 0, value: 0, extra: 1 });
  assert.throws(() => scoreRequest(active, { category: '', value: '0' }));
  assert.throws(() => scoreRequest(active, { category: 0, value: '' }));
  for (const [category, value] of [[1, '3'], [0, '6'], [8, '24'], [12, '4'], [6, '31'], [2, '-3'], [0, '1.5']]) {
    assert.throws(() => scoreRequest(active, { category, value }));
  }
  for (const [category, value] of [[1, '10'], [7, '30'], [8, '25'], [9, '30'], [10, '40'], [12, '0']]) {
    assert.equal(scoreRequest(active, { category, value }).value, Number(value));
  }
});

test('a locked round/category, closed game or ineligible bonus cannot generate a score request', () => {
  const draft = { category: 0, value: '1', extra: false };
  assert.throws(() => scoreRequest(active, { ...draft, category: 11 }));
  assert.throws(() => scoreRequest({ ...active, game: { ...active.game, round: 1 } }, draft));
  assert.throws(() => scoreRequest({ ...active, game: { ...active.game, status: 'finished' } }, draft));
  assert.throws(() => scoreRequest({ ...active, player: { scores: [] } }, { ...draft, extra: true }));
});

test('an ambiguous submission requires an independently fetched matching score including the bonus', () => {
  const request = { round: 2, category: 1, value: 6, extra: 1 };
  assert.equal(reconcileScore(active, request), 'absent');
  for (const [record, result] of [[{ ...request }, 'confirmed'], [{ ...request, extra: 0 }, 'different']]) {
    const fresh = { ...active, player: { scores: [...active.player.scores, record] } };
    assert.equal(reconcileScore(fresh, request), result);
  }
});

test('only public game history survives reload, while the open host page can share its issued links', () => {
  const items = new Map();
  const storage = { getItem: key => items.get(key) || null, setItem: (key, value) => items.set(key, value) };
  const host = gameLibrary(storage);
  host.visit(id, 'Friday', secret);
  host.playerLink(id, secret, playerId, playerSecret);
  assert.equal(host.adminLink(id), secret);
  assert.equal(host.playerLink(id, secret, playerId), playerSecret);
  assert.equal(host.playerLink(id, playerSecret, playerId), '');
  const stored = JSON.stringify([...items]);
  assert.ok(!stored.includes(secret) && !stored.includes(playerSecret));
  const reopened = gameLibrary(storage);
  reopened.visit(id, 'Friday');
  assert.deepEqual(reopened.recent(), [{ id, name: 'Friday', admin: false }]);
  assert.equal(reopened.adminLink(id), '');
  reopened.visit(id, 'Friday', secret);
  assert.equal(reopened.playerLink(id, secret, playerId), '');
  host.playerLink(id, secret, playerId, '');
  assert.equal(host.playerLink(id, secret, playerId), '');
});

test('unavailable local storage leaves a newly issued link usable in the open tab', () => {
  const denied = () => { throw new Error('Storage disabled'); };
  const host = gameLibrary({ getItem: denied, setItem: denied });
  host.visit(id, 'Private game', secret);
  host.playerLink(id, secret, playerId, playerSecret);
  assert.equal(host.playerLink(id, secret, playerId), playerSecret);
  assert.equal(host.adminLink(id), secret);
  assert.equal(host.persistent, false);
});

test('a quota error keeps the open host’s private links and updated public history usable', () => {
  const items = new Map();
  const storage = { getItem: key => items.get(key) || null, setItem: (key, value) => items.set(key, value) };
  const host = gameLibrary(storage);
  host.visit(id, 'Friday', secret);
  host.playerLink(id, secret, playerId, playerSecret);
  storage.setItem = () => { throw new Error('Quota exceeded'); };
  host.visit(id, 'Saturday');
  assert.equal(host.adminLink(id), secret);
  assert.equal(host.playerLink(id, secret, playerId), playerSecret);
  assert.deepEqual(host.recent(), [{ id, name: 'Saturday', admin: true }]);
});
