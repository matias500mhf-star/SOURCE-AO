import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstileToken } from './turnstile.ts';

const ok = (hostname = 'comercialhmatiasps.com') =>
  new Response(JSON.stringify({ success: true, hostname }), { status: 200 });
const failed = () =>
  new Response(JSON.stringify({ success: false, hostname: 'comercialhmatiasps.com' }), { status: 200 });

test('Turnstile rejects missing secret and missing token without contacting Cloudflare', async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return ok(); };
  assert.equal(await verifyTurnstileToken('token', undefined, {}, fetchFn), false);
  assert.equal(await verifyTurnstileToken('', undefined, { TURNSTILE_SECRET_KEY: 'secret' }, fetchFn), false);
  assert.equal(calls, 0);
});

test('Turnstile requires a successful Cloudflare response and exact approved hostname', async () => {
  const env = { TURNSTILE_SECRET_KEY: 'staging-secret', TURNSTILE_ALLOWED_HOSTNAMES: 'staging.example.com,preview.example.com' };
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => failed()), false);
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => ok('evil.example.com')), false);
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => ok('STAGING.EXAMPLE.COM')), true);
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => ok('comercialhmatiasps.com')), true);
});

test('Turnstile sends token and optional remote IP to Cloudflare over HTTPS', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  const fetchFn = async (url: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedInit = init;
    return ok();
  };
  assert.equal(await verifyTurnstileToken('challenge-token', '203.0.113.10', { TURNSTILE_SECRET_KEY: 'private-secret' }, fetchFn), true);
  assert.equal(capturedUrl, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  const body = new URLSearchParams(String(capturedInit?.body));
  assert.equal(body.get('secret'), 'private-secret');
  assert.equal(body.get('response'), 'challenge-token');
  assert.equal(body.get('remoteip'), '203.0.113.10');
});

test('Turnstile fails closed on network errors and non-2xx responses', async () => {
  const env = { TURNSTILE_SECRET_KEY: 'secret' };
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => { throw new Error('network'); }), false);
  assert.equal(await verifyTurnstileToken('token', undefined, env, async () => new Response('', { status: 502 })), false);
});
