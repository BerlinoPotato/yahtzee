import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { rules } = JSON.parse(readFileSync(new URL('../firebase/database.rules.json', import.meta.url), 'utf8'));

test('Firebase root and game collections do not grant broad access', () => {
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
  for (const collection of ['games', 'hosts', 'owners', 'links']) {
    assert.ok(rules[collection], collection + ' has its own child policy');
    assert.equal(rules[collection]['.read'], undefined);
    assert.equal(rules[collection]['.write'], undefined);
  }
});
