import { useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDown,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Flag,
  GitFork,
  Layers,
  ShieldCheck,
  Timer,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { RunEvent, RunRecord, ToolInvocation } from '../types';

type NodeStatus = 'succeeded' | 'running' | 'warning' | 'failed' | 'pending' | 'skipped';
type ViewMode = 'both' | 'dag' | 'timeline';

interface GraphNode {
  id: string;
  label: string;
  subtitle: string;
  status: NodeStatus;
  kind: 'intake' | 'memory' | 'plan' | 'step' | 'review' | 'final';
  actor: string;
  detail: string;
  inputSummary?: string | null;
  toolName?: string | null;
  durationMs?: number | null;
  checkpointId?: string | null;
  errorCode?: string | null;
}

const NODE_STYLE: Record<NodeStatus, string> = {
  succeeded: 'border-[var(--cc-success-border)] bg-[var(--cc-success-bg)] text-[var(--cc-success-text)]',
  running: 'border-[var(--cc-info-border)] bg-[var(--cc-info-bg)] text-[var(--cc-info-text)]',
  warning: 'border-[var(--cc-warning-border)] bg-[var(--cc-warning-bg)] text-[var(--cc-warning-text)]',
  failed: 'border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]',
  pending: 'border-[var(--cc-border)] bg-[var(--cc-surface-alt)] text-[var(--cc-text-muted)]',
  skipped: 'border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)]/70 text-[var(--cc-text-secondary)]',
};

const BAR_GRADIENT: Record<ToolInvocation['status'], string> = {
  succeeded: 'linear-gradient(90deg, var(--cc-bar-ok-a), var(--cc-bar-ok-b))',
  deduplicated: 'linear-gradient(90deg, var(--cc-bar-dedup-a), var(--cc-bar-dedup-b))',
  failed: 'linear-gradient(90deg, var(--cc-bar-fail-a), var(--cc-bar-fail-b))',
  denied: 'linear-gradient(90deg, var(--cc-bar-deny-a), var(--cc-bar-deny-b))',
  timeout: 'linear-gradient(90deg, var(--cc-bar-timeout-a), var(--cc-bar-timeout-b))',
};

const STATUS_LABEL: Record<NodeStatus, string> = {
  succeeded: 'Succeeded',
  running: 'Running',
  warning: 'Review / Fallback',
  failed: 'Failed / Denied',
  pending: 'Pending',
  skipped: 'Skipped',
};

function NodeIcon({ kind, status }: { kind: GraphNode['kind']; status: NodeStatus }) {
  if (status === 'failed') return <XCircle className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]" aria-hidden="true" />;
  if (status === 'pending') return <Clock className="h-4 w-4 shrink-0 text-[var(--cc-text-secondary)]" aria-hidden="true" />;
  switch (kind) {
    case 'intake':
      return <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--cc-success-icon)]" aria-hidden="true" />;
    case 'memory':
      return <Database className="h-4 w-4 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />;
    case 'plan':
      return <Cpu className="h-4 w-4 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />;
    case 'step':
      return <Wrench className="h-4 w-4 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />;
    case 'review':
      return <UserCheck className="h-4 w-4 shrink-0 text-[var(--cc-warning-icon)]" aria-hidden="true" />;
    case 'final':
      return <Flag className="h-4 w-4 shrink-0 text-[var(--cc-success-icon)]" aria-hidden="true" />;
  }
}

