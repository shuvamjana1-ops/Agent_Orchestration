import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Spinner } from '@astryxdesign/core/Spinner';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { api, ApiError } from '../api';
import { formatDuration } from '../orchestrator/engine';
import type { RunEvent, RunRecord } from '../types';
import { ErrorNotice, ListSkeleton, RunDetailSkeleton, StatusBadge } from './StatusBadge';
import { FormattedOutput } from './FormattedOutput';
import { ExecutionGraph } from './ExecutionGraph';

export function RunsView({
  selectedRunId,
  onSelectRun,
  onOpenReviewInbox,
}: {
  selectedRunId: string | null;
  onSelectRun: (id: string | null) => void;
  onOpenReviewInbox: () => void;
}) {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'waiting_for_review' | 'terminal'>('all');
  const [detail, setDetail] = useState<RunRecord | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const shouldReduceMotion = useReducedMotion();

  const loadList = async () => {
    try {
      const list = await api.listRuns(filter);
      setRuns(list);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your history.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    try {
      const [run, evs] = await Promise.all([api.getRun(id), api.getRunEvents(id)]);
      setDetail(run);
      setEvents(evs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open this task.');
    }
  };

  useEffect(() => {
    loadList();
  }, [filter]);

  useEffect(() => {
    setShowDetails(false);
    if (!selectedRunId) {
      setDetail(null);
      setEvents([]);
      return;
    }
    loadDetail(selectedRunId);
  }, [selectedRunId]);

  useEffect(() => {
    const hasActive =
      runs.some((r) => r.status === 'queued' || r.status === 'running') ||
      detail?.status === 'queued' ||
      detail?.status === 'running';
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      loadList();
      if (selectedRunId) loadDetail(selectedRunId);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [runs, detail?.status, selectedRunId, filter]);

  const handleCancel = async (id: string) => {
    try {
      const updated = await api.cancelRun(id);
      setDetail(updated);
      await Promise.all([loadList(), loadDetail(id)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not stop this task.');
    }
  };

  const handleRetry = async (id: string) => {
    try {
      const updated = await api.retryRun(id);
      setDetail(updated);
      await Promise.all([loadList(), loadDetail(id)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not try again.');
    }
  };

  if (selectedRunId && !detail) {
    return (
      <motion.div
        key={`detail-loading-${selectedRunId}`}
        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <RunDetailSkeleton />
      </motion.div>
    );
  }

  if (selectedRunId && detail) {
    const canStop =
      detail.status === 'queued' ||
      detail.status === 'running' ||
      detail.status === 'waiting_for_review';

    return (
      <motion.div
        key={`detail-${detail.id}`}
        initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
        }
        className="mx-auto max-w-3xl space-y-6 md:py-4"
      >
        {/* Obvious back navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectRun(null)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-full px-2 text-[14px] font-medium text-[var(--cc-text-secondary)] transition-colors hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:px-3"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to history</span>
          </button>

          <div className="flex items-center gap-2">
            {canStop && (
              <button
                type="button"
                onClick={() => handleCancel(detail.id)}
                className="apple-secondary-btn inline-flex min-h-[48px] items-center rounded-full px-4 text-[14px] font-medium md:min-h-[44px] md:text-[13px]"
              >
                Stop task
              </button>
            )}
            <button
              type="button"
              onClick={() => loadDetail(detail.id)}
              aria-label="Refresh task"
              className="apple-secondary-btn inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full text-[13px] font-medium md:min-h-[44px] md:min-w-[44px]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {error && <ErrorNotice message={error} />}

        {/* Main calm summary card */}
        <section className="apple-surface space-y-4 rounded-2xl p-4 md:space-y-6 md:rounded-3xl md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="break-words text-[20px] font-semibold leading-snug tracking-tight text-[var(--cc-text)] md:text-[22px]">
                {detail.task_title}
              </h1>
              <p className="text-[13px] tabular-nums text-[var(--cc-text-secondary)]">
                {new Date(detail.created_at).toLocaleString()} ·{' '}
                {detail.status === 'running' || detail.status === 'queued'
                  ? 'Working now'
                  : formatDuration(detail.started_at, detail.completed_at)}
              </p>
            </div>
            <StatusBadge status={detail.status} />
          </div>

          {(detail.status === 'queued' || detail.status === 'running') && (
            <Banner
              status="info"
              container="section"
              icon={<Spinner size="sm" />}
              title={detail.status === 'queued' ? 'Waiting to start' : 'Working on this now'}
              description="This page updates automatically. You can leave anytime and check back later."
            />
          )}

          {detail.active_review_id && (
            <Banner
              status="warning"
              container="section"
              title="Waiting for your approval"
              description="We paused safely before continuing. Open Needs review to decide what happens next."
              endContent={
                <button
                  type="button"
                  onClick={onOpenReviewInbox}
                  className="apple-primary-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-full px-5 text-[14px] font-semibold sm:w-auto md:min-h-[44px] md:text-[13px]"
                >
                  Review now
                </button>
              }
            />
          )}

          {detail.status === 'failed' && detail.error_summary && (
            <ErrorNotice
              message={detail.error_summary}
              recovery="You can try running this task again, or open Technical details below to see what happened."
              onRetry={() => handleRetry(detail.id)}
            />
          )}

          {detail.status !== 'failed' && detail.error_summary && (
            <ErrorNotice message={detail.error_summary} />
          )}

          {/* Answer shown front and center */}
          {detail.final_result && (
            <div className="space-y-2 border-t border-[var(--cc-border-subtle)] pt-4 md:space-y-3 md:pt-6">
              <h2 className="text-[14px] font-semibold text-[var(--cc-text)]">Answer</h2>
              <FormattedOutput text={detail.final_result} />
            </div>
          )}

          {detail.deterministic_mode && (
            <p className="text-[12px] text-[var(--cc-text-secondary)]">
              {detail.fallback_reason
                ? 'Backup mode was used because the live AI service reached its limit.'
                : detail.simulate_tool_failure || detail.request_unknown_tool
                  ? 'Ran in test mode to verify safety pause behavior.'
                  : 'Completed in backup mode.'}
            </p>
          )}

          {/* Secondary / technical activity neatly tucked in an expandable menu */}
          <div className="border-t border-[var(--cc-border-subtle)] pt-4">
            <button
              type="button"
              aria-expanded={showDetails}
              aria-controls="task-technical-details"
              onClick={() => setShowDetails((prev) => !prev)}
              className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-0 text-left text-[15px] font-medium text-[var(--cc-text-secondary)] transition-colors hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:px-2 md:text-[14px]"
            >
              <span>Technical details</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                  showDetails ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence initial={false}>
              {showDetails && (
                <motion.div
                  id="task-technical-details"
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
                  <div className="space-y-4 pt-4 md:space-y-6">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[var(--cc-text-secondary)]">
                      <span className="break-all font-mono">id:{detail.id}</span>
                      <span className="break-all font-mono">thread:{detail.thread_id}</span>
                      {detail.checkpoint_id && (
                        <span className="break-all font-mono">ckpt:{detail.checkpoint_id}</span>
                      )}
                      <span className="break-words">
                        Service: {detail.provider} ({detail.model})
                      </span>
                      <span className="tabular-nums">
                        {detail.model_calls} model · {detail.tool_calls} tool calls
                      </span>
                    </div>

                    {!detail.memory_enabled ? (
                      <p className="text-[13px] text-[var(--cc-text-secondary)]">
                        Saved notes were turned off for this task.
                      </p>
                    ) : (
                      detail.matched_memory_ids.length > 0 && (
                        <p className="text-[13px] text-[var(--cc-text-secondary)]">
                          Used notes from folder{' '}
                          <span className="break-all font-mono">{detail.memory_scope}</span>:{' '}
                          <span className="break-all font-mono">{detail.matched_memory_ids.join(', ')}</span>
                        </p>
                      )
                    )}

                    <ExecutionGraph run={detail} events={events} />

                    {detail.plan && (
                      <div className="space-y-3">
                        <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
                          Plan steps
                        </h3>
                        <p className="text-[13px] text-[var(--cc-text-secondary)]">
                          {detail.plan.summary}
                        </p>
                        <div className="divide-y divide-[var(--cc-border-subtle)] rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] px-4">
                          {detail.plan.steps.map((step) => (
                            <div key={step.step_id} className="space-y-2 py-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="min-w-0 break-words text-[13px] font-medium text-[var(--cc-text)]">
                                  {step.title}
                                </span>
                                <Badge variant="neutral" label={step.specialist} />
                              </div>
                              <p className="break-words text-[12px] text-[var(--cc-text-secondary)]">
                                Action: <span className="break-all font-mono">{step.tool_name ?? 'none'}</span>{' '}
                                · {step.expected_output}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {detail.tool_invocations.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
                          Helper actions ({detail.tool_invocations.length}/
                          {detail.budgets.max_tool_calls_per_run})
                        </h3>
                        <div className="divide-y divide-[var(--cc-border-subtle)] rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)]">
                          {detail.tool_invocations.map((inv) => {
                            const open = Boolean(expandedTools[inv.id]);
                            return (
                              <div key={inv.id}>
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() =>
                                    setExpandedTools((m) => ({ ...m, [inv.id]: !open }))
                                  }
                                  className="flex min-h-[48px] w-full flex-wrap items-center justify-between gap-2 px-4 py-2 text-left text-[13px] hover:bg-[var(--cc-surface-hover)] md:min-h-[44px]"
                                >
                                  <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium text-[var(--cc-text)]">
                                    {open ? (
                                      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    )}
                                    <span className="break-all font-mono">{inv.tool_name}</span>
                                    <Badge
                                      variant={
                                        inv.status === 'succeeded'
                                          ? 'green'
                                          : inv.status === 'denied' ||
                                              inv.status === 'failed' ||
                                              inv.status === 'timeout'
                                            ? 'red'
                                            : 'neutral'
                                      }
                                      label={inv.status}
                                    />
                                  </span>
                                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-[var(--cc-text-secondary)]">
                                    {inv.duration_ms} ms
                                  </span>
                                </button>
                                {open && (
                                  <div className="space-y-4 border-t border-[var(--cc-border-subtle)] p-4 text-[12px]">
                                    <div className="space-y-2">
                                      <p className="font-medium text-[var(--cc-text-secondary)]">
                                        Input
                                      </p>
                                      <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[var(--cc-text)]">
                                        {inv.input_summary}
                                      </pre>
                                    </div>
                                    <div className="space-y-2">
                                      <p className="font-medium text-[var(--cc-text-secondary)]">
                                        Output
                                      </p>
                                      <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[var(--cc-text)]">
                                        {inv.output_summary}
                                      </pre>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {events.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
                          Activity log
                        </h3>
                        <ol className="divide-y divide-[var(--cc-border-subtle)] rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] px-4">
                          {events.map((ev) => {
                            const open = Boolean(expandedEvents[ev.id]);
                            return (
                              <li key={ev.id}>
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() =>
                                    setExpandedEvents((m) => ({ ...m, [ev.id]: !open }))
                                  }
                                  className="flex min-h-[48px] w-full items-start justify-between gap-2 py-4 text-left md:min-h-[44px] md:gap-3 md:py-3"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <p className="break-words text-[13px] text-[var(--cc-text)]">
                                      {ev.summary}
                                    </p>
                                    <p className="break-words text-[11px] text-[var(--cc-text-secondary)]">
                                      #{ev.sequence} · {ev.actor} · {ev.outcome}
                                    </p>
                                  </div>
                                  <span className="shrink-0 text-[11px] tabular-nums text-[var(--cc-text-secondary)]">
                                    {new Date(ev.created_at).toLocaleTimeString()}
                                  </span>
                                </button>
                                {open && (
                                  <pre className="mb-4 overflow-x-auto rounded-xl bg-[var(--cc-surface)] p-4 font-mono text-[11px] text-[var(--cc-text)]">
                                    {JSON.stringify(
                                      {
                                        event_type: ev.event_type,
                                        tool_name: ev.tool_name,
                                        metadata: ev.metadata,
                                      },
                                      null,
                                      2,
                                    )}
                                  </pre>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 md:py-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] sm:text-[32px]">
            History
          </h1>
          <p className="text-[15px] text-[var(--cc-text-secondary)]">
            Past tasks and their answers.
          </p>
        </div>

        <LayoutGroup id="history-filter-group">
          <div
            role="group"
            aria-label="Filter history"
            className="grid w-full grid-cols-4 gap-2 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] p-1 sm:inline-flex sm:w-auto sm:gap-1 sm:rounded-full"
          >
            {([
              ['all', 'All'],
              ['active', 'Working'],
              ['waiting_for_review', 'Review'],
              ['terminal', 'Done'],
            ] as const).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  className={`relative min-h-[48px] whitespace-nowrap rounded-xl px-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] sm:min-h-[40px] sm:rounded-full sm:px-4 sm:text-[13px] ${
                    active
                      ? 'font-semibold text-[var(--cc-primary-text)]'
                      : 'text-[var(--cc-text)] hover:text-[var(--cc-text-secondary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="history-filter-pill"
                      aria-hidden="true"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 360, damping: 30 }
                      }
                      className="cc-liquid-pill-active absolute inset-0 rounded-xl sm:rounded-full"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </header>

      {error && <ErrorNotice message={error} onRetry={loadList} />}

      <AnimatePresence mode="wait" initial={false}>
        {loading ? (
          <motion.div
            key="runs-loading"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
          >
            <ListSkeleton rows={4} />
          </motion.div>
        ) : runs.length === 0 ? (
          <motion.section
            key="runs-empty"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="apple-surface flex flex-col items-center gap-4 rounded-2xl p-6 text-center md:rounded-3xl md:p-12 md:gap-3"
          >
            <Clock className="h-8 w-8 text-[var(--cc-text-secondary)]" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">No tasks here yet</h2>
            <p className="max-w-sm text-[14px] text-[var(--cc-text-secondary)]">
              Once you ask a question from Ask, it will show up here so you can come back to it anytime.
            </p>
          </motion.section>
        ) : (
          <motion.section
            key={`runs-list-${filter}`}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="apple-surface overflow-hidden rounded-2xl md:rounded-3xl"
          >
            <ul className="divide-y divide-[var(--cc-border-subtle)]">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRun(run.id)}
                    className="flex min-h-[64px] w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-[var(--cc-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cc-border-focus)] sm:flex-row sm:items-center sm:justify-between md:px-6 md:py-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-[15px] font-medium text-[var(--cc-text)]">
                        {run.task_title}
                      </p>
                      <p className="text-[13px] tabular-nums text-[var(--cc-text-secondary)]">
                        {new Date(run.created_at).toLocaleString()} ·{' '}
                        {run.status === 'running' || run.status === 'queued'
                          ? 'Working now'
                          : formatDuration(run.started_at, run.completed_at)}
                      </p>
                    </div>
                    <StatusBadge status={run.status} />
                  </button>
                </li>
              ))}
            </ul>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
