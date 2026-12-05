import assert from 'node:assert/strict';
import test from 'node:test';
import { publicWebConfig, readConsoleConfig } from '../scripts/pages-config.js';

const example = { projectId:'yahtzee-demo', apiKey:'AIza' + 'a'.repeat(35),
  authDomain:'yahtzee-demo.firebaseapp.com', appId:'1:100:web:abc',
  databaseURL:'https://yahtzee-demo-default-rtdb.asia-southeast1.firebasedatabase.app' };

test('Pages emits only the public web SDK fields', () => {
  assert.deepEqual(publicWebConfig({...example, storageBucket:'unused', messagingSenderId:'100'}),example);
});
test('accepts a Firebase console web snippet without executing JavaScript', () => {
  const object = JSON.stringify(example).replace(/"([a-zA-Z]+)":/g,'$1: ');
  assert.deepEqual(readConsoleConfig('const firebaseConfig = ' + object + ';'),example);
  assert.deepEqual(readConsoleConfig(JSON.stringify(example)),example);
  assert.throws(() => readConsoleConfig('const firebaseConfig = {apiKey: callCode()};'));
});
test('rejects incomplete settings, unexpected origins and private key material', () => {
  for (const unsafe of [{...example, private_key:'sample'}, {...example, access_token:'sample'},
    {...example, databaseURL:'https://wrong.example'}, {...example, apiKey:''},
    {...example, authDomain:'wrong.example'}, {...example,databaseURL:example.databaseURL + '/?auth=x'}]) {
    assert.throws(() => publicWebConfig(unsafe));
  }
});
import { onlineEndpoint } from '../scripts/pages-config.js';

test('production Online is opt-in through a public HTTPS endpoint', () => {
  assert.equal(onlineEndpoint(''), '');
  assert.equal(onlineEndpoint('https://games.example.org/'), 'https://games.example.org');
  for (const input of ['http://example.org','https://example-user@example.org','https://example.org/?token=abc','https://example.org/#private']) {
    assert.throws(() => onlineEndpoint(input));
  }
});
