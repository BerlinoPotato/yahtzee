import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { credentialsFor } from '../firebase-model.js';

export const databaseOrigin = 'http://127.0.0.1:9000';
const authOrigin = 'http://127.0.0.1:9099';
const namespace = 'demo-yahtzee-default-rtdb';
const capability = () => randomBytes(16).toString('hex');

// Use the Auth emulator's simulated Google provider, never a live Google account.
export async function adminIdentity(email = 'host-' + capability() + '@example.test', approved = true) {
  const claims = {sub:email, email, email_verified:true, aud:'demo-yahtzee', iss:'https://accounts.google.com'};
  const credential = [ {alg:'none',typ:'JWT'}, claims ].map(part =>
    Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.';
  const response = await fetch(authOrigin + '/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-yahtzee', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
      requestUri:'http://localhost', returnSecureToken:true,
      postBody:new URLSearchParams({providerId:'google.com',id_token:credential}).toString()
    })
  });
  const result = await response.json();
  assert.equal(response.status,200,'emulator Google authentication: ' + (result.error?.message || 'OK'));
  if (approved) {
    const entry = '/adminEmails/' + encodeURIComponent(email.toLowerCase().replaceAll('.',','));
    const saved = await fetch(databaseOrigin + entry + '.json?ns=' + namespace, {
      method:'PUT',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:'true'
    });
    assert.equal(saved.status,200,'allowlisted emulator fixture');
  }
  return {id:result.localId,token:result.idToken,email};
}

export async function identity(secret = capability(), method = 'signUp') {
  const url = authOrigin + '/identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=demo-yahtzee';
  const body = { ...await credentialsFor(secret), returnSecureToken: true };
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  assert.ok(response.ok, 'Auth emulator ' + method + ' returned ' + response.status + ' (' + (result.error?.message ?? '') + ')');
  return { id: result.localId, token: result.idToken, secret };
}

export async function loginAdmin(page, account) {
  const { email } = account || await adminIdentity();
  assert.equal(new URL(page.url()).hostname, '127.0.0.1');
  await page.locator('[name="emulatorEmail"]').fill(email);
  await page.locator('[data-auth="login"]').click();
}

export async function database(path, { method = 'GET', body, account, denied = false } = {}) {
  const url = new URL(path + '.json', databaseOrigin);
  url.searchParams.set('ns', namespace);
  if (account) url.searchParams.set('auth', account.token);
  const response = await fetch(url, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (denied) {
    assert.ok([401, 403].includes(response.status), 'RTDB denied ' + method + ' on ' + path + ' (' + response.status + ')');
    return null;
  }
  const data = await response.json();
  assert.ok(response.ok, 'RTDB ' + method + ' on ' + path + ' returned ' + response.status + ' (' + (data?.error ?? '') + ')');
  return data;
}

let reader;
export async function readGame(id) {
  reader ??= adminIdentity();
  return database('/games/' + id, {account:await reader});
}

export async function readPlayerCapability(secret, denied = false) {
  const player = await identity(secret, 'signInWithPassword');
  return database('/links/' + player.id, { account: player, denied });
}

export async function rotateAsHost(id, slot, account) {
  const replacement = await identity();
  await database('/', {
    method: 'PATCH', account,
    body: {
      ['owners/' + id + '/' + slot]: replacement.id,
      ['links/' + replacement.id]: { game: id, slot },
    },
  });
  return replacement;
}

// Only seed the original setup metadata for games predating ruleset versioning.
export async function seedLegacyRoom(id, uid, meta) {
  const response = await fetch('http://127.0.0.1:9000/.json?ns=demo-yahtzee-default-rtdb', {
    method:'PATCH', headers:{'Content-Type':'application/json',Authorization:'Bearer owner'},
    body:JSON.stringify({['hosts/'+id]:uid,['games/'+id+'/meta']:meta})
  });
  assert.equal(response.status,200,'legacy setup fixture in local emulator');
}

// Every fixture uses new game IDs and ordinary Auth emulator identities under the deployed rules.
export async function completedGame(rounds, size) {
  const host = await adminIdentity();
  const game = { id: capability(), secret: capability() };
  const meta = { name: 'Acceptance ' + rounds, max_rounds: rounds, round: 1, status: 'setup' };
  const gamePath = '/games/' + game.id;
  const metaPath = gamePath + '/meta';
  await seedLegacyRoom(game.id,host.id,meta);
  const slots = [];
  for (let i = 0; i < size; i++) {
    const slot = String(i);
    const player = await identity();
    await database('/', {
      method: 'PATCH', account: host,
      body: {
        [gamePath.slice(1) + '/players/' + slot + '/name']: 'Player ' + (i + 1),
        ['owners/' + game.id + '/' + slot]: player.id,
        ['links/' + player.id]: { game: game.id, slot },
      },
    });
    slots.push({ ...player, slot });
  }
  const original = slots[0];
  slots[0] = { ...await rotateAsHost(game.id, original.slot, host), slot: original.slot };
  await database('/links/' + original.id, { account: original, denied: true });
  const scorePath = (player, round) => gamePath + '/players/' + player.slot + '/scores/' + round;
  const writeScore = (player, round, body, denied = false) => database(scorePath(player, round), {
    method: 'PUT', account: player, body, denied,
  });
  await writeScore(slots[0], 1, { category: 11, value: 50, extra: 0 }, true);
  await database(metaPath, { method: 'PUT', account: host, body: { ...meta, status: 'playing' } });
  const values = [5, 6, 9, 16, 10, 18, 20, 25, 25, 30, 40, 50, 20];
  const categories = [11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
  for (let round = 1; round <= rounds; round++) {
    const category = categories[round - 1];
    const next = {
      ...meta,
      status: round === rounds ? 'finished' : 'playing',
      round: Math.min(round + 1, rounds),
    };
    await database(metaPath, { method: 'PUT', account: host, body: next, denied: true });
    await Promise.all(slots.map((player, i) => writeScore(player, round, {
      category,
      value: values[category],
      extra: Number(rounds === 13 && i > 0 && [12, 13].includes(round)),
    })));
    await database(metaPath, { method: 'PUT', account: host, body: next });
  }
  const snapshot = await readGame(game.id);
  assert.equal(snapshot.meta.status, 'finished');
  assert.equal(Object.values(snapshot.players).length, size);
  const expectedRounds = Array.from({ length: rounds }, (_, index) => String(index + 1));
  for (const player of Object.values(snapshot.players)) {
    const actualRounds = Object.keys(player.scores).filter(round => player.scores[round]);
    assert.deepEqual(actualRounds, expectedRounds);
  }
  await writeScore(slots[0], rounds, { category: 12, value: 5, extra: 0 }, true);
  return { game, slots, snapshot };
}
