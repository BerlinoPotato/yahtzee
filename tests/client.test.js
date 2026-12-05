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
  for (const malformed of ['#main/' + id + '/' + secret, '#play/', '#admin/' + id + '/', '#other', '#main/%2F']) {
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

test('issued player links stay in memory and are cleared on admin sign-out', () => {
  const removed = [];
  const host = gameLibrary({removeItem:key=>removed.push(key)});
  assert.deepEqual(removed, ['yahtzee.live.recent']);
  host.playerLink(id,playerId,playerSecret);
  assert.equal(host.playerLink(id,playerId),playerSecret);
  assert.equal(gameLibrary().playerLink(id,playerId),'');
  host.clear();
  assert.equal(host.playerLink(id,playerId),'');
});

test('unavailable storage leaves private sharing usable for the signed-in session', () => {
  const host = gameLibrary({removeItem() { throw Error('Storage disabled'); }});
  host.playerLink(id,playerId,playerSecret);
  assert.equal(host.playerLink(id,playerId),playerSecret);
  host.playerLink(id,playerId,'');
  assert.equal(host.playerLink(id,playerId),'');
});
test('one-tap scoring is off for a fresh browser and follows its saved preference', async () => {
  const {getOneTapScoring,setOneTapScoring,scorePreferenceControl} = await import('../client-state.js');
  const values = new Map();
  const storage = {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  assert.equal(getOneTapScoring(storage),false);
  setOneTapScoring(true,storage);
  assert.equal(getOneTapScoring(storage),true);
  assert.match(scorePreferenceControl(storage),/data-one-tap-scoring checked/);
  setOneTapScoring(false,storage);
  assert.equal(getOneTapScoring(storage),false);
});
