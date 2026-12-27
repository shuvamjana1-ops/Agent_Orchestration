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

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const url = API_BASE && path.startsWith('/') ? `${API_BASE}${path}` : path;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('Could not reach the API server.', 0, 'network_error');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail ?? data;
    const message =
      (typeof detail === 'object' && detail?.message) ||
      data?.message ||
      `Request failed (${res.status})`;
    const code = (typeof detail === 'object' && detail?.code) || data?.code || null;
    throw new ApiError(String(message), res.status, code ? String(code) : null);
  }
  return data as T;
}

export const api = {
  health: () => req<{ status: string; dependencies: Record<string, { status: string; detail: string }> }>('/api/health'),
  settings: () => req<PublicSettings>('/api/settings'),
  listRuns: (status = 'all') => req<RunRecord[]>(`/api/runs?status=${encodeURIComponent(status)}`),
  getRun: (runId: string) => req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}`),
  getRunEvents: (runId: string) => req<RunEvent[]>(`/api/runs/${encodeURIComponent(runId)}/events`),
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
  cancelRun: (runId: string) => req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }),
  retryRun: (runId: string) => req<RunRecord>(`/api/runs/${encodeURIComponent(runId)}/retry`, { method: 'POST' }),
  listReviews: (state = 'all') => req<ReviewItem[]>(`/api/reviews?state=${encodeURIComponent(state)}`),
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
  listMemory: (scope = 'all', q = '') =>
    req<MemoryItem[]>(`/api/memory?scope=${encodeURIComponent(scope)}&q=${encodeURIComponent(q)}`),
  createMemory: (payload: { scope: string; category: 'episodic' | 'knowledge' | 'preference'; content: string }) =>
    req<MemoryItem>('/api/memory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id: string) => req<{ deleted: boolean }>(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearMemoryScope: (scope: string) =>
    req<{ deleted_count: number; scope: string }>(`/api/memory?scope=${encodeURIComponent(scope)}`, {
      method: 'DELETE',
    }),
  listDocuments: (scope = 'all') => req<KnowledgeDoc[]>(`/api/documents?scope=${encodeURIComponent(scope)}`),
  createDocument: (payload: { scope: string; title: string; content: string }) =>
    req<KnowledgeDoc>('/api/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