function buildGraphModel(run: RunRecord, events: RunEvent[]) {
  const policyEv = events.find((e) => e.event_type === 'policy_check');
  const memEv = events.find(
    (e) => e.event_type === 'memory_retrieved' || e.event_type === 'memory_skipped',
  );
  const fallbackEv = events.find((e) => e.event_type === 'provider_quota_fallback');
  const planEv = events.find(
    (e) => e.event_type === 'plan_created' || e.event_type === 'provider_quota_fallback',
  );
  const reviewEvs = events.filter(
    (e) =>
      e.event_type === 'review_requested' ||
      e.event_type === 'review_approve' ||
      e.event_type === 'review_edit' ||
      e.event_type === 'review_retry' ||
      e.event_type === 'review_reject',
  );

  const supervisorNodes: GraphNode[] = [
    {
      id: 'intake',
      label: 'Intake & policy',
      subtitle: policyEv ? 'Allowed' : run.status === 'queued' ? 'Queued' : 'Checked',
      status: policyEv ? 'succeeded' : run.status === 'queued' ? 'pending' : 'running',
      kind: 'intake',
      actor: 'supervisor',
      detail: policyEv?.summary ?? 'Waiting to validate task against safety policy.',
    },
    {
      id: 'memory',
      label: 'Scoped memory',
      subtitle: !run.memory_enabled
        ? 'Disabled'
        : memEv
          ? `${run.matched_memory_ids.length} matched`
          : 'Pending',
      status: !run.memory_enabled
        ? 'skipped'
        : memEv
          ? 'succeeded'
          : run.status === 'running'
            ? 'running'
            : 'pending',
      kind: 'memory',
      actor: 'memory_service',
      detail:
        memEv?.summary ??
        (run.memory_enabled
          ? `Will search owner-scoped memory in '${run.memory_scope}'.`
          : 'Memory retrieval skipped for this run.'),
    },
    {
      id: 'plan',
      label: 'Supervisor plan',
      subtitle: fallbackEv
        ? 'Demo fallback'
        : run.deterministic_mode
          ? 'Test planner'
          : run.plan
            ? `${run.provider} · ${run.plan.steps.length} step${run.plan.steps.length === 1 ? '' : 's'}`
            : 'Planning…',
      status: fallbackEv
        ? 'warning'
        : run.plan
          ? 'succeeded'
          : run.status === 'failed' && !run.plan
            ? 'failed'
            : run.status === 'running'
              ? 'running'
              : 'pending',
      kind: 'plan',
      actor: 'supervisor',
      detail:
        planEv?.summary ??
        run.plan?.summary ??
        (run.status === 'failed'
          ? run.error_summary ?? 'Planning failed.'
          : 'Creating bounded execution plan.'),
    },
  ];

  const steps = run.plan?.steps ?? [];
  const stepNodes: GraphNode[] = steps.map((step, idx) => {
    const stepInv = [...run.tool_invocations]
      .reverse()
      .find(
        (t) =>
          t.idempotency_key.includes(`:${step.step_id}:`) ||
          (step.tool_name && t.tool_name === step.tool_name),
      );
    const stepResult = run.step_results.find((s) => s.step_id === step.step_id);
    let stepStatus: NodeStatus = 'pending';
    if (
      stepInv?.status === 'denied' ||
      stepInv?.status === 'failed' ||
      stepInv?.status === 'timeout'
    ) {
      stepStatus = stepResult?.status === 'succeeded' ? 'succeeded' : 'failed';
    } else if (stepResult?.status === 'succeeded' || idx < run.checkpoint_step_index) {
      stepStatus = 'succeeded';
    } else if (run.status === 'running' && idx === run.checkpoint_step_index) {
      stepStatus = 'running';
    } else if (run.status === 'waiting_for_review' && idx === run.checkpoint_step_index) {
      stepStatus = 'warning';
    }

    return {
      id: `step-${step.step_id}`,
      label: step.title,
      subtitle: step.tool_name ? `tool: ${step.tool_name}` : 'synthesis',
      status: stepStatus,
      kind: 'step',
      actor: step.specialist,
      toolName: step.tool_name,
      durationMs: stepInv?.duration_ms ?? null,
      inputSummary: stepInv?.input_summary ?? null,
      errorCode: stepInv?.error_code ?? null,
      detail: stepResult?.summary ?? stepInv?.output_summary ?? step.expected_output,
    };
  });

  const lanes = [
    {
      id: 'task_execution',
      title: 'task_execution',
      role: 'Execution & structured tools',
      accent: 'border-[var(--cc-lane-exec-border)] bg-[var(--cc-lane-exec-bg)]',
      badgeText: 'text-[var(--cc-lane-exec-text)]',
      nodes: stepNodes.filter((n) => n.actor === 'task_execution'),
    },
    {
      id: 'research_synthesis',
      title: 'research_synthesis',
      role: 'Search, context & synthesis',
      accent: 'border-[var(--cc-lane-res-border)] bg-[var(--cc-lane-res-bg)]',
      badgeText: 'text-[var(--cc-lane-res-text)]',
      nodes: stepNodes.filter((n) => n.actor === 'research_synthesis'),
    },
  ].filter((l) => l.nodes.length > 0);

  const outcomeNodes: GraphNode[] = [];
  if (reviewEvs.length > 0 || run.active_review_id || run.status === 'waiting_for_review') {
    const decidedEv = [...reviewEvs].reverse().find((e) => e.event_type !== 'review_requested');
    outcomeNodes.push({
      id: 'review',
      label: 'Human review',
      subtitle:
        run.status === 'waiting_for_review'
          ? 'Awaiting decision'
          : decidedEv
            ? decidedEv.event_type.replace('review_', 'Decided: ')
            : 'Escalated',
      status:
        run.status === 'waiting_for_review'
          ? 'warning'
          : decidedEv?.event_type === 'review_reject'
            ? 'failed'
            : 'succeeded',
      kind: 'review',
      actor: 'reviewer',
      checkpointId: run.checkpoint_id,
      detail:
        decidedEv?.summary ??
        reviewEvs[reviewEvs.length - 1]?.summary ??
        'Paused at checkpoint awaiting human decision.',
    });
  }

  outcomeNodes.push({
    id: 'final',
    label: 'Final output',
    subtitle:
      run.status === 'succeeded'
        ? run.deterministic_mode
          ? 'Fallback summary'
          : 'Synthesized'
        : run.status === 'failed'
          ? run.error_code ?? 'Failed'
          : run.status === 'cancelled'
            ? 'Cancelled'
            : run.status === 'waiting_for_review'
              ? 'Paused'
              : 'Pending',
    status:
      run.status === 'succeeded'
        ? 'succeeded'
        : run.status === 'failed'
          ? 'failed'
          : run.status === 'cancelled'
            ? 'skipped'
            : run.status === 'waiting_for_review'
              ? 'warning'
              : 'pending',
    kind: 'final',
    actor: 'supervisor',
    detail:
      run.final_result?.slice(0, 420) ??
      run.error_summary ??
      (run.status === 'waiting_for_review'
        ? 'Waiting on reviewer decision before finalizing.'
        : 'Run output pending completion.'),
  });

  const timelineItems = (() => {
    let cursor = 0;
    const mapped = run.tool_invocations.map((inv) => {
      const start = cursor;
      const safeDur = Math.max(inv.duration_ms ?? 0, 1);
      cursor += safeDur;
      return { inv, start, end: cursor, durationMs: inv.duration_ms ?? 0 };
    });
    return { items: mapped, totalMs: Math.max(cursor, 1) };
  })();

  const allNodes: GraphNode[] = [
    ...supervisorNodes,
    ...stepNodes,
    ...outcomeNodes,
    ...run.tool_invocations.map<GraphNode>((inv) => ({
      id: `inv-${inv.id}`,
      label: `Tool: ${inv.tool_name}`,
      subtitle: `${inv.specialist} · ${inv.status}`,
      status:
        inv.status === 'succeeded' || inv.status === 'deduplicated'
          ? 'succeeded'
          : inv.status === 'timeout'
            ? 'warning'
            : 'failed',
      kind: 'step',
      actor: inv.specialist,
      toolName: inv.tool_name,
      durationMs: inv.duration_ms,
      inputSummary: inv.input_summary,
      errorCode: inv.error_code,
      detail: inv.output_summary,
    })),
  ];

  return { supervisorNodes, lanes, outcomeNodes, timelineItems, allNodes };
}

