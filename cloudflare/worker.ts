import { handleBuiltInApi, type EdgeApiEnv } from './localApi.ts';

export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env extends EdgeApiEnv {
  ASSETS: AssetsBinding;
  /** Public HTTPS origin of the deployed Python FastAPI backend (e.g. https://api.your-domain.com). */
  API_BASE_URL?: string;
  /** Optional server-side secret set via `wrangler secret put API_BEARER_TOKEN`. Never commit a real token. */
  API_BEARER_TOKEN?: string;
}

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'idempotency-key',
  'x-request-id',
  'authorization',
];
const RESPONSE_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/health/live',
  '/api/health/ready',
  '/api/settings',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }
  const v4MappedDotted = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  const candidate = v4MappedDotted ? v4MappedDotted[1] : host;
  const ipv4 = candidate.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a >= 224) return true;
  }
  if (host.includes(':')) {
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('ff') ||
      host.startsWith('::ffff:') ||
      host.startsWith('64:ff9b:')
    ) {
      return true;
    }
  }
  return false;
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ code, message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...RESPONSE_SECURITY_HEADERS,
    },
  });
}

export function resolveUpstreamUrl(
  requestUrl: string,
  apiBaseUrl: string | undefined,
): { ok: true; url: string } | { ok: false; status: number; code: string; message: string } {
  const rawBase = (apiBaseUrl ?? '').trim();
  if (!rawBase) {
    return {
      ok: false,
      status: 503,
      code: 'backend_not_configured',
      message:
        'Cloudflare Worker is deployed, but API_BASE_URL is not configured. Set API_BASE_URL to your deployed HTTPS FastAPI backend (e.g. from deploy/render.yaml).',
    };
  }

  let base: URL;
  try {
    base = new URL(rawBase);
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'invalid_backend_url',
      message: 'Configured API_BASE_URL is not a valid URL.',
    };
  }

  if (base.protocol !== 'https:' || base.username || base.password || isPrivateOrLoopbackHost(base.hostname)) {
    return {
      ok: false,
      status: 502,
      code: 'unsafe_backend_url',
      message: 'API_BASE_URL must be a public https:// origin without embedded credentials.',
    };
  }

  const incoming = new URL(requestUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  const target = new URL(`${base.origin}${basePath}${incoming.pathname}${incoming.search}`);
  return { ok: true, url: target.toString() };
}

export async function proxyApiRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!ALLOWED_METHODS.has(request.method.toUpperCase())) {
    return jsonError(405, 'method_not_allowed', `HTTP method ${request.method} is not allowed.`);
  }

  const resolved = resolveUpstreamUrl(request.url, env.API_BASE_URL);
  if (!resolved.ok) {
    return jsonError(resolved.status, resolved.code, resolved.message);
  }

  const incomingUrl = new URL(request.url);
  const isPublicPath = PUBLIC_API_PATHS.has(incomingUrl.pathname);

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!isPublicPath && !headers.has('authorization')) {
    return jsonError(401, 'unauthorized', 'Missing Authorization bearer token.');
  }
  if (!headers.has('x-request-id')) {
    headers.set('X-Request-ID', crypto.randomUUID());
  }

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(resolved.url, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });
  } catch {
    return jsonError(502, 'backend_unreachable', 'Could not reach the configured FastAPI backend.');
  }

  const outHeaders = new Headers(upstreamResponse.headers);
  outHeaders.delete('set-cookie');
  outHeaders.set('Cache-Control', 'private, no-store');
  outHeaders.set('Vary', 'Authorization');
  for (const [k, v] of Object.entries(RESPONSE_SECURITY_HEADERS)) {
    outHeaders.set(k, v);
  }
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: outHeaders,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if ((env.API_BASE_URL ?? '').trim()) {
        return proxyApiRequest(request, env);
      }
      return handleBuiltInApi(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
