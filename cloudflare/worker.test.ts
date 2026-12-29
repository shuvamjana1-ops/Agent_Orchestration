import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { proxyApiRequest, resolveUpstreamUrl, type Env } from './worker.ts';

function mockEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: {
      async fetch() {
        return new Response('<html>SPA</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    },
    ...overrides,
  };
}

test('resolveUpstreamUrl rejects missing, http, credentialed, and private/loopback origins', () => {
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', '').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'http://api.example.com').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://user:pass@api.example.com').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://localhost:8000').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://127.0.0.1:8000').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://169.254.169.254').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://10.0.0.5').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://192.168.1.10').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://172.16.0.9').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://100.64.0.1').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://metadata.google.internal').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://[::ffff:7f00:1]').ok, false);
  assert.equal(resolveUpstreamUrl('https://app.example.com/api/runs', 'https://[fe80::1]').ok, false);
});

test('resolveUpstreamUrl preserves path and query for public https origin', () => {
  const res = resolveUpstreamUrl(
    'https://app.example.com/api/runs?status=active',
    'https://api.example.com/',
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.url, 'https://api.example.com/api/runs?status=active');
  }
});

test('proxyApiRequest returns 503 when API_BASE_URL is unset', async () => {
  const resp = await proxyApiRequest(
    new Request('https://app.example.com/api/health/ready'),
    mockEnv({ API_BASE_URL: '' }),
  );
  assert.equal(resp.status, 503);
  const body = (await resp.json()) as { code: string };
  assert.equal(body.code, 'backend_not_configured');
  assert.equal(resp.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('proxyApiRequest rejects anonymous requests on protected routes even if API_BEARER_TOKEN is set', async () => {
  let calledUpstream = false;
  const resp = await proxyApiRequest(
    new Request('https://app.example.com/api/runs', { method: 'GET' }),
    mockEnv({
      API_BASE_URL: 'https://api.example.com',
      API_BEARER_TOKEN: 'server-secret-token',
    }),
    async () => {
      calledUpstream = true;
      return new Response('{}', { status: 200 });
    },
  );
  assert.equal(resp.status, 401);
  assert.equal(calledUpstream, false);
  assert.equal(resp.headers.get('Cache-Control'), 'no-store');
});

test('proxyApiRequest forwards caller auth and safe headers, strips set-cookie, and sets private no-store cache headers', async () => {
  let seenUrl = '';
  let seenAuth = '';
  let seenCookie = '';
  let seenIdem = '';

  const resp = await proxyApiRequest(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer caller-id-token',
        'Idempotency-Key': 'idem-123',
        Cookie: 'should-not-forward=1',
      },
      body: JSON.stringify({ task: 'hello' }),
    }),
    mockEnv({
      API_BASE_URL: 'https://api.example.com',
      API_BEARER_TOKEN: 'server-secret-token',
    }),
    async (input, init) => {
      seenUrl = String(input);
      const h = new Headers(init?.headers);
      seenAuth = h.get('authorization') ?? '';
      seenCookie = h.get('cookie') ?? '';
      seenIdem = h.get('idempotency-key') ?? '';
      return new Response(JSON.stringify({ ok: true }), {
        status: 202,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': 'upstream=dropme',
        },
      });
    },
  );

  assert.equal(resp.status, 202);
  assert.equal(seenUrl, 'https://api.example.com/api/runs');
  assert.equal(seenAuth, 'Bearer caller-id-token');
  assert.equal(seenCookie, '');
  assert.equal(seenIdem, 'idem-123');
  assert.equal(resp.headers.get('set-cookie'), null);
  assert.equal(resp.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(resp.headers.get('Vary'), 'Authorization');
  assert.equal(resp.headers.get('X-Frame-Options'), 'DENY');
});

test('default worker delegates non-API paths to ASSETS binding', async () => {
  const resp = await worker.fetch(new Request('https://app.example.com/runs'), mockEnv());
  assert.equal(resp.status, 200);
  assert.equal(await resp.text(), '<html>SPA</html>');
});
