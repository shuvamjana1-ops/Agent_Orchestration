import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import {
  AlertTriangle,
  Check,
  Inbox,
  Pencil,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { api, ApiError } from '../api';
import type { ReviewAction, ReviewItem } from '../types';
import { ErrorNotice, ListSkeleton } from './StatusBadge';

export function ReviewInboxView({
  onOpenRun,
  onPendingCountChange,
}: {
  onOpenRun: (runId: string) => void;
  onPendingCountChange: (count: number) => void;
}) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [filter, setFilter] = useState<'pending' | 'decided' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const shouldReduceMotion = useReducedMotion();

  const load = async () => {
    try {
      const [shown, pending] = await Promise.all([
        api.listReviews(filter),
        api.listReviews('pending'),
      ]);
      setItems(shown);
      onPendingCountChange(pending.length);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load review inbox.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filter]);

  const decide = async (item: ReviewItem, action: ReviewAction) => {
    setError(null);
    setNotice(null);
    if (action === 'edit' && !(edits[item.id] ?? '').trim()) {
      setError('Enter updated safe task instructions before clicking "Edit instructions".');
      return;
    }
    setBusyId(item.id);
    try {
      await api.submitReviewDecision(
        item.id,
        {
          action,
          reviewer_note: notes[item.id] ?? '',
          edited_instructions: action === 'edit' ? edits[item.id] ?? '' : undefined,
        },
        crypto.randomUUID(),
      );
      setNotice(
        action === 'reject'
          ? `Rejected run ${item.run_id}. No further steps will execute.`
          : `Recorded "${action}" decision — resuming run ${item.run_id} from checkpoint.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record decision.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading level={1} className="text-2xl font-semibold tracking-tight text-[var(--cc-text)]">
            Review inbox
          </Heading>
          <Text color="secondary" className="mt-1 block text-sm text-[var(--cc-text-secondary)]">
            Inspect why a run paused, review checkpoint context, and choose approve, edit, retry, or reject to resume safely.
          </Text>
        </div>
        <LayoutGroup id="reviews-filter-group">
          <div
            role="group"
            aria-label="Filter reviews by state"
            className="relative flex gap-1 rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface)] p-1 shadow-[var(--cc-inset-shadow)]"
          >
            {(['pending', 'decided', 'all'] as const).map((st) => {
              const active = filter === st;
              return (
                <motion.button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(st)}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                  className={`relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] ${
                    active
                      ? 'font-semibold text-[var(--cc-primary-text)]'
                      : 'text-[var(--cc-text)] hover:text-[var(--cc-accent)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="reviews-filter-liquid"
                      aria-hidden="true"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 320, damping: 24, mass: 0.85 }
                      }
                      className="cc-liquid-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{st}</span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      {error && <ErrorNotice message={error} onRetry={load} />}
      {notice && (
        <Banner
          status="success"
          container="card"
          isDismissable
          onDismiss={() => setNotice(null)}
          title={notice}
        />
      )}

      {loading ? (
        <ListSkeleton rows={3} />
      ) : items.length === 0 ? (
        <Card padding={6} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <EmptyState
            icon={<Inbox className="h-8 w-8 text-[var(--cc-accent)]" aria-hidden="true" />}
            title={filter === 'pending' ? 'All caught up' : 'No matching reviews'}
            description={`No ${filter === 'all' ? '' : `${filter} `}review items right now.`}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card
              key={item.id}
              padding={5}
              className="cc-liquid-surface space-y-4 rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cc-text-secondary)]">
                  <Badge variant="neutral" label={item.reason_code} />
                  <span>&middot;</span>
                  <button
                    type="button"
                    onClick={() => onOpenRun(item.run_id)}
                    className="font-mono text-[var(--cc-accent)] underline decoration-[var(--cc-accent)]/55 hover:text-[var(--cc-text)]"
                  >
                    run:{item.run_id}
                  </button>
                </div>
                <Badge
                  variant={item.state === 'pending' ? 'yellow' : 'green'}
                  label={item.state === 'pending' ? 'Pending decision' : `Decided: ${item.decision}`}
                />
              </div>

              <Banner
                status={item.non_overridable ? 'error' : 'warning'}
                container="section"
                icon={
                  item.non_overridable ? (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )
                }
                title={item.non_overridable ? 'Policy block (non-overridable)' : 'Why this run paused'}
                description={
                  item.non_overridable
                    ? `${item.pause_reason} Tool allowlist policy cannot be bypassed — only Reject is allowed.`
                    : item.pause_reason
                }
                className={
                  item.non_overridable
                    ? 'border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]'
                    : undefined
                }
              />

              <dl className="grid gap-3 rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-[var(--cc-accent)]">
                    Task context
                  </dt>
                  <dd className="mt-1 text-[var(--cc-text)]">{item.context_summary}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-[var(--cc-accent)]">
                    Proposed next step
                  </dt>
                  <dd className="mt-1 text-[var(--cc-text)]">{item.proposed_action}</dd>
                </div>
                {Boolean(item.evidence?.checkpoint_id) && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-[var(--cc-accent)]">
                      Checkpoint evidence
                    </dt>
                    <dd className="mt-1 font-mono text-xs text-[var(--cc-text-muted)]">
                      checkpoint:{String(item.evidence.checkpoint_id)}
                      {item.evidence.thread_id ? ` · thread:${String(item.evidence.thread_id)}` : ''}
                      {typeof item.evidence.retry_count === 'number' ? ` · retries:${item.evidence.retry_count}` : ''}
                    </dd>
                  </div>
                )}
              </dl>

              {item.state === 'decided' ? (
                <Banner
                  status="success"
                  container="section"
                  title={`Recorded decision: ${item.decision}`}
                  description={item.reviewer_note ? `Reviewer note: "${item.reviewer_note}"` : undefined}
                />
              ) : (
                <div className="space-y-3 border-t border-[var(--cc-border-subtle)] pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`note-${item.id}`} className="block text-xs font-medium text-[var(--cc-text-secondary)]">
                        Reviewer note (optional)
                      </label>
                      <input
                        id={`note-${item.id}`}
                        type="text"
                        value={notes[item.id] ?? ''}
                        onChange={(e) => setNotes((m) => ({ ...m, [item.id]: e.target.value }))}
                        placeholder="Explain why you approved, edited, retried, or rejected…"
                        className="mt-1 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-3 py-2 text-sm text-[var(--cc-text)] placeholder:text-[var(--cc-placeholder)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
                      />
                    </div>
                    {item.allowed_actions.includes('edit') && (
                      <div>
                        <label htmlFor={`edit-${item.id}`} className="block text-xs font-medium text-[var(--cc-text-secondary)]">
                          Edited instructions (required for Edit)
                        </label>
                        <input
                          id={`edit-${item.id}`}
                          type="text"
                          value={edits[item.id] ?? ''}
                          onChange={(e) => setEdits((m) => ({ ...m, [item.id]: e.target.value }))}
                          placeholder="Updated safe task instructions…"
                          className="mt-1 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-3 py-2 text-sm text-[var(--cc-text)] placeholder:text-[var(--cc-placeholder)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {item.allowed_actions.includes('approve') && (
                      <Button
                        variant="primary"
                        size="sm"
                        isDisabled={busyId === item.id}
                        icon={<Check className="h-4 w-4" aria-hidden="true" />}
                        label="Approve & continue"
                        onClick={() => decide(item, 'approve')}
                      />
                    )}
                    {item.allowed_actions.includes('edit') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        isDisabled={busyId === item.id}
                        icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        label="Edit instructions"
                        onClick={() => decide(item, 'edit')}
                      />
                    )}
                    {item.allowed_actions.includes('retry') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        isDisabled={busyId === item.id}
                        icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        label="Retry step"
                        onClick={() => decide(item, 'retry')}
                      />
                    )}
                    {item.allowed_actions.includes('reject') && (
                      <Button
                        variant="destructive"
                        size="sm"
                        isDisabled={busyId === item.id}
                        icon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                        label="Reject run"
                        onClick={() => decide(item, 'reject')}
                      />
                    )}
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
