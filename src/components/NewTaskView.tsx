import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api';
import { RectangleButtons } from '../shaders/neuform-isolated/GenerateButton';
import type { PublicSettings, RunRecord } from '../types';
import { ErrorNotice } from './StatusBadge';

type ProviderChoice = 'gemini' | 'openai' | 'groq' | 'openrouter';

interface SubmitError {
  message: string;
  recovery?: string;
}

function getSubmitRecoveryHint(err: ApiError): string {
  const code = err.code ?? '';
  if (code === 'invalid_scope' || err.status === 400) {
    return "Use 1–64 lowercase letters, numbers, '-' or '_', and select an allowlisted model.";
  }
  if (code === 'provider_not_configured' || err.status === 422) {
    return 'Set GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in your server environment, or switch to an available provider.';
  }
  if (err.status === 403) {
    return 'Remove shell execution, arbitrary code, or external side-effect requests and submit a bounded read-only or analysis task.';
  }
  if (code === 'offline') {
    return 'Reconnect to the internet and submit again. Your draft is preserved.';
  }
  if (code === 'timeout' || err.status === 408) {
    return 'The request took too long to finish. Check your connection and retry.';
  }
  if (code === 'session_expired' || err.status === 401) {
    return 'Your sign-in session expired or could not be verified. Sign in with Google again to continue.';
  }
  if (err.status === 409) {
    return 'This run conflicted with an existing state update. Refresh the Runs list and try again.';
  }
  if (err.status === 429) {
    return 'Too many runs were submitted in a short window. Wait a minute before trying again.';
  }
  if (err.status === 503) {
    return 'The service is temporarily unavailable for maintenance. Please try again in a few moments.';
  }
  if (
    code === 'backend_not_configured' ||
    code === 'invalid_backend_url' ||
    code === 'unsafe_backend_url' ||
    code === 'backend_unreachable' ||
    err.status === 404 ||
    err.status === 405 ||
    err.status === 502
  ) {
    return 'Ensure the backend API is running and API_BASE_URL (or VITE_API_BASE_URL on static hosts like Vercel or Cloudflare Pages) points to it.';
  }
  return 'Check your connection and server availability, then try again.';
}

