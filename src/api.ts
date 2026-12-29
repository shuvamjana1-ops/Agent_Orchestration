import { auth } from './lib/firebase';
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

let onSessionExpiredCallback: (() => void) | null = null;
export function setSessionExpiredHandler(cb: (() => void) | null): void {
  onSessionExpiredCallback = cb;
}

const PUBLIC_PATHS = new Set(['/api/health', '/api/health/live', '/api/health/ready', '/api/settings']);

async function getAuthHeaders(path: string): Promise<Record<string, string>> {
  if (PUBLIC_PATHS.has(path.split('?')[0])) {
    return {};
  }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    onSessionExpiredCallback?.();
    throw new ApiError(
      'Your session is missing or expired. Please sign in with Google to continue.',
      401,
      'session_expired',
    );
  }
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

function humanizeStatusError(status: number, message: string, code: string | null): string {
  if (status === 401 || code === 'session_expired') {
    return message || 'Your session expired. Sign in again to continue.';
  }
  if (status === 403) {
    return message || 'Permission denied. Your account cannot perform this action.';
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

async function req<T>(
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
  const authHeaders = await getAuthHeaders(path);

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

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...authHeaders,
        ...(init?.headers ?? {}),
      },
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

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail ?? data;
    const rawMessage =
      (typeof detail === 'object' && detail?.message) ||
      data?.message ||
      data?.error ||
      `Request failed (${res.status})`;
    const code = (typeof detail === 'object' && detail?.code) || data?.code || null;
    if (res.status === 401 && !PUBLIC_PATHS.has(path.split('?')[0])) {
      onSessionExpiredCallback?.();
    }
    throw new ApiError(
      humanizeStatusError(res.status, String(rawMessage), code ? String(code) : null),
      res.status,
      code ? String(code) : null,
    );
  }
  return data as T;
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
