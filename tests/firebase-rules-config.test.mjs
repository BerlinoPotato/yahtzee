import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { rules } = JSON.parse(readFileSync(new URL('../firebase/database.rules.json', import.meta.url), 'utf8'));

test('Firebase root and game collections do not grant broad access', () => {
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
  for (const collection of ['games', 'hosts', 'owners', 'links']) {
    assert.ok(rules[collection], collection + ' has its own child policy');
    assert.notEqual(rules[collection]['.read'], true);
    assert.equal(rules[collection]['.write'], undefined);
  }
});

test('Google allowlist keys use a single nonempty RTDB path segment after dot encoding', () => {
  const expression = rules.adminEmails.$key['.read'];
  const check = /auth\.token\.email\.matches\(\/(.*?)\/\)/.exec(expression);
  assert.ok(check, 'validate the email before RTDB path lookup');
  const pattern = new RegExp(check[1]);
  const excluded = [...expression.matchAll(/!auth\.token\.email\.contains\('(.)'\)/g)].map(match => match[1]);
  const accepted = email => pattern.test(email) && excluded.every(character => !email.includes(character));
  assert.ok(accepted('first.last+tag@example.test'));
  for (const forbidden of [',','#','$','[',']','/', ...Array.from({length:32}, (_, n) => String.fromCharCode(n)), '\x7f']) {
    assert.equal(accepted('a' + forbidden + 'b@example.test'), false);
  }
  assert.equal(accepted(''), false);
});