export function NewTaskView({
  settings,
  onRunCreated,
}: {
  settings: PublicSettings | null;
  onRunCreated: (run: RunRecord) => void;
}) {
  const [task, setTask] = useState('');
  const [provider, setProvider] = useState<ProviderChoice>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [providerInitialized, setProviderInitialized] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memoryScope, setMemoryScope] = useState('default');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [requestUnknownTool, setRequestUnknownTool] = useState(false);
  const [showTesting, setShowTesting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<SubmitError | null>(null);

  useEffect(() => {
    if (!providerInitialized && settings) {
      if (settings.providers?.gemini?.configured) {
        setProvider('gemini');
        setSelectedModel(settings.providers.gemini.default_model);
      } else if (settings.providers?.groq?.configured) {
        setProvider('groq');
        setSelectedModel(settings.providers.groq.default_model);
      } else if (settings.providers?.openrouter?.configured) {
        setProvider('openrouter');
        setSelectedModel(settings.providers.openrouter.default_model);
      } else if (settings.providers?.openai?.configured) {
        setProvider('openai');
        setSelectedModel(settings.providers.openai.default_model);
      }
      setProviderInitialized(true);
    }
  }, [settings, providerInitialized]);

  useEffect(() => {
    if (!task.trim()) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [task]);

  const selectedProvider = settings?.providers?.[provider];
  const providerModels = selectedProvider?.models ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!task.trim()) {
      setError({ message: 'Please enter a task description before submitting.' });
      return;
    }
    setSubmitting(true);
    try {
      const run = await api.createRun(
        {
          task: task.trim(),
          provider,
          model: selectedModel || selectedProvider?.default_model || undefined,
          memory_enabled: memoryEnabled,
          memory_scope: memoryScope.trim() || 'default',
          simulate_tool_failure: simulateFailure,
          request_unknown_tool: requestUnknownTool,
        },
        crypto.randomUUID(),
      );
      setTask('');
      onRunCreated(run);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          message: err.message,
          recovery: getSubmitRecoveryHint(err),
        });
      } else {
        setError({
          message: 'Failed to create run.',
          recovery: 'Check your connection and server availability, then try again.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1.5">
        <Heading level={1} className="text-2xl font-semibold tracking-tight text-[#FFF3C2]">
          New task
        </Heading>
        <Text color="secondary" className="block text-sm text-[#F5D76A]">
          Submit a bounded task to the supervisor. External side-effecting actions remain disabled; failing or policy-blocked steps pause for human review.
        </Text>
      </header>

      <Card
        padding={6}
        className="rounded-xl border border-[#7A5200] bg-[#4A3200]"
      >
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {error && <ErrorNotice message={error.message} recovery={error.recovery} />}

          <div>
            <label htmlFor="task-input" className="block text-sm font-medium text-[#FFF3C2]">
              Task description
            </label>
            <textarea
              id="task-input"
              rows={5}
              value={task}
              onChange={(e) => {
                setTask(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Calculate (145 * 18) / 3 and summarize capacity estimate notes."
              aria-describedby="task-input-hint"
              className="mt-1.5 w-full rounded-lg border border-[#7A5200] bg-[#2B1D00] px-3.5 py-2.5 text-sm text-[#FFF3C2] placeholder:text-[#F5D76A]/50 focus:border-[#F5D76A] focus:outline-none"
            />
            <p id="task-input-hint" className="mt-1.5 text-xs text-[#F5D76A]/85">
              Quick examples:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {[
                'Calculate (240 * 15) / 4 and check today date',
                'Search safety checklist notes and count words',
                'Inspect JSON: {"service":"orchestrator","runs":42,"healthy":true}',
                'Summarize CSV:\nregion,runs,errors\nus-east,120,2\neu-west,85,0',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setTask(sample);
                    if (error) setError(null);
                  }}
                  className="min-h-[32px] rounded-md border border-[#7A5200] bg-[#2B1D00] px-3 py-1.5 text-left text-xs text-[#F5D76A] transition-colors hover:border-[#F5D76A] hover:bg-[#7A5200]/35"
                >
                  {sample.split('\n')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="provider-select" className="text-sm font-medium text-[#FFF3C2]">
                  Provider adapter
                </label>
                {selectedProvider && (
                  <Badge
                    variant={selectedProvider.configured ? 'green' : 'yellow'}
                    label={selectedProvider.configured ? 'Available' : 'Not configured'}
                    icon={
                      <StatusDot
                        variant={selectedProvider.configured ? 'success' : 'warning'}
                        label={selectedProvider.configured ? 'Available' : 'Not configured'}
                      />
                    }
                  />
                )}
              </div>
              <select
                id="provider-select"
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as ProviderChoice;
                  setProvider(next);
                  setSelectedModel(settings?.providers?.[next]?.default_model ?? '');
                  if (error) setError(null);
                }}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#7A5200] bg-[#2B1D00] px-3 text-sm text-[#FFF3C2] focus:border-[#F5D76A] focus:outline-none"
              >
                <option value="gemini">
                  Gemini ({settings?.providers?.gemini?.default_model ?? 'gemini-helium'})
                </option>
                <option value="openai">
                  OpenAI ({settings?.providers?.openai?.default_model ?? 'gpt-4o-mini'})
                </option>
                <option value="groq">
                  Groq ({settings?.providers?.groq?.default_model ?? 'openai/gpt-oss-120b'})
                </option>
                <option value="openrouter">
                  OpenRouter ({settings?.providers?.openrouter?.default_model ?? 'openrouter/free'})
                </option>
              </select>
              {providerModels.length > 1 && (
                <div className="mt-2">
                  <label htmlFor="model-select" className="block text-xs font-medium text-[#F5D76A]">
                    {provider === 'groq' ? 'Groq model' : provider === 'openrouter' ? 'OpenRouter model' : 'Model'}
                  </label>
                  <select
                    id="model-select"
                    value={selectedModel || selectedProvider?.default_model || providerModels[0]}
                    onChange={(e) => {
                      setSelectedModel(e.target.value);
                      if (error) setError(null);
                    }}
                    className="mt-1 h-9 w-full rounded-lg border border-[#7A5200] bg-[#2B1D00] px-2.5 font-mono text-xs text-[#FFF3C2] focus:border-[#F5D76A] focus:outline-none"
                  >
                    {providerModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {selectedProvider && !selectedProvider.configured && (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[#F5D76A]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{selectedProvider.reason}</span>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="memory-scope" className="flex h-5 items-center text-sm font-medium text-[#FFF3C2]">
                Memory scope
              </label>
              <input
                id="memory-scope"
                type="text"
                value={memoryScope}
                onChange={(e) => {
                  setMemoryScope(e.target.value);
                  if (error) setError(null);
                }}
                disabled={!memoryEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#7A5200] bg-[#2B1D00] px-3 font-mono text-sm text-[#FFF3C2] disabled:opacity-45 focus:border-[#F5D76A] focus:outline-none"
              />
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-[#F5D76A]">
                <input
                  type="checkbox"
                  checked={memoryEnabled}
                  onChange={(e) => setMemoryEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#7A5200] accent-[#B78400]"
                />
                <span>Enable scoped long-term memory for this run</span>
              </label>
            </div>
          </div>

          <div className="border-t border-[#7A5200]/70 pt-3">
            <button
              type="button"
              aria-expanded={showTesting}
              aria-controls="policy-test-controls"
              onClick={() => setShowTesting((prev) => !prev)}
              className="flex min-h-[32px] w-full items-center justify-between gap-2 py-1.5 text-xs font-medium text-[#F5D76A] hover:text-[#FFF3C2]"
            >
              <span>Review &amp; policy test controls</span>
              {showTesting ? (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
            </button>
            {showTesting && (
              <div id="policy-test-controls" className="mt-3 space-y-2.5 border-t border-[#7A5200] pt-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#FFF3C2]">
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="h-4 w-4 rounded border-[#7A5200] accent-[#B78400]"
                  />
                  <span>Simulate tool failure (creates a reviewable checkpoint pause)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#FFF3C2]">
                  <input
                    type="checkbox"
                    checked={requestUnknownTool}
                    onChange={(e) => setRequestUnknownTool(e.target.checked)}
                    className="h-4 w-4 rounded border-[#7A5200] accent-[#B78400]"
                  />
                  <span>
                    Request unallowlisted tool (<code className="font-mono text-[#F5D76A]">shell_exec</code>) to verify deny-by-default block
                  </span>
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[#7A5200] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs tabular-nums text-[#F5D76A]/90">
              Active budgets: max {settings?.budgets.max_plan_steps ?? 4} steps &middot;{' '}
              {settings?.budgets.max_tool_calls_per_run ?? 6} tool calls &middot;{' '}
              {settings?.budgets.max_step_retries ?? 2} retries.
              {task.trim() ? ' (Unsaved draft)' : ''}
            </p>
            <RectangleButtons
              variant="generate-button"
              mode="dark"
              hue={0}
              saturation={1.0}
              brightness={1.0}
              type="submit"
              isLoading={submitting}
              disabled={submitting}
              label="Submit task"
              loadingLabel="Submitting…"
              wrapperClassName="w-full sm:w-auto"
              className="w-full sm:w-auto"
            />
          </div>
        </form>
      </Card>
    </div>
  );
}
