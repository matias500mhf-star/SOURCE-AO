import test from 'node:test';
import assert from 'node:assert/strict';
import {
  constantTimeEqual,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  isAllowedOrigin,
  parseCookie,
  verifyPassword,
} from './security.ts';

test('password hashes are salted and verify only the original password', () => {
  const first = hashPassword('A-strong-password-2026!');
  const second = hashPassword('A-strong-password-2026!');
  assert.notEqual(first, second);
  assert.equal(verifyPassword('A-strong-password-2026!', first), true);
  assert.equal(verifyPassword('wrong-password', first), false);
  assert.equal(verifyPassword('admin123', 'argon2_hashed_matias_secure_2026'), false);
});

test('password policy rejects short and oversized passwords', () => {
  assert.throws(() => hashPassword('short'));
  assert.throws(() => hashPassword('x'.repeat(257)));
});

test('session tokens are opaque, random and stored as digests', () => {
  const a = createSessionToken();
  const b = createSessionToken();
  assert.equal(a.length >= 40, true);
  assert.notEqual(a, b);
  assert.notEqual(hashSessionToken(a), a);
});

test('cookie parser handles multiple cookies and malformed encoding', () => {
  assert.equal(parseCookie('theme=dark; sourceao_session=abc%2F123', 'sourceao_session'), 'abc/123');
  assert.equal(parseCookie('theme=dark', 'sourceao_session'), undefined);
  assert.equal(parseCookie('sourceao_session=%E0%A4%A', 'sourceao_session'), undefined);
});

test('origin allowlist requires exact origins, not suffix or wildcard matches', () => {
  const allowed = ['https://comercialhmatiasps.com'];
  assert.equal(isAllowedOrigin('https://comercialhmatiasps.com', allowed), true);
  assert.equal(isAllowedOrigin('https://evil.com/comercialhmatiasps.com', allowed), false);
  assert.equal(isAllowedOrigin('https://comercialhmatiasps.com.evil.test', allowed), false);
  assert.equal(isAllowedOrigin('https://comercialhmatiasps.com/path', allowed), false);
});

test('bootstrap secrets compare consistently without direct string comparison', () => {
  assert.equal(constantTimeEqual('secret-value', 'secret-value'), true);
  assert.equal(constantTimeEqual('secret-value', 'other-value'), false);
});


test('production refuses volatile in-memory sessions when Redis credentials are missing', async () => {
  const { createSessionStore } = await import('./sessionStore.ts');
  assert.throws(() => createSessionStore({ NODE_ENV: 'production' }), /Persistent sessions are required/);
});

test('development may use the isolated in-memory session adapter', async () => {
  const { createSessionStore } = await import('./sessionStore.ts');
  const store = createSessionStore({ NODE_ENV: 'test' });
  const session = { userId: 'admin-test', expiresAt: Date.now() + 60_000 };
  await store.set('session:test', session, 60);
  assert.deepEqual(await store.get('session:test'), session);
  await store.delete('session:test');
  assert.equal(await store.get('session:test'), undefined);
});
