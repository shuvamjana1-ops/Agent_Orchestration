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
  succeeded: 'border-emerald-400/60 bg-[#123326] text-[#FFF3C2]',
  running: 'border-sky-400/70 bg-[#10293d] text-[#FFF3C2]',
  warning: 'border-[#F5D76A] bg-[#5a3b00] text-[#FFF3C2]',
  failed: 'border-rose-400/70 bg-[#3a161b] text-[#FFF3C2]',
  pending: 'border-[#7A5200] bg-[#2B1D00] text-[#FFF3C2]/70',
  skipped: 'border-[#7A5200]/70 bg-[#2B1D00]/70 text-[#F5D76A]/65',
};

const BAR_COLOR: Record<ToolInvocation['status'], string> = {
  succeeded: 'bg-gradient-to-r from-emerald-500 to-emerald-300',
  deduplicated: 'bg-gradient-to-r from-sky-500 to-sky-300',
  failed: 'bg-gradient-to-r from-rose-500 to-rose-300',
  denied: 'bg-gradient-to-r from-rose-600 to-amber-400',
  timeout: 'bg-gradient-to-r from-amber-500 to-rose-400',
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
  if (status === 'failed') return <XCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />;
  if (status === 'pending') return <Clock className="h-4 w-4 shrink-0 text-[#F5D76A]/60" aria-hidden="true" />;
  switch (kind) {
    case 'intake':
      return <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />;
    case 'memory':
      return <Database className="h-4 w-4 shrink-0 text-[#F5D76A]" aria-hidden="true" />;
    case 'plan':
      return <Cpu className="h-4 w-4 shrink-0 text-[#F5D76A]" aria-hidden="true" />;
    case 'step':
      return <Wrench className="h-4 w-4 shrink-0 text-[#F5D76A]" aria-hidden="true" />;
    case 'review':
      return <UserCheck className="h-4 w-4 shrink-0 text-[#F5D76A]" aria-hidden="true" />;
    case 'final':
      return <Flag className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />;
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
      accent: 'border-sky-400/35 bg-[#102433]/40',
      badgeText: 'text-sky-200',
      nodes: stepNodes.filter((n) => n.actor === 'task_execution'),
    },
    {
      id: 'research_synthesis',
      title: 'research_synthesis',
      role: 'Search, context & synthesis',
      accent: 'border-emerald-400/35 bg-[#11291f]/40',
      badgeText: 'text-emerald-200',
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
    <div className="space-y-4 rounded-xl border border-[#7A5200] bg-[#4A3200] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#FFF3C2]">
            Execution visualizer &amp; tool timeline
          </h3>
          <p className="text-xs text-[#F5D76A]/85">
            Inspect parallel specialist delegation paths and per-tool execution durations.
          </p>
        </div>
        <LayoutGroup id={`graph-view-${run.id}`}>
          <div
            role="group"
            aria-label="Visualizer display mode"
            className="relative flex gap-1 rounded-xl border border-[#7A5200] bg-[#2B1D00] p-1"
          >
            {([
              ['both', 'Combined'],
              ['dag', 'Delegation DAG'],
              ['timeline', 'Tool timeline'],
            ] as const).map(([key, label]) => {
              const isCurrent = viewMode === key;
              return (
                <motion.button
                  key={key}
                  type="button"
                  aria-pressed={isCurrent}
                  onClick={() => setViewMode(key)}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                  className={`relative rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D76A] ${
                    isCurrent
                      ? 'font-semibold text-[#2B1D00]'
                      : 'text-[#FFF3C2] hover:text-[#F5D76A]'
                  }`}
                >
                  {isCurrent && (
                    <motion.span
                      layoutId={`graph-mode-pill-${run.id}`}
                      aria-hidden="true"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 340, damping: 26, mass: 0.85 }
                      }
                      className="absolute inset-0 rounded-lg bg-gradient-to-b from-[#E5B832] to-[#B78400]"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      {/* Section 1: Supervisor Intake → Parallel Delegation Lanes → Converge */}
      {(viewMode === 'both' || viewMode === 'dag') && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#F5D76A]/90">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> Done
            </span>
            <span className="inline-flex items-center gap-1">
              <UserCheck className="h-3.5 w-3.5 text-[#F5D76A]" aria-hidden="true" /> Review / fallback
            </span>
            <span className="inline-flex items-center gap-1">
              <XCircle className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" /> Blocked / failed
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#FFF3C2]">
              <GitFork className="h-3.5 w-3.5 text-[#F5D76A]" aria-hidden="true" />
              {isParallel
                ? `Parallel delegation (${lanes.length} specialist lanes)`
                : lanes.length === 1
                  ? 'Single-lane delegation'
                  : 'Planning delegation'}
            </span>
          </div>

          {/* Supervisor stages */}
          <div className="grid gap-2 sm:grid-cols-3">
            {supervisorNodes.map((node) => {
              const isSelected = active?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(node.id)}
                  className={`rounded-lg border px-3 py-2.5 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/70 ${
                    NODE_STYLE[node.status]
                  } ${isSelected ? 'ring-2 ring-[#F5D76A]' : 'hover:border-[#F5D76A]/80'}`}
                >
                  <div className="flex items-center gap-2">
                    <NodeIcon kind={node.kind} status={node.status} />
                    <span className="truncate text-xs font-semibold">{node.label}</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] opacity-85">{node.subtitle}</p>
                </button>
              );
            })}
          </div>

          {/* Branching fan-out connector */}
          {lanes.length > 0 && (
            <>
              <div className="flex items-center justify-center gap-2 text-[11px] text-[#F5D76A]/80">
                <span className="h-px flex-1 bg-[#7A5200]" />
                <span className="inline-flex items-center gap-1 rounded border border-[#7A5200] bg-[#2B1D00] px-2 py-0.5 font-mono">
                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  {isParallel ? 'fan-out to parallel lanes' : 'delegate to lane'}
                </span>
                <span className="h-px flex-1 bg-[#7A5200]" />
              </div>

              {/* Parallel specialist delegation lanes */}
              <div
                className={`grid gap-3 ${isParallel ? 'md:grid-cols-2' : 'grid-cols-1'}`}
                aria-label="Specialist delegation lanes"
              >
                {lanes.map((lane) => (
                  <div
                    key={lane.id}
                    className={`space-y-2 rounded-xl border p-3 ${lane.accent}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold ${lane.badgeText}`}>
                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                        {lane.title}
                      </span>
                      <span className="text-[10px] text-[#FFF3C2]/70">{lane.role}</span>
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
                            className={`w-full rounded-lg border px-3 py-2 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/70 ${
                              NODE_STYLE[node.status]
                            } ${isSelected ? 'ring-2 ring-[#F5D76A]' : 'hover:border-[#F5D76A]/80'}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <NodeIcon kind={node.kind} status={node.status} />
                                <span className="truncate text-xs font-semibold">{node.label}</span>
                              </span>
                              {typeof node.durationMs === 'number' && (
                                <span className="shrink-0 font-mono text-[10px] text-[#F5D76A]">
                                  {node.durationMs} ms
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate text-[11px] opacity-85">{node.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Fan-in / Final outcome connector */}
          <div className="flex items-center justify-center gap-2 text-[11px] text-[#F5D76A]/80">
            <span className="h-px flex-1 bg-[#7A5200]" />
            <span className="inline-flex items-center gap-1 rounded border border-[#7A5200] bg-[#2B1D00] px-2 py-0.5 font-mono">
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
              {isParallel ? 'join & finalize' : 'finalize'}
            </span>
            <span className="h-px flex-1 bg-[#7A5200]" />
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
                  className={`rounded-lg border px-3 py-2.5 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/70 ${
                    NODE_STYLE[node.status]
                  } ${isSelected ? 'ring-2 ring-[#F5D76A]' : 'hover:border-[#F5D76A]/80'}`}
                >
                  <div className="flex items-center gap-2">
                    <NodeIcon kind={node.kind} status={node.status} />
                    <span className="truncate text-xs font-semibold">{node.label}</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] opacity-85">{node.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 2: Tool Invocation Timeline (Gantt waterfall) */}
      {(viewMode === 'both' || viewMode === 'timeline') && (
        <div className="space-y-2.5 rounded-xl border border-[#7A5200] bg-[#2B1D00] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFF3C2]">
              <Timer className="h-3.5 w-3.5 text-[#F5D76A]" aria-hidden="true" />
              Tool invocation timeline
            </span>
            <span className="font-mono text-[11px] text-[#F5D76A]/90">
              {run.tool_invocations.length} call{run.tool_invocations.length === 1 ? '' : 's'} &middot;{' '}
              {totalRealToolMs} ms total
            </span>
          </div>

          {timelineItems.items.length === 0 ? (
            <p className="rounded-lg border border-[#7A5200]/60 bg-[#4A3200]/40 px-3 py-2 text-xs text-[#F5D76A]/85">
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
                      className={`w-full rounded-lg border p-2.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/70 ${
                        isSelected
                          ? 'border-[#F5D76A] bg-[#4A3200]/80'
                          : 'border-[#7A5200]/70 bg-[#4A3200]/35 hover:border-[#F5D76A]/70'
                      }`}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="flex flex-wrap items-center gap-2">
                          <code className="font-mono font-semibold text-[#FFF3C2]">
                            {inv.tool_name}
                          </code>
                          <span className="font-mono text-[#F5D76A]/85">{inv.specialist}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium capitalize ${
                              inv.status === 'succeeded'
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : inv.status === 'deduplicated'
                                  ? 'bg-sky-500/20 text-sky-200'
                                  : 'bg-rose-500/20 text-rose-200'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[#F5D76A]">
                          +{start}ms &rarr; {durationMs} ms
                        </span>
                      </div>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#1d1300]">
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
                          }}
                          className={`absolute top-0 h-full rounded-full ${BAR_COLOR[inv.status]}`}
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

      {/* Selected stage / tool inspector */}
      {active && (
        <div className="rounded-lg border border-[#7A5200] bg-[#2B1D00] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#FFF3C2]">{active.label}</span>
              <span className="font-mono text-[#F5D76A]">actor:{active.actor}</span>
              {active.toolName && (
                <span className="font-mono text-[#F5D76A]">tool:{active.toolName}</span>
              )}
              {active.checkpointId && (
                <span className="font-mono text-[#F5D76A]">ckpt:{active.checkpointId}</span>
              )}
              {active.errorCode && (
                <span className="font-mono text-rose-300">err:{active.errorCode}</span>
              )}
              {typeof active.durationMs === 'number' && (
                <span className="font-mono text-[#F5D76A]/85">{active.durationMs} ms</span>
              )}
            </div>
            <span className="font-medium text-[#F5D76A]">{STATUS_LABEL[active.status]}</span>
          </div>
          {active.inputSummary && (
            <div className="mt-2">
              <p className="text-[11px] font-medium text-[#F5D76A]/90">Input</p>
              <pre className="mt-0.5 max-h-24 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[#FFF3C2]/80">
                {active.inputSummary}
              </pre>
            </div>
          )}
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[#FFF3C2]/90">
            {active.detail}
          </pre>
        </div>
      )}
    </div>
  );
}