export function ExecutionGraph({ run, events }: { run: RunRecord; events: RunEvent[] }) {
  const { supervisorNodes, lanes, outcomeNodes, timelineItems, allNodes } = buildGraphModel(
    run,
    events,
  );
  const defaultSelected =
    allNodes.find((n) => n.status === 'warning' || n.status === 'failed' || n.status === 'running')
      ?.id ??
    outcomeNodes[outcomeNodes.length - 1]?.id ??
    null;
  const [selectedId, setSelectedId] = useState<string | null>(defaultSelected);
  const [viewMode, setViewMode] = useState<ViewMode>('both');
  const shouldReduceMotion = useReducedMotion();

  const active = allNodes.find((n) => n.id === selectedId) ?? allNodes[0];
  const isParallel = lanes.length > 1;
  const totalRealToolMs = run.tool_invocations.reduce((sum, t) => sum + (t.duration_ms ?? 0), 0);

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-4 md:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
            Step map &amp; timing
          </h3>
          <p className="text-[12px] text-[var(--cc-text-secondary)]">
            Tap any step to inspect what ran and how long it took.
          </p>
        </div>
        <LayoutGroup id={`graph-view-${run.id}`}>
          <div
            role="group"
            aria-label="View mode"
            className="grid w-full grid-cols-3 gap-2 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] p-1 sm:inline-flex sm:w-auto sm:gap-1 sm:rounded-full"
          >
            {([
              ['both', 'Both'],
              ['dag', 'Flow'],
              ['timeline', 'Timing'],
            ] as const).map(([key, label]) => {
              const isCurrent = viewMode === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={isCurrent}
                  onClick={() => setViewMode(key)}
                  className={`relative min-h-[48px] whitespace-nowrap rounded-xl px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] sm:min-h-[44px] sm:rounded-full sm:px-4 ${
                    isCurrent
                      ? 'font-semibold text-[var(--cc-primary-text)]'
                      : 'text-[var(--cc-text)] hover:text-[var(--cc-text-secondary)]'
                  }`}
                >
                  {isCurrent && (
                    <motion.span
                      layoutId={`graph-mode-pill-${run.id}`}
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
      </div>

      {(viewMode === 'both' || viewMode === 'dag') && (
        <div className="space-y-4 md:space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cc-text-secondary)] md:gap-3">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--cc-success-icon)]" aria-hidden="true" /> Done
            </span>
            <span className="inline-flex items-center gap-1">
              <UserCheck className="h-3.5 w-3.5 text-[var(--cc-warning-icon)]" aria-hidden="true" /> Review / fallback
            </span>
            <span className="inline-flex items-center gap-1">
              <XCircle className="h-3.5 w-3.5 text-[var(--cc-error-icon)]" aria-hidden="true" /> Blocked / failed
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[var(--cc-text)]">
              <GitFork className="h-3.5 w-3.5 text-[var(--cc-accent)]" aria-hidden="true" />
              {isParallel
                ? `Parallel delegation (${lanes.length} specialist lanes)`
                : lanes.length === 1
                  ? 'Single-lane delegation'
                  : 'Planning delegation'}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {supervisorNodes.map((node) => {
              const isSelected = active?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(node.id)}
                  className={`min-h-[48px] min-w-0 rounded-2xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[var(--cc-border-focus)] md:rounded-xl md:px-3 md:py-2.5 ${
                    NODE_STYLE[node.status]
                  } ${isSelected ? 'ring-2 ring-[var(--cc-border-focus)]' : 'hover:border-[var(--cc-border-focus)]'}`}
                >
                  <div className="flex items-center gap-2">
                    <NodeIcon kind={node.kind} status={node.status} />
                    <span className="truncate text-xs font-semibold">{node.label}</span>
                  </div>
                  <p className="mt-2 truncate text-[11px] opacity-85 md:mt-1">{node.subtitle}</p>
                </button>
              );
            })}
          </div>

          {lanes.length > 0 && (
            <>
              <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--cc-text-secondary)]">
                <span className="h-px flex-1 bg-[var(--cc-border-subtle)]" />
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-2.5 py-0.5 font-mono">
                  <ArrowDown className="h-3 w-3 text-[var(--cc-accent)]" aria-hidden="true" />
                  {isParallel ? 'fan-out to parallel lanes' : 'delegate to lane'}
                </span>
                <span className="h-px flex-1 bg-[var(--cc-border-subtle)]" />
              </div>

              <div
                className={`grid gap-4 md:gap-3 ${isParallel ? 'md:grid-cols-2' : 'grid-cols-1'}`}
                aria-label="Specialist delegation lanes"
              >
                {lanes.map((lane) => (
                  <div
                    key={lane.id}
                    className={`min-w-0 space-y-2 rounded-2xl border p-4 md:rounded-xl md:p-3 ${lane.accent}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-2 break-all font-mono text-[11px] font-semibold ${lane.badgeText}`}>
                        <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {lane.title}
                      </span>
                      <span className="text-[11px] text-[var(--cc-text-muted)]">{lane.role}</span>
                    </div>
                    <div className="space-y-2">
                      {lane.nodes.map((node) => {
                        const isSelected = active?.id === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedId(node.id)}
                            className={`min-h-[48px] w-full min-w-0 rounded-2xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[var(--cc-border-focus)] md:rounded-xl md:px-3 md:py-2 ${
                              NODE_STYLE[node.status]
                            } ${isSelected ? 'ring-2 ring-[var(--cc-border-focus)]' : 'hover:border-[var(--cc-border-focus)]'}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <NodeIcon kind={node.kind} status={node.status} />
                                <span className="truncate text-xs font-semibold">{node.label}</span>
                              </span>
                              {typeof node.durationMs === 'number' && (
                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--cc-accent)]">
                                  {node.durationMs} ms
                                </span>
                              )}
                            </div>
                            <p className="mt-2 truncate text-[11px] opacity-85 md:mt-1">{node.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--cc-text-secondary)]">
            <span className="h-px flex-1 bg-[var(--cc-border-subtle)]" />
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-2.5 py-0.5 font-mono">
              <ArrowDown className="h-3 w-3 text-[var(--cc-accent)]" aria-hidden="true" />
              {isParallel ? 'join & finalize' : 'finalize'}
            </span>
            <span className="h-px flex-1 bg-[var(--cc-border-subtle)]" />
          </div>

          <div
            className={`grid gap-2 ${outcomeNodes.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}
          >
            {outcomeNodes.map((node) => {
              const isSelected = active?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(node.id)}
                  className={`min-h-[48px] min-w-0 rounded-2xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[var(--cc-border-focus)] md:rounded-xl md:px-3 md:py-2.5 ${
                    NODE_STYLE[node.status]
                  } ${isSelected ? 'ring-2 ring-[var(--cc-border-focus)]' : 'hover:border-[var(--cc-border-focus)]'}`}
                >
                  <div className="flex items-center gap-2">
                    <NodeIcon kind={node.kind} status={node.status} />
                    <span className="truncate text-xs font-semibold">{node.label}</span>
                  </div>
                  <p className="mt-2 truncate text-[11px] opacity-85 md:mt-1">{node.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(viewMode === 'both' || viewMode === 'timeline') && (
        <div className="space-y-4 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-4 md:space-y-2.5 md:rounded-xl md:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--cc-text)]">
              <Timer className="h-3.5 w-3.5 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />
              Tool invocation timeline
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[var(--cc-text-secondary)]">
              {run.tool_invocations.length} call{run.tool_invocations.length === 1 ? '' : 's'} &middot;{' '}
              {totalRealToolMs} ms total
            </span>
          </div>

          {timelineItems.items.length === 0 ? (
            <p className="rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)]/60 p-4 text-xs text-[var(--cc-text-secondary)] md:rounded-xl md:px-3 md:py-2">
              No tool invocations recorded yet. Once a specialist executes a tool, its latency bar and payload will appear here.
            </p>
          ) : (
            <ul className="space-y-2" aria-label="Tool invocation duration timeline">
              {timelineItems.items.map(({ inv, start, durationMs }) => {
                const leftPct = (start / timelineItems.totalMs) * 100;
                const widthPct = Math.max((Math.max(durationMs, 1) / timelineItems.totalMs) * 100, 6);
                const nodeId = `inv-${inv.id}`;
                const isSelected = active?.id === nodeId;
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(nodeId)}
                      className={`min-h-[48px] w-full rounded-2xl border p-4 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--cc-border-focus)] md:rounded-xl md:p-2.5 ${
                        isSelected
                          ? 'border-[var(--cc-border-focus)] bg-[var(--cc-surface)]'
                          : 'border-[var(--cc-border-subtle)] bg-[var(--cc-surface)]/60 hover:border-[var(--cc-border-focus)]'
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <code className="break-all font-mono font-semibold text-[var(--cc-text)]">
                            {inv.tool_name}
                          </code>
                          <span className="break-all font-mono text-[var(--cc-text-secondary)]">{inv.specialist}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                              inv.status === 'succeeded'
                                ? 'bg-[var(--cc-success-bg)] text-[var(--cc-success-text)]'
                                : inv.status === 'deduplicated'
                                  ? 'bg-[var(--cc-info-bg)] text-[var(--cc-info-text)]'
                                  : 'bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[var(--cc-accent)]">
                          +{start}ms &rarr; {durationMs} ms
                        </span>
                      </div>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--cc-surface-track)]">
                        <motion.div
                          initial={shouldReduceMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
                          }
                          style={{
                            left: `${Math.min(leftPct, 94)}%`,
                            width: `${Math.min(widthPct, 100 - Math.min(leftPct, 94))}%`,
                            transformOrigin: 'left center',
                            background: BAR_GRADIENT[inv.status],
                          }}
                          className="absolute top-0 h-full rounded-full"
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {active && (
        <div className="space-y-2 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-4 text-xs md:rounded-xl md:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-words font-semibold text-[var(--cc-text)]">{active.label}</span>
              <span className="break-all font-mono text-[var(--cc-accent)]">actor:{active.actor}</span>
              {active.toolName && (
                <span className="break-all font-mono text-[var(--cc-accent)]">tool:{active.toolName}</span>
              )}
              {active.checkpointId && (
                <span className="break-all font-mono text-[var(--cc-accent)]">ckpt:{active.checkpointId}</span>
              )}
              {active.errorCode && (
                <span className="break-all font-mono text-[var(--cc-error-icon)]">err:{active.errorCode}</span>
              )}
              {typeof active.durationMs === 'number' && (
                <span className="font-mono tabular-nums text-[var(--cc-text-secondary)]">{active.durationMs} ms</span>
              )}
            </div>
            <span className="font-medium text-[var(--cc-accent)]">{STATUS_LABEL[active.status]}</span>
          </div>
          {active.inputSummary && (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-medium text-[var(--cc-text-secondary)]">Input</p>
              <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[var(--cc-text-muted)]">
                {active.inputSummary}
              </pre>
            </div>
          )}
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[var(--cc-text)]">
            {active.detail}
          </pre>
        </div>
      )}
    </div>
  );
}
