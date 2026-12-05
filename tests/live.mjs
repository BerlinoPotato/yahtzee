import assert from 'node:assert/strict';

// Local integration fixtures only. Every run uses new game IDs.
async function call(path, body, token, expected = 200) {
  const response = await fetch('http://127.0.0.1:8787' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token}) },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  assert.equal(response.status, expected, path.split('?')[0] + ' ' + (data.error || 'unexpected HTTP status'));
  return data;
}

export async function completedGame(rounds, size) {
  const game = await call('/games', { rounds, name: 'Acceptance ' + rounds }, undefined, 201);
  const advance = (round, status, expected) => call('/advance', {id:game.id, round, status}, game.secret, expected);
  const slots = [];
  for (let i = 0; i < size; i++) {
    slots.push(await call('/players', {id:game.id, name:'Player ' + (i+1)}, game.secret, 201));
  }
  const first = slots[0];
  const old = first.secret;
  first.secret = (await call('/rotate', {id:game.id, player:first.id}, game.secret)).secret;
  await call('/play', undefined, old, 403);
  await advance(1, 'setup');
  const values = [5,6,9,16,10,18,20,25,25,30,40,50,20];
  const categories = [11,0,1,2,3,4,5,6,7,8,9,10,12];
  for (let round = 1; round <= rounds; round++) {
    const category = categories[round-1];
    await advance(round, 'playing', 409);
    await Promise.all(slots.map((player, i) => call('/score', {
      round, category, value:values[category], extra:Number(rounds === 13 && i > 0 && [12,13].includes(round))
    }, player.secret)));
    await advance(round, 'playing');
  }
  const snapshot = await call('/game?id=' + game.id);
  assert.equal(snapshot.game.status, 'finished');
  assert.equal(snapshot.players.length, size);
  for (const player of snapshot.players) assert.equal(player.scores.length, rounds);
  await call('/score', {round:rounds, category:12, value:5, extra:0}, first.secret, 409);
  return {game, slots, snapshot};
}
