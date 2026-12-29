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

test('default worker serves built-in /api/health and /api/settings when API_BASE_URL is unset', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const healthResp = await worker.fetch(new Request('https://app.example.com/api/health'), env);
  assert.equal(healthResp.status, 200);
  const health = (await healthResp.json()) as { status: string };
  assert.equal(health.status, 'ok');
  assert.equal(healthResp.headers.get('X-Content-Type-Options'), 'nosniff');

  const settingsResp = await worker.fetch(new Request('https://app.example.com/api/settings'), env);
  assert.equal(settingsResp.status, 200);
  const settings = (await settingsResp.json()) as {
    auth_mode: string;
    default_provider: string;
    providers: { gemini: { configured: boolean } };
  };
  assert.equal(settings.auth_mode, 'none');
  assert.equal(settings.default_provider, 'gemini');
  assert.equal(settings.providers.gemini.configured, true);
});

test('default worker executes calculator + date task directly when API_BASE_URL is unset', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const resp = await worker.fetch(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-calc-test-1',
      },
      body: JSON.stringify({
        task: 'Calculate (240 * 15) / 4 and check today date',
        provider: 'gemini',
        memory_enabled: true,
        memory_scope: 'default',
        simulate_tool_failure: false,
        request_unknown_tool: false,
      }),
    }),
    env,
  );
  assert.equal(resp.status, 202);
  const run = (await resp.json()) as { id: string; status: string; final_result: string };
  assert.equal(run.status, 'succeeded');
  assert.match(run.final_result, /900/);

  const eventsResp = await worker.fetch(new Request(`https://app.example.com/api/runs/${run.id}/events`), env);
  assert.equal(eventsResp.status, 200);
  const events = (await eventsResp.json()) as Array<{ event_type: string }>;
  assert.ok(events.some((e) => e.event_type === 'run_succeeded'));
});

test('default worker pauses on simulated tool failure and resumes after reviewer approve', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const createResp = await worker.fetch(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-review-test-1',
      },
      body: JSON.stringify({
        task: 'Calculate 20 + 22',
        provider: 'gemini',
        memory_enabled: false,
        memory_scope: 'default',
        simulate_tool_failure: true,
        request_unknown_tool: false,
      }),
    }),
    env,
  );
  assert.equal(createResp.status, 202);
  const paused = (await createResp.json()) as { id: string; status: string; active_review_id: string };
  assert.equal(paused.status, 'waiting_for_review');
  assert.ok(paused.active_review_id);

  const decideResp = await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${paused.active_review_id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-decision-1',
      },
      body: JSON.stringify({ action: 'approve', reviewer_note: 'Continue cleanly' }),
    }),
    env,
  );
  assert.equal(decideResp.status, 200);

  const runAfter = (await (
    await worker.fetch(new Request(`https://app.example.com/api/runs/${paused.id}`), env)
  ).json()) as { status: string };
  assert.equal(runAfter.status, 'succeeded');
});

test('default worker enforces memory secret guard, CRUD, and 404 on unknown API routes', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const secretResp = await worker.fetch(
    new Request('https://app.example.com/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'default',
        category: 'knowledge',
        content: 'api_key: sk-1234567890abcdef1234567890',
      }),
    }),
    env,
  );
  assert.equal(secretResp.status, 422);

  const createResp = await worker.fetch(
    new Request('https://app.example.com/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'default',
        category: 'preference',
        content: 'Keep answers short and clear.',
      }),
    }),
    env,
  );
  assert.equal(createResp.status, 201);
  const created = (await createResp.json()) as { id: string };

  const delResp = await worker.fetch(
    new Request(`https://app.example.com/api/memory/${created.id}`, { method: 'DELETE' }),
    env,
  );
  assert.equal(delResp.status, 200);

  const unknownResp = await worker.fetch(new Request('https://app.example.com/api/unknown'), env);
  assert.equal(unknownResp.status, 404);
  const unknownBody = (await unknownResp.json()) as { code: string };
  assert.equal(unknownBody.code, 'not_found');
});

