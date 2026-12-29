import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import {
  Activity,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { api, ApiError } from '../api';
import { formatDuration } from '../orchestrator/engine';
import type { RunEvent, RunRecord } from '../types';
import { ErrorNotice, ListSkeleton, StatusBadge } from './StatusBadge';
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
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const shouldReduceMotion = useReducedMotion();

  const loadList = async () => {
    try {
      const list = await api.listRuns(filter);
      setRuns(list);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load runs.');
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
      setError(err instanceof ApiError ? err.message : 'Unable to load run detail.');
    }
  };

  useEffect(() => {
    loadList();
  }, [filter]);

  useEffect(() => {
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
      setError(err instanceof ApiError ? err.message : 'Could not cancel run.');
    }
  };

  const handleRetry = async (id: string) => {
    try {
      const updated = await api.retryRun(id);
      setDetail(updated);
      await Promise.all([loadList(), loadDetail(id)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not retry run.');
    }
  };

  if (selectedRunId && detail) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            label="Back to runs"
            onClick={() => onSelectRun(null)}
          />
          <div className="flex flex-wrap items-center gap-2">
            {(detail.status === 'queued' ||
              detail.status === 'running' ||
              detail.status === 'waiting_for_review') && (
              <Button
                variant="secondary"
                size="sm"
                icon={<Ban className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Cancel run"
                onClick={() => handleCancel(detail.id)}
              />
            )}
            {detail.status === 'failed' && (
              <Button
                variant="primary"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Retry run"
                onClick={() => handleRetry(detail.id)}
              />
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              label="Refresh"
              onClick={() => loadDetail(detail.id)}
            />
          </div>
        </div>

        {error && <ErrorNotice message={error} />}

        {(detail.status === 'queued' || detail.status === 'running') && (
          <Banner
            status="info"
            container="card"
            title={detail.status === 'queued' ? 'Queued in background' : 'Running in background'}
            description="Your run is progressing automatically and updating every second. You can leave this page or click Cancel run to stop it safely."
          />
        )}

        <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Heading level={1} className="text-lg font-semibold text-[var(--cc-text)]">
                {detail.task_title}
              </Heading>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--cc-text-secondary)]">
                <span className="font-mono">run:{detail.id}</span>
                <span className="font-mono">thread:{detail.thread_id}</span>
                {detail.checkpoint_id && <span className="font-mono">ckpt:{detail.checkpoint_id}</span>}
                <span>Provider: {detail.provider} ({detail.model})</span>
                <span className="tabular-nums">Duration: {formatDuration(detail.started_at, detail.completed_at)}</span>
                <span className="tabular-nums">Calls: {detail.model_calls} model / {detail.tool_calls} tool</span>
              </div>
            </div>
            <StatusBadge status={detail.status} />
          </div>

          <div className="mt-3 space-y-2.5">
            {detail.status === 'queued' && (
              <Banner
                status="info"
                container="section"
                title="Queued for execution"
                description="Waiting for background supervisor worker to start this run."
              />
            )}
            {detail.status === 'running' && (
              <Banner
                status="info"
                container="section"
                icon={<Spinner size="sm" />}
                title="Supervisor executing"
                description="Planning steps, checking tool allowlists, or synthesizing the final response."
              />
            )}
            {detail.deterministic_mode && (
              <Banner
                status={detail.fallback_reason ? 'warning' : 'info'}
                container="section"
                title={
                  detail.fallback_reason
                    ? 'Demo fallback active (live provider quota reached)'
                    : detail.simulate_tool_failure || detail.request_unknown_tool
                      ? 'Deterministic test mode'
                      : 'Demo fallback mode'
                }
                description={
                  detail.fallback_reason
                    ? `Live provider '${detail.provider}' hit a rate limit or quota error, so this run used safe deterministic planning and verified tool outputs. (${detail.fallback_reason})`
                    : detail.simulate_tool_failure || detail.request_unknown_tool
                      ? 'Skipped live LLM calls so the policy and human-in-the-loop review checkpoint can be exercised deterministically.'
                      : 'Completed using bounded deterministic planning and verified tool outputs.'
                }
              />
            )}
            {!detail.memory_enabled ? (
              <Banner
                status="info"
                container="section"
                title="Memory disabled for this run"
                description="No past context was retrieved from scoped long-term memory."
              />
            ) : (
              detail.matched_memory_ids.length > 0 && (
                <Text color="secondary" className="block text-xs text-[var(--cc-text-secondary)]">
                  Matched scoped memory (<span className="font-mono">{detail.memory_scope}</span>):{' '}
                  <span className="font-mono">{detail.matched_memory_ids.join(', ')}</span>
                </Text>
              )
            )}
            {detail.active_review_id && (
              <Banner
                status="warning"
                container="section"
                title="Paused at checkpoint awaiting human review"
                description="Execution stopped safely. Inspect the pause reason and record a decision to resume or reject."
                endContent={
                  <Button
                    variant="primary"
                    size="sm"
                    label="Open review inbox"
                    onClick={onOpenReviewInbox}
                  />
                }
              />
            )}
          </div>
        </Card>

        {detail.final_result && (
          <section
            aria-labelledby="final-answer-heading"
            className="rounded-2xl border border-[var(--cc-success-border)] bg-[var(--cc-success-bg)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cc-success-border)]/50 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[var(--cc-success-icon)]" aria-hidden="true" />
                <Heading level={2} id="final-answer-heading" className="text-base font-semibold text-[var(--cc-text)]">
                  Final answer
                </Heading>
              </div>
              <Badge variant="green" label="Verified output" />
            </div>
            <div className="mt-3.5">
              <FormattedOutput text={detail.final_result} />
            </div>
          </section>
        )}

        {detail.error_summary && (
          <ErrorNotice
            message={detail.error_summary}
            recovery={
              detail.status === 'failed'
                ? 'Review the intermediate activity below or click Retry run if eligible.'
                : undefined
            }
          />
        )}

        <div className="border-t border-[var(--cc-border-subtle)] pt-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Heading level={2} className="text-sm font-semibold text-[var(--cc-accent)]">
              Intermediate agent activity
            </Heading>
            <span className="text-xs text-[var(--cc-text-secondary)]">
              Supervisor plan, tool outputs, and trace events
            </span>
          </div>

          <div className="mb-5">
            <ExecutionGraph run={detail} events={events} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
              <Heading level={3} className="text-sm font-semibold text-[var(--cc-text)]">
                Bounded supervisor plan
              </Heading>
              {!detail.plan ? (
                <div className="mt-3 flex items-center gap-2 text-sm text-[var(--cc-text-secondary)]">
                  {detail.status === 'running' && <Spinner size="sm" />}
                  <span>Plan pending…</span>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  <Text color="secondary" className="block text-xs text-[var(--cc-text-secondary)]">
                    {detail.plan.summary}
                  </Text>
                  {detail.plan.steps.map((step) => (
                    <div key={step.step_id} className="rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[var(--cc-text)]">{step.title}</span>
                        <Badge variant="neutral" label={step.specialist} />
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--cc-text-muted)]">
                        Tool: <code className="font-mono text-[var(--cc-accent)]">{step.tool_name ?? 'none'}</code>{' '}
                        &middot; Expected: {step.expected_output}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
              <Heading level={3} className="text-sm font-semibold text-[var(--cc-text)]">
                Tool invocations ({detail.tool_invocations.length}/{detail.budgets.max_tool_calls_per_run})
              </Heading>
              {detail.tool_invocations.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--cc-text-secondary)]">No tool calls recorded yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {detail.tool_invocations.map((inv) => {
                    const open = Boolean(expandedTools[inv.id]);
                    return (
                      <div key={inv.id} className="rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)]">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setExpandedTools((m) => ({ ...m, [inv.id]: !open }))}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition-colors hover:bg-[var(--cc-surface-hover)]"
                        >
                          <span className="flex items-center gap-2 font-medium text-[var(--cc-text)]">
                            {open ? (
                              <ChevronDown className="h-3.5 w-3.5 text-[var(--cc-accent)]" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-[var(--cc-accent)]" aria-hidden="true" />
                            )}
                            <code className="font-mono text-[var(--cc-accent)]">{inv.tool_name}</code>
                            <Badge
                              variant={
                                inv.status === 'succeeded'
                                  ? 'green'
                                  : inv.status === 'denied' || inv.status === 'failed' || inv.status === 'timeout'
                                  ? 'red'
                                  : 'neutral'
                              }
                              label={inv.status}
                            />
                          </span>
                          <span className="font-mono tabular-nums text-[var(--cc-text-secondary)]">{inv.duration_ms} ms</span>
                        </button>
                        {open && (
                          <div className="space-y-2 border-t border-[var(--cc-border-subtle)] p-3 text-xs">
                            <div>
                              <p className="font-medium text-[var(--cc-accent)]">Input summary</p>
                              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[var(--cc-text)]">
                                {inv.input_summary}
                              </pre>
                            </div>
                            <div>
                              <p className="font-medium text-[var(--cc-accent)]">Output (untrusted content isolated)</p>
                              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[var(--cc-text)]">
                                {inv.output_summary}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <Card padding={5} className="cc-liquid-surface mt-5 rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
            <Heading level={3} className="text-sm font-semibold text-[var(--cc-text)]">
              Execution trace timeline
            </Heading>
            {events.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--cc-text-secondary)]">No events recorded yet.</p>
            ) : (
              <ol className="mt-3 divide-y divide-[var(--cc-border-subtle)]">
                {events.map((ev) => {
                  const open = Boolean(expandedEvents[ev.id]);
                  return (
                    <li key={ev.id} className="py-2.5">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpandedEvents((m) => ({ ...m, [ev.id]: !open }))}
                        className="flex w-full items-start justify-between gap-3 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="font-mono text-[var(--cc-text-secondary)]">#{ev.sequence}</span>
                            <span className="font-medium text-[var(--cc-text)]">{ev.actor}</span>
                            <code className="font-mono text-[var(--cc-accent)]">{ev.node}</code>
                            <Badge variant="neutral" label={ev.outcome} />
                          </div>
                          <p className="mt-1 text-sm text-[var(--cc-text-muted)]">{ev.summary}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--cc-text-secondary)]">
                          {new Date(ev.created_at).toLocaleTimeString()}
                        </span>
                      </button>
                      {open && (
                        <pre className="mt-2 overflow-x-auto rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-2.5 font-mono text-xs text-[var(--cc-text)]">
                          {JSON.stringify(
                            { event_type: ev.event_type, tool_name: ev.tool_name, metadata: ev.metadata },
                            null,
                            2,
                          )}
                        </pre>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading level={1} className="text-2xl font-semibold tracking-tight text-[var(--cc-text)]">
            Runs
          </Heading>
          <Text color="secondary" className="mt-1 block text-sm text-[var(--cc-text-secondary)]">
            Durable run history, execution traces, and checkpoint status.
          </Text>
        </div>
        <LayoutGroup id="runs-filter-group">
          <div
            role="group"
            aria-label="Filter runs by status"
            className="relative flex flex-wrap gap-1 rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface)] p-1 shadow-[var(--cc-inset-shadow)]"
          >
            {([
              ['all', 'All'],
              ['active', 'Active'],
              ['waiting_for_review', 'Review'],
              ['terminal', 'Complete / failed'],
            ] as const).map(([key, label]) => {
              const active = filter === key;
              return (
                <motion.button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                  className={`relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] ${
                    active
                      ? 'font-semibold text-[var(--cc-primary-text)]'
                      : 'text-[var(--cc-text)] hover:text-[var(--cc-accent)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="runs-filter-liquid"
                      aria-hidden="true"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 320, damping: 24, mass: 0.85 }
                      }
                      className="cc-liquid-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      {error && <ErrorNotice message={error} onRetry={loadList} />}

      {loading ? (
        <ListSkeleton rows={4} />
      ) : runs.length === 0 ? (
        <Card padding={6} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <EmptyState
            icon={<Activity className="h-8 w-8 text-[var(--cc-accent)]" aria-hidden="true" />}
            title="No matching runs"
            description="No runs match this filter. Submit a task from New task to start an orchestration run."
          />
        </Card>
      ) : (
        <div className="cc-liquid-surface overflow-hidden rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <ul className="divide-y divide-[var(--cc-border-subtle)]">
            {runs.map((run) => (
              <li key={run.id}>
                <button
                  type="button"
                  onClick={() => onSelectRun(run.id)}
                  className="flex w-full flex-col gap-2 px-5 py-4 text-left transition-colors hover:bg-[var(--cc-surface-hover)] focus:bg-[var(--cc-surface-hover)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--cc-text)]">{run.task_title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--cc-text-secondary)]">
                      <span className="font-mono">{run.id}</span>
                      <span className="uppercase">{run.provider}</span>
                      <span>{new Date(run.created_at).toLocaleString()}</span>
                      <span className="tabular-nums">
                        {run.status === 'running' || run.status === 'queued'
                          ? 'In progress'
                          : formatDuration(run.started_at, run.completed_at)}
                      </span>
                      {!run.memory_enabled && <span>Memory off</span>}
                      {run.deterministic_mode && (
                        <span className="text-[var(--cc-accent)]">
                          {run.fallback_reason ? 'Demo fallback' : 'Test mode'}
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={run.status} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
