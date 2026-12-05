import test from 'node:test';
import assert from 'node:assert/strict';
import {lineSignInHandoff, loginView} from '../views.js';

test('mobile LINE opens the same room in the external browser before Google sign-in', () => {
  const href = 'https://example.org/yahtzee/#solo/abc';
  const ua = 'Mozilla/5.0 (iPhone) Mobile/15E148 Line/14.9';
  const url = lineSignInHandoff(ua,href);
  assert.equal(url, 'https://example.org/yahtzee/?openExternalBrowser=1#solo/abc');
  const html = loginView('signed-out','',false,true,true,url);
  assert.match(html,/Open in browser/);
  assert.doesNotMatch(html,/data-auth="login"/);
  assert.equal(lineSignInHandoff('Mozilla/5.0 (iPhone) Safari/604.1',href),null);
  assert.match(loginView('signed-out','',false,true,true),/data-auth="login"/);
});