test('default worker denies url_fetch unless ALLOW_WORKER_URL_FETCH is explicitly true', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const resp = await worker.fetch(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-urlfetch-disabled-1',
      },
      body: JSON.stringify({
        task: 'Fetch https://example.com/data.txt',
        provider: 'gemini',
        memory_enabled: false,
        memory_scope: 'default',
      }),
    }),
    env,
  );
  assert.equal(resp.status, 202);
  const run = (await resp.json()) as {
    status: string;
    tool_invocations: Array<{ tool_name: string; status: string; error_code: string | null }>;
  };
  assert.equal(run.status, 'waiting_for_review');
  const fetchInv = run.tool_invocations.find((t) => t.tool_name === 'url_fetch');
  assert.ok(fetchInv);
  assert.equal(fetchInv.status, 'denied');
  assert.equal(fetchInv.error_code, 'url_fetch_disabled');
});

test('default worker returns 409 when Idempotency-Key is reused with a different review action', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const createResp = await worker.fetch(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-idem-conflict-run-1',
      },
      body: JSON.stringify({
        task: 'Calculate 1 + 1',
        provider: 'gemini',
        memory_enabled: false,
        memory_scope: 'default',
        simulate_tool_failure: true,
      }),
    }),
    env,
  );
  const paused = (await createResp.json()) as { active_review_id: string };
  assert.ok(paused.active_review_id);

  const first = await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${paused.active_review_id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-idem-key-shared',
      },
      body: JSON.stringify({ action: 'approve', reviewer_note: 'ok' }),
    }),
    env,
  );
  assert.equal(first.status, 200);

  const sameReplay = await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${paused.active_review_id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-idem-key-shared',
      },
      body: JSON.stringify({ action: 'approve', reviewer_note: 'ok' }),
    }),
    env,
  );
  assert.equal(sameReplay.status, 200);

  const mismatchReplay = await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${paused.active_review_id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-idem-key-shared',
      },
      body: JSON.stringify({ action: 'reject', reviewer_note: 'changed mind' }),
    }),
    env,
  );
  assert.equal(mismatchReplay.status, 409);
  const mismatchBody = (await mismatchReplay.json()) as { code: string };
  assert.equal(mismatchBody.code, 'idempotency_conflict');
});

test('default worker rejects retries past max_step_retries budget with 409', async () => {
  const env = mockEnv({ API_BASE_URL: '' });
  const createResp = await worker.fetch(
    new Request('https://app.example.com/api/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-retry-budget-run-1',
      },
      body: JSON.stringify({
        task: 'Test unknown tool policy',
        provider: 'gemini',
        memory_enabled: false,
        memory_scope: 'default',
        request_unknown_tool: true,
      }),
    }),
    env,
  );
  const paused = (await createResp.json()) as { id: string; active_review_id: string };
  const rejectResp = await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${paused.active_review_id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', reviewer_note: 'stop' }),
    }),
    env,
  );
  assert.equal(rejectResp.status, 200);

  // Run has max_step_retries = 2 by default.
  const retry1 = await worker.fetch(new Request(`https://app.example.com/api/runs/${paused.id}/retry`, { method: 'POST' }), env);
  assert.equal(retry1.status, 200);
  const r1Body = (await retry1.json()) as { active_review_id: string; retry_count: number };
  assert.equal(r1Body.retry_count, 1);

  await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${r1Body.active_review_id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', reviewer_note: 'stop again' }),
    }),
    env,
  );

  const retry2 = await worker.fetch(new Request(`https://app.example.com/api/runs/${paused.id}/retry`, { method: 'POST' }), env);
  assert.equal(retry2.status, 200);
  const r2Body = (await retry2.json()) as { active_review_id: string; retry_count: number };
  assert.equal(r2Body.retry_count, 2);

  await worker.fetch(
    new Request(`https://app.example.com/api/reviews/${r2Body.active_review_id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', reviewer_note: 'final stop' }),
    }),
    env,
  );

  const retry3 = await worker.fetch(new Request(`https://app.example.com/api/runs/${paused.id}/retry`, { method: 'POST' }), env);
  assert.equal(retry3.status, 409);
  const r3Body = (await retry3.json()) as { code: string };
  assert.equal(r3Body.code, 'retry_budget_exhausted');
});


