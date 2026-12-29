import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { api, ApiError } from '../api';
import type { PublicSettings, RunRecord } from '../types';
import { ConfirmMorphButton, type ConfirmButtonState } from './ConfirmMorphButton';
import { ErrorNotice } from './StatusBadge';

type ProviderChoice = 'gemini' | 'openai' | 'groq' | 'openrouter';

interface SubmitError {
  message: string;
  recovery?: string;
}

const STARTER_EXAMPLES = [
  {
    label: 'Calculate & check date',
    prompt: 'Calculate (240 * 15) / 4 and check today date',
  },
  {
    label: 'Summarize notes',
    prompt: 'Search safety checklist notes and count words',
  },
  {
    label: 'Check JSON data',
    prompt: 'Inspect JSON: {"service":"orchestrator","runs":42,"healthy":true}',
  },
  {
    label: 'Summarize a table',
    prompt: 'Summarize CSV:\nregion,runs,errors\nus-east,120,2\neu-west,85,0',
  },
] as const;

const PROVIDER_LABELS: Record<ProviderChoice, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  groq: 'Groq',
  openrouter: 'OpenRouter',
};

function getSubmitRecoveryHint(err: ApiError): string {
  const code = err.code ?? '';
  if (code === 'invalid_scope' || err.status === 400) {
    return "Use a simple folder name with lowercase letters, numbers, '-' or '_', and pick a listed model.";
  }
  if (code === 'provider_not_configured' || err.status === 422) {
    return 'This service is not set up on the server yet. Open Options and choose one marked Ready.';
  }
  if (err.status === 403) {
    return 'For safety, this app cannot run commands or change external systems. Try asking a question or analysis task instead.';
  }
  if (code === 'offline') {
    return 'Reconnect to the internet and try again. Your text is still here.';
  }
  if (code === 'timeout' || err.status === 408) {
    return 'That took too long to finish. Check your connection and try again.';
  }
  if (err.status === 401) {
    return 'The server rejected this request. Refresh the page and try again.';
  }
  if (err.status === 409) {
    return 'This task clashed with a recent update. Open History and try again.';
  }
  if (err.status === 429) {
    return 'Too many tasks were sent at once. Wait a minute and try again.';
  }
  if (err.status === 503) {
    return 'The service is briefly unavailable. Please try again in a moment.';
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
    return 'The app could not reach its server. Please check that the server is running and try again.';
  }
  return 'Check your internet connection and try again.';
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
  const [showOptions, setShowOptions] = useState(false);
  const [submitState, setSubmitState] = useState<ConfirmButtonState>('idle');
  const [error, setError] = useState<SubmitError | null>(null);
  const successTimerRef = useRef<number | null>(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, []);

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
    if (submitState === 'loading' || submitState === 'success') return;
    setError(null);
    if (!task.trim()) {
      setSubmitState('error');
      setError({
        message: 'Please describe what you need help with first.',
        recovery: 'Type a task above or pick one of the starter examples.',
      });
      return;
    }
    setSubmitState('loading');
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
      setSubmitState('success');
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
      successTimerRef.current = window.setTimeout(
        () => {
          successTimerRef.current = null;
          onRunCreated(run);
        },
        shouldReduceMotion ? 250 : 600,
      );
    } catch (err) {
      setSubmitState('error');
      if (err instanceof ApiError) {
        setError({
          message: err.message,
          recovery: getSubmitRecoveryHint(err),
        });
      } else {
        setError({
          message: 'We could not start this task.',
          recovery: 'Check your connection and try again.',
        });
      }
    }
  };

  return (
    <div className="apple-screen mx-auto w-full max-w-3xl space-y-6 md:space-y-8 md:py-6">
      {/* Clear, welcoming header — aligned flush to the 16px container edge */}
      <header className="space-y-2">
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] sm:text-[34px]">
          What would you like help with?
        </h1>
        <p className="max-w-xl text-[15px] leading-relaxed text-[var(--cc-text-secondary)]">
          Write your task in plain English. We will pause and ask before taking any risky step.
        </p>
      </header>

      {/* Main calm task card — 16px equal padding on phone, 32px on desktop */}
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6" noValidate>
          {error && <ErrorNotice message={error.message} recovery={error.recovery} />}

          {/* Primary input */}
          <div className="space-y-2">
            <label
              htmlFor="task-input"
              className="block text-[14px] font-medium text-[var(--cc-text)]"
            >
              Your task
            </label>
            <textarea
              id="task-input"
              rows={4}
              value={task}
              onChange={(e) => {
                setTask(e.target.value);
                if (error) setError(null);
                if (submitState === 'error') setSubmitState('idle');
              }}
              placeholder="Ask a question, do quick math, or paste notes to summarize…"
              aria-describedby="starter-examples-label"
              className="min-h-[128px] w-full resize-y rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] p-4 text-[16px] leading-relaxed text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:text-[15px]"
            />
          </div>

          {/* Starter examples — 48px touch targets on phone with 8px gap */}
          <div className="space-y-2">
            <p
              id="starter-examples-label"
              className="text-[13px] text-[var(--cc-text-secondary)]"
            >
              Or start with an example
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_EXAMPLES.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  onClick={() => {
                    setTask(example.prompt);
                    if (error) setError(null);
                    if (submitState === 'error') setSubmitState('idle');
                  }}
                  className="inline-flex min-h-[48px] items-center rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] px-4 py-2 text-[14px] font-medium text-[var(--cc-text)] transition-colors hover:border-[var(--cc-border-focus)] hover:bg-[var(--cc-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:text-[13px]"
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>

          {/* One clear primary action row — Start task placed in easy thumb reach on mobile */}
          <div className="flex flex-col gap-4 pt-2 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 text-[13px] text-[var(--cc-text-secondary)]">
              <span>
                Using {PROVIDER_LABELS[provider]}
                {memoryEnabled ? ' · Saved notes on' : ' · Saved notes off'}
              </span>
              {task.trim() ? <span> · Unsaved draft</span> : null}
            </div>

            <ConfirmMorphButton
              type="submit"
              state={submitState}
              idleLabel="Start task"
              loadingLabel="Starting…"
              successLabel="Started"
              errorLabel="Try again"
              className="w-full text-[16px] md:w-auto md:shrink-0 md:px-8 md:text-[15px]"
            />
          </div>

          {/* Secondary settings tucked cleanly inside an expandable menu */}
          <div className="border-t border-[var(--cc-border-subtle)] pt-4">
            <button
              type="button"
              aria-expanded={showOptions}
              aria-controls="task-options-panel"
              onClick={() => setShowOptions((prev) => !prev)}
              className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-0 text-left text-[15px] font-medium text-[var(--cc-text-secondary)] transition-colors hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:px-2 md:text-[14px]"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Options</span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                  showOptions ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence initial={false}>
              {showOptions && (
                <motion.div
                  id="task-options-panel"
                  initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, height: 0 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="overflow-hidden"
                >
                  <div className="space-y-4 pt-4 md:space-y-6 md:px-2 md:pb-2">
                    <div className="grid gap-4 sm:grid-cols-2 md:gap-6">
                      {/* Service & model */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="provider-select"
                            className="text-[14px] font-medium text-[var(--cc-text)]"
                          >
                            AI service
                          </label>
                          {selectedProvider && (
                            <span className="text-[12px] font-medium text-[var(--cc-text-secondary)]">
                              {selectedProvider.configured ? 'Ready' : 'Needs setup'}
                            </span>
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
                            if (submitState === 'error') setSubmitState('idle');
                          }}
                          className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
                        >
                          <option value="gemini">Gemini</option>
                          <option value="openai">OpenAI</option>
                          <option value="groq">Groq</option>
                          <option value="openrouter">OpenRouter</option>
                        </select>

                        {providerModels.length > 1 && (
                          <div className="pt-2">
                            <label
                              htmlFor="model-select"
                              className="block text-[13px] font-medium text-[var(--cc-text-secondary)]"
                            >
                              Model
                            </label>
                            <select
                              id="model-select"
                              value={
                                selectedModel ||
                                selectedProvider?.default_model ||
                                providerModels[0]
                              }
                              onChange={(e) => {
                                setSelectedModel(e.target.value);
                                if (error) setError(null);
                                if (submitState === 'error') setSubmitState('idle');
                              }}
                              className="mt-2 h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:mt-1 md:h-11 md:px-3 md:text-[13px]"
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
                          <p className="flex items-start gap-2 pt-1 text-[13px] text-[var(--cc-text-secondary)]">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{selectedProvider.reason}</span>
                          </p>
                        )}
                      </div>

                      {/* Saved notes / memory */}
                      <div className="space-y-2">
                        <label
                          htmlFor="memory-scope"
                          className="block text-[14px] font-medium text-[var(--cc-text)]"
                        >
                          Notes folder
                        </label>
                        <input
                          id="memory-scope"
                          type="text"
                          value={memoryScope}
                          onChange={(e) => {
                            setMemoryScope(e.target.value);
                            if (error) setError(null);
                            if (submitState === 'error') setSubmitState('idle');
                          }}
                          disabled={!memoryEnabled}
                          className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] disabled:opacity-45 focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
                        />
                        <label className="flex min-h-[48px] cursor-pointer items-center gap-2 pt-2 text-[14px] text-[var(--cc-text)] md:min-h-[44px] md:gap-3 md:pt-1 md:text-[13px]">
                          <input
                            type="checkbox"
                            checked={memoryEnabled}
                            onChange={(e) => setMemoryEnabled(e.target.checked)}
                            className="h-5 w-5 shrink-0 rounded border-[var(--cc-border)] accent-[var(--cc-primary)] md:h-4 md:w-4"
                          />
                          <span>Remember helpful notes for future tasks</span>
                        </label>
                      </div>
                    </div>

                    {/* Safety test controls — preserved, tucked away cleanly */}
                    <div className="space-y-2 border-t border-[var(--cc-border-subtle)] pt-4">
                      <p className="text-[13px] font-medium text-[var(--cc-text-secondary)]">
                        Testing options
                      </p>
                      <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-[14px] text-[var(--cc-text)] md:min-h-[44px] md:gap-3 md:text-[13px]">
                        <input
                          type="checkbox"
                          checked={simulateFailure}
                          onChange={(e) => setSimulateFailure(e.target.checked)}
                          className="h-5 w-5 shrink-0 rounded border-[var(--cc-border)] accent-[var(--cc-primary)] md:h-4 md:w-4"
                        />
                        <span>Test a paused task (asks you to review before continuing)</span>
                      </label>
                      <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-[14px] text-[var(--cc-text)] md:min-h-[44px] md:gap-3 md:text-[13px]">
                        <input
                          type="checkbox"
                          checked={requestUnknownTool}
                          onChange={(e) => setRequestUnknownTool(e.target.checked)}
                          className="h-5 w-5 shrink-0 rounded border-[var(--cc-border)] accent-[var(--cc-primary)] md:h-4 md:w-4"
                        />
                        <span>Test blocking an unsafe action (checks safety limits)</span>
                      </label>
                    </div>

                    {/* Preserved budget information as quiet plain text */}
                    <p className="border-t border-[var(--cc-border-subtle)] pt-4 text-[12px] tabular-nums text-[var(--cc-text-secondary)]">
                      Task limits: up to {settings?.budgets.max_plan_steps ?? 4} steps ·{' '}
                      {settings?.budgets.max_tool_calls_per_run ?? 6} helper actions ·{' '}
                      {settings?.budgets.max_step_retries ?? 2} retries
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </form>
      </section>
    </div>
  );
}
