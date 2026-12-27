import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Flag,
  ShieldCheck,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { RunEvent, RunRecord } from '../types';

type NodeStatus = 'succeeded' | 'running' | 'warning' | 'failed' | 'pending' | 'skipped';

interface GraphNode {
  id: string;
  label: string;
  subtitle: string;
  status: NodeStatus;
  kind: 'intake' | 'memory' | 'plan' | 'step' | 'review' | 'final';
  actor: string;
  detail: string;
  toolName?: string | null;
  durationMs?: number | null;
  checkpointId?: string | null;
}

const NODE_STYLE: Record<NodeStatus, string> = {
  succeeded: 'border-emerald-400/60 bg-[#123326] text-[#FFF3C2]',
  running: 'border-sky-400/70 bg-[#10293d] text-[#FFF3C2]',
  warning: 'border-[#F5D76A] bg-[#5a3b00] text-[#FFF3C2]',
  failed: 'border-rose-400/70 bg-[#3a161b] text-[#FFF3C2]',
  pending: 'border-[#7A5200] bg-[#2B1D00] text-[#FFF3C2]/70',
  skipped: 'border-[#7A5200]/70 bg-[#2B1D00]/70 text-[#F5D76A]/65',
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

function buildGraphNodes(run: RunRecord, events: RunEvent[]): GraphNode[] {
  const nodes: GraphNode[] = [];
  const policyEv = events.find((e) => e.event_type === 'policy_check');
  const memEv = events.find((e) => e.event_type === 'memory_retrieved' || e.event_type === 'memory_skipped');
  const fallbackEv = events.find((e) => e.event_type === 'provider_quota_fallback');
  const planEv = events.find((e) => e.event_type === 'plan_created' || e.event_type === 'provider_quota_fallback');
  const reviewEvs = events.filter(
    (e) =>
      e.event_type === 'review_requested' ||
      e.event_type === 'review_approve' ||
      e.event_type === 'review_edit' ||
      e.event_type === 'review_retry' ||
      e.event_type === 'review_reject',
  );

  // 1. Intake & Policy
  nodes.push({
    id: 'intake',
    label: 'Intake & policy',
    subtitle: policyEv ? 'Allowed' : run.status === 'queued' ? 'Queued' : 'Checked',
    status: policyEv ? 'succeeded' : run.status === 'queued' ? 'pending' : 'running',
    kind: 'intake',
    actor: 'supervisor',
    detail: policyEv?.summary ?? 'Waiting to validate task against MVP safety policy.',
  });

  // 2. Scoped Memory
  nodes.push({
    id: 'memory',
    label: 'Scoped memory',
    subtitle: !run.memory_enabled
      ? 'Disabled'
      : memEv
        ? `${run.matched_memory_ids.length} matched`
        : 'Pending',
    status: !run.memory_enabled ? 'skipped' : memEv ? 'succeeded' : run.status === 'running' ? 'running' : 'pending',
    kind: 'memory',
    actor: 'memory_service',
    detail:
      memEv?.summary ??
      (run.memory_enabled
        ? `Will search owner-scoped memory in '${run.memory_scope}'.`
        : 'Memory retrieval skipped for this run.'),
  });

  // 3. Supervisor Plan
  const planStatus: NodeStatus = fallbackEv
    ? 'warning'
    : run.plan
      ? 'succeeded'
      : run.status === 'failed' && !run.plan
        ? 'failed'
        : run.status === 'running'
          ? 'running'
          : 'pending';
  nodes.push({
    id: 'plan',
    label: 'Supervisor plan',
    subtitle: fallbackEv
      ? 'Demo fallback'
      : run.deterministic_mode
        ? 'Test planner'
        : run.plan
          ? `${run.provider} · ${run.plan.steps.length} step${run.plan.steps.length === 1 ? '' : 's'}`
          : 'Planning…',
    status: planStatus,
    kind: 'plan',
    actor: 'supervisor',
    detail:
      planEv?.summary ??
      run.plan?.summary ??
      (run.status === 'failed' ? run.error_summary ?? 'Planning failed.' : 'Creating bounded execution plan.'),
  });

  // 4. Specialist Plan Steps
  const steps = run.plan?.steps ?? [];
  steps.forEach((step, idx) => {
    const stepInv = [...run.tool_invocations]
      .reverse()
      .find((t) => t.idempotency_key.includes(`:${step.step_id}:`) || (step.tool_name && t.tool_name === step.tool_name));
    const stepResult = run.step_results.find((s) => s.step_id === step.step_id);
    let stepStatus: NodeStatus = 'pending';
    if (stepInv?.status === 'denied' || stepInv?.status === 'failed' || stepInv?.status === 'timeout') {
      stepStatus = stepResult?.status === 'succeeded' ? 'succeeded' : 'failed';
    } else if (stepResult?.status === 'succeeded' || idx < run.checkpoint_step_index) {
      stepStatus = 'succeeded';
    } else if (run.status === 'running' && idx === run.checkpoint_step_index) {
      stepStatus = 'running';
    } else if (run.status === 'waiting_for_review' && idx === run.checkpoint_step_index) {
      stepStatus = 'warning';
    }

    nodes.push({
      id: `step-${step.step_id}`,
      label: step.title,
      subtitle: step.tool_name ? `${step.specialist} · ${step.tool_name}` : step.specialist,
      status: stepStatus,
      kind: 'step',
      actor: step.specialist,
      toolName: step.tool_name,
      durationMs: stepInv?.duration_ms ?? null,
      detail: stepResult?.summary ?? stepInv?.output_summary ?? step.expected_output,
    });
  });

  // 5. Optional Human Review Checkpoint
  if (reviewEvs.length > 0 || run.active_review_id || run.status === 'waiting_for_review') {
    const decidedEv = [...reviewEvs].reverse().find((e) => e.event_type !== 'review_requested');
    const reviewStatus: NodeStatus = run.status === 'waiting_for_review'
      ? 'warning'
      : decidedEv?.event_type === 'review_reject'
        ? 'failed'
        : 'succeeded';
    nodes.push({
      id: 'review',
      label: 'Human review',
      subtitle:
        run.status === 'waiting_for_review'
          ? 'Awaiting decision'
          : decidedEv
            ? decidedEv.event_type.replace('review_', 'Decided: ')
            : 'Escalated',
      status: reviewStatus,
      kind: 'review',
      actor: 'reviewer',
      checkpointId: run.checkpoint_id,
      detail:
        decidedEv?.summary ??
        reviewEvs[reviewEvs.length - 1]?.summary ??
        'Paused at checkpoint awaiting human decision.',
    });
  }

  // 6. Final Output
  const finalStatus: NodeStatus =
    run.status === 'succeeded'
      ? 'succeeded'
      : run.status === 'failed'
        ? 'failed'
        : run.status === 'cancelled'
          ? 'skipped'
          : run.status === 'waiting_for_review'
            ? 'warning'
            : 'pending';
  nodes.push({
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
    status: finalStatus,
    kind: 'final',
    actor: 'supervisor',
    detail:
      run.final_result?.slice(0, 320) ??
      run.error_summary ??
      (run.status === 'waiting_for_review' ? 'Waiting on reviewer decision before finalizing.' : 'Run output pending completion.'),
  });

  return nodes;
}

export function ExecutionGraph({ run, events }: { run: RunRecord; events: RunEvent[] }) {
  const nodes = buildGraphNodes(run, events);
  const defaultSelected =
    nodes.find((n) => n.status === 'warning' || n.status === 'failed' || n.status === 'running')?.id ??
    nodes[nodes.length - 1]?.id ??
    null;
  const [selectedId, setSelectedId] = useState<string | null>(defaultSelected);
  const active = nodes.find((n) => n.id === selectedId) ?? nodes[0];

  return (
    <div className="rounded-xl border border-[#7A5200] bg-[#4A3200] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#FFF3C2]">Execution flow (DAG)</h3>
          <p className="text-xs text-[#F5D76A]/85">Select any stage to inspect its actor, status, and output.</p>
        </div>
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
        </div>
      </div>

      {/* Connected node graph: vertical on mobile, wrapping horizontal flow on desktop */}
      <ol
        aria-label="Execution graph nodes"
        className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:gap-1.5"
      >
        {nodes.map((node, index) => {
          const isSelected = active?.id === node.id;
          return (
            <li key={node.id} className="flex flex-col items-center lg:flex-row lg:items-center">
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(node.id)}
                className={`w-full rounded-lg border px-3 py-2.5 text-left transition-all focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/70 lg:w-auto lg:min-w-[140px] lg:max-w-[190px] ${
                  NODE_STYLE[node.status]
                } ${isSelected ? 'ring-2 ring-[#F5D76A]' : 'hover:border-[#F5D76A]/80'}`}
              >
                <div className="flex items-center gap-2">
                  <NodeIcon kind={node.kind} status={node.status} />
                  <span className="truncate text-xs font-semibold">{node.label}</span>
                </div>
                <p className="mt-1 truncate text-[11px] opacity-85">{node.subtitle}</p>
              </button>
              {index < nodes.length - 1 && (
                <>
                  <ArrowDown className="my-0.5 h-3.5 w-3.5 shrink-0 text-[#F5D76A]/70 lg:hidden" aria-hidden="true" />
                  <ArrowRight className="mx-0.5 hidden h-3.5 w-3.5 shrink-0 text-[#F5D76A]/70 lg:block" aria-hidden="true" />
                </>
              )}
            </li>
          );
        })}
      </ol>

      {active && (
        <div className="mt-4 rounded-lg border border-[#7A5200] bg-[#2B1D00] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#FFF3C2]">{active.label}</span>
              <span className="font-mono text-[#F5D76A]">actor:{active.actor}</span>
              {active.toolName && <span className="font-mono text-[#F5D76A]">tool:{active.toolName}</span>}
              {active.checkpointId && <span className="font-mono text-[#F5D76A]">ckpt:{active.checkpointId}</span>}
              {typeof active.durationMs === 'number' && (
                <span className="font-mono text-[#F5D76A]/85">{active.durationMs} ms</span>
              )}
            </div>
            <span className="font-medium text-[#F5D76A]">{STATUS_LABEL[active.status]}</span>
          </div>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[#FFF3C2]/90">
            {active.detail}
          </pre>
        </div>
      )}
    </div>
  );
}
