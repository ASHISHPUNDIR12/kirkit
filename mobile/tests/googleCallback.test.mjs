import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectSystemPath } from '../src/app/+native-intent.ts';
import { googleReturnUri } from '../src/auth/googleCallbackLink.ts';

test('Expo Go callbacks return to the dev server even if Linking generates the installed app scheme', () => {
  assert.equal(googleReturnUri('gully-cricket://auth-callback', '192.168.1.2:8081'), 'exp://192.168.1.2:8081/--/auth-callback');
  assert.equal(googleReturnUri('gully-cricket://auth-callback', 'example.test', 'exps://example.test'), 'exps://example.test/--/auth-callback');
  assert.equal(googleReturnUri('exp://192.168.1.2:8081/--/auth-callback', '192.168.1.2:8081'), 'exp://192.168.1.2:8081/--/auth-callback');
  assert.equal(googleReturnUri('gully-cricket://auth-callback'), 'gully-cricket:///auth-callback');
  assert.equal(googleReturnUri('https://example.test/auth-callback'), 'https://example.test/auth-callback');
});

test('Google callbacks resolve to the registered screen with their query intact', () => {
  const query = '?proof=' + 'a'.repeat(64);
  for (const initial of [true, false]) {
    for (const base of ['gully-cricket://auth-callback', 'gully-cricket:///auth-callback', 'exp://192.168.1.2:8081/--/auth-callback', 'exps://example.test/--/auth-callback', '/auth-callback', 'auth-callback']) {
      assert.equal(redirectSystemPath({ path: base + query, initial }), '/auth-callback' + query);
      assert.equal(redirectSystemPath({ path: base + '?error=cancelled', initial }), '/auth-callback?error=cancelled');
    }
    for (const path of ['/matches/123', 'gully-cricket://teams', 'https://example.test/auth-callback', 'exp://example.test/--/matches/123']) {
      assert.equal(redirectSystemPath({ path, initial }), path);
    }
  }
});
