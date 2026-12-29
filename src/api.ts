import type {
  KnowledgeDoc,
  MemoryItem,
  PublicSettings,
  ReviewAction,
  ReviewItem,
  RunEvent,
  RunRecord,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 20_000;

function humanizeStatusError(status: number, message: string, _code: string | null): string {
  if (status === 401) {
    return message || 'Request was rejected by the server. Please try again.';
  }
  if (status === 403) {
    return message || 'Permission denied. This action is not allowed.';
  }
  if (status === 409) {
    return message || 'This item changed since you loaded it. Refresh and try again.';
  }
  if (status === 429) {
    return message || 'Too many requests in a short time. Wait a minute and retry.';
  }
  if (status === 503) {
    return message || 'The service is temporarily unavailable for maintenance. Please try again shortly.';
  }
  return message || `Request failed (${status}). Please try again.`;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const GET_RETRY_DELAYS_MS = [400, 1000];

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Request cancelled.', 0, 'aborted'));
      return;
    }
    const id = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(new ApiError('Request cancelled.', 0, 'aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function reqOnce<T>(
  path: string,
  init?: RequestInit,
  options?: { signal?: AbortSignal },
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError(
      'You are offline. Reconnect to the internet and try again.',
      0,
      'offline',
    );
  }

  const url = API_BASE && path.startsWith('/') ? `${API_BASE}${path}` : path;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort('timeout'), REQUEST_TIMEOUT_MS);
  const externalSignal = options?.signal ?? init?.signal;
  const onExternalAbort = () => controller.abort('cancelled');
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timeoutId);
      throw new ApiError('Request cancelled.', 0, 'aborted');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (init?.headers) {
    const extra = new Headers(init.headers);
    extra.forEach((value, key) => {
      headers[key] = value;
    });
  }

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      signal: controller.signal,
      headers,
    });
  } catch (err) {
    if (controller.signal.aborted && controller.signal.reason === 'timeout') {
      throw new ApiError(
        'The request timed out after 20 seconds. Check your connection and retry.',
        408,
        'timeout',
      );
    }
    if (externalSignal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError('Request cancelled.', 0, 'aborted');
    }
    throw new ApiError(
      'Could not reach the API server. Check your connection and try again.',
      0,
      'network_error',
    );
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => ({})) : {};

  if (!res.ok) {
    const detail = data?.detail ?? data;
    const rawMessage =
      (typeof detail === 'object' && detail?.message) ||
      data?.message ||
      data?.error ||
      (TRANSIENT_STATUSES.has(res.status)
        ? 'The server is waking up. Please try again in a moment.'
        : `Request failed (${res.status})`);
    const code = (typeof detail === 'object' && detail?.code) || data?.code || null;
    throw new ApiError(
      humanizeStatusError(res.status, String(rawMessage), code ? String(code) : null),
      res.status,
      code ? String(code) : null,
    );
  }

  if (!isJson) {
    throw new ApiError(
      'The server is still starting up. Please try again in a moment.',
      503,
      'non_json_response',
    );
  }

  return data as T;
}

async function req<T>(
  path: string,
  init?: RequestInit,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const canRetry = method === 'GET';
  const maxRetries = canRetry ? GET_RETRY_DELAYS_MS.length : 0;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await reqOnce<T>(path, init, options);
    } catch (err) {
      lastError = err;
      const isTransient =
        err instanceof ApiError &&
        (err.code === 'network_error' ||
          err.code === 'non_json_response' ||
          TRANSIENT_STATUSES.has(err.status));
      if (!canRetry || !isTransient || attempt === maxRetries) {
        throw err;
      }
      await waitMs(GET_RETRY_DELAYS_MS[attempt], options?.signal ?? init?.signal ?? undefined);
    }
  }
  throw lastError;
}

export const api = {
  health: () =>
    req<{ status: string; dependencies: Record<string, { status: string; detail: string }> }>(
      '/api/health',
    ),
  settings: () => req<PublicSettings>('/api/settings'),
  listRuns: (status = 'all') =>
    req<RunRecord[]>(`/api/runs?status=${encodeURIComponent(status)}`),
  getRun: (runId: string) => req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}`),
  getRunEvents: (runId: string) =>
    req<RunEvent[]>(`/api/runs/${encodeURIComponent(runId)}/events`),
  createRun: (
    payload: {
      task: string;
      provider: 'gemini' | 'openai' | 'groq' | 'openrouter';
      model?: string;
      memory_enabled: boolean;
      memory_scope: string;
      simulate_tool_failure: boolean;
      request_unknown_tool: boolean;
    },
    idempotencyKey: string,
  ) =>
    req<RunRecord>('/api/runs', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),
  cancelRun: (runId: string) =>
    req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }),
  retryRun: (runId: string) =>
    req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}/retry`, { method: 'POST' }),
  listReviews: (state = 'all') =>
    req<ReviewItem[]>(`/api/reviews?state=${encodeURIComponent(state)}`),
  submitReviewDecision: (
    reviewId: string,
    payload: { action: ReviewAction; reviewer_note: string; edited_instructions?: string },
    idempotencyKey: string,
  ) =>
    req<ReviewItem>(`/api/reviews/${encodeURIComponent(reviewId)}/decision`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),
  listMemory: (scope = 'all', q = '', signal?: AbortSignal) =>
    req<MemoryItem[]>(
      `/api/memory?scope=${encodeURIComponent(scope)}&q=${encodeURIComponent(q)}`,
      undefined,
      { signal },
    ),
  createMemory: (payload: {
    scope: string;
    category: 'episodic' | 'knowledge' | 'preference';
    content: string;
  }) =>
    req<MemoryItem>('/api/memory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id: string) =>
    req<{ deleted: boolean }>(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearMemoryScope: (scope: string) =>
    req<{ deleted_count: number; scope: string }>(`/api/memory?scope=${encodeURIComponent(scope)}`, {
      method: 'DELETE',
    }),
  listDocuments: (scope = 'all') =>
    req<KnowledgeDoc[]>(`/api/documents?scope=${encodeURIComponent(scope)}`),
  createDocument: (payload: { scope: string; title: string; content: string }) =>
    req<KnowledgeDoc>('/api/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
