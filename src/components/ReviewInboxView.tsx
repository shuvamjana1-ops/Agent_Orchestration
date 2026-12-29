import { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { api, ApiError } from '../api';
import type { ReviewAction, ReviewItem } from '../types';
import { ConfirmMorphButton, type ConfirmButtonState } from './ConfirmMorphButton';
import { ErrorNotice, ReviewListSkeleton } from './StatusBadge';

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
  const [actionState, setActionState] = useState<{
    id: string;
    action: ReviewAction;
    state: ConfirmButtonState;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshTimerRef = useRef<number | null>(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const getButtonState = (itemId: string, action: ReviewAction): ConfirmButtonState =>
    actionState && actionState.id === itemId && actionState.action === action
      ? actionState.state
      : 'idle';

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
      setError(err instanceof ApiError ? err.message : 'Could not load items needing review.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filter]);

  const decide = async (item: ReviewItem, action: ReviewAction) => {
    if (busyId === item.id) return;
    setError(null);
    setNotice(null);
    if (action === 'edit' && !(edits[item.id] ?? '').trim()) {
      setActionState({ id: item.id, action, state: 'error' });
      setError('Please write updated instructions before choosing "Update & continue".');
      return;
    }
    setBusyId(item.id);
    setActionState({ id: item.id, action, state: 'loading' });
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
      setActionState({ id: item.id, action, state: 'success' });
      setNotice(
        action === 'reject'
          ? 'Task stopped. Nothing else will run.'
          : 'Decision saved. Continuing the task now.',
      );
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(
        () => {
          refreshTimerRef.current = null;
          void load().finally(() => {
            setActionState(null);
            setBusyId(null);
          });
        },
        shouldReduceMotion ? 250 : 650,
      );
    } catch (err) {
      setActionState({ id: item.id, action, state: 'error' });
      setError(err instanceof ApiError ? err.message : 'Could not save your decision.');
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 md:py-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] sm:text-[32px]">
            Needs review
          </h1>
          <p className="text-[15px] text-[var(--cc-text-secondary)]">
            Tasks that paused to ask your approval.
          </p>
        </div>

        <LayoutGroup id="review-filter-group">
          <div
            role="group"
            aria-label="Filter review items"
            className="grid w-full grid-cols-3 gap-2 rounded-2xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] p-1 sm:inline-flex sm:w-auto sm:gap-1 sm:rounded-full"
          >
            {([
              ['pending', 'Waiting'],
              ['decided', 'Reviewed'],
              ['all', 'All'],
            ] as const).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(key)}
                  className={`relative min-h-[48px] whitespace-nowrap rounded-xl px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] sm:min-h-[40px] sm:rounded-full sm:px-4 ${
                    active
                      ? 'font-semibold text-[var(--cc-primary-text)]'
                      : 'text-[var(--cc-text)] hover:text-[var(--cc-text-secondary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="review-filter-pill"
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

      <AnimatePresence mode="wait" initial={false}>
        {loading ? (
          <motion.div
            key="reviews-loading"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
          >
            <ReviewListSkeleton cards={2} />
          </motion.div>
        ) : items.length === 0 ? (
          <motion.section
            key="reviews-empty"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="apple-surface flex flex-col items-center gap-4 rounded-2xl p-6 text-center md:gap-3 md:rounded-3xl md:p-12"
          >
            <CheckCircle2 className="h-8 w-8 text-[var(--cc-text-secondary)]" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">
              {filter === 'pending' ? 'You are all caught up' : 'Nothing here yet'}
            </h2>
            <p className="max-w-sm text-[14px] text-[var(--cc-text-secondary)]">
              {filter === 'pending'
                ? 'No tasks are waiting for your approval right now.'
                : 'Reviewed tasks will show up here for your records.'}
            </p>
          </motion.section>
        ) : (
          <motion.div
            key={`reviews-list-${filter}`}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="space-y-4 md:space-y-6"
          >
            {items.map((item) => (
              <section
                key={item.id}
                className="apple-surface space-y-4 rounded-2xl p-4 md:space-y-6 md:rounded-3xl md:p-8"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRun(item.run_id)}
                    className="inline-flex min-h-[48px] items-center text-[14px] font-medium text-[var(--cc-accent)] underline underline-offset-4 hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:text-[13px]"
                  >
                    Open full task
                  </button>
                  <span className="text-[13px] font-medium text-[var(--cc-text-secondary)]">
                    {item.state === 'pending' ? 'Waiting for decision' : `Reviewed: ${item.decision}`}
                  </span>
                </div>

                <Banner
                  status={item.non_overridable ? 'error' : 'warning'}
                  container="section"
                  icon={
                    item.non_overridable ? (
                      <ShieldAlert
                        className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )
                  }
                  title={item.non_overridable ? 'Blocked for safety' : 'Why this task paused'}
                  description={
                    item.non_overridable
                      ? `${item.pause_reason} Safety rules cannot be overridden here — you can only stop this task.`
                      : item.pause_reason
                  }
                  className={
                    item.non_overridable
                      ? 'rounded-2xl border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]'
                      : undefined
                  }
                />

                <div className="grid gap-4 sm:grid-cols-2 md:gap-6">
                  <div className="space-y-2">
                    <p className="text-[12px] font-medium text-[var(--cc-text-secondary)]">
                      What you asked
                    </p>
                    <p className="break-words text-[14px] leading-relaxed text-[var(--cc-text)]">
                      {item.context_summary}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[12px] font-medium text-[var(--cc-text-secondary)]">
                      Proposed next step
                    </p>
                    <p className="break-words text-[14px] leading-relaxed text-[var(--cc-text)]">
                      {item.proposed_action}
                    </p>
                  </div>
                </div>

                {item.state === 'decided' ? (
                  <div className="border-t border-[var(--cc-border-subtle)] pt-4 text-[14px] text-[var(--cc-text)]">
                    <span className="font-medium capitalize">{item.decision}</span>
                    {item.reviewer_note ? (
                      <span className="text-[var(--cc-text-secondary)]">
                        {' '}
                        · “{item.reviewer_note}”
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-4 border-t border-[var(--cc-border-subtle)] pt-4 md:pt-6">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <label
                          htmlFor={`note-${item.id}`}
                          className="block text-[13px] font-medium text-[var(--cc-text-secondary)]"
                        >
                          Add a note (optional)
                        </label>
                        <input
                          id={`note-${item.id}`}
                          type="text"
                          value={notes[item.id] ?? ''}
                          onChange={(e) => {
                            setNotes((m) => ({ ...m, [item.id]: e.target.value }));
                            if (actionState?.id === item.id && actionState.state === 'error') {
                              setActionState(null);
                            }
                          }}
                          placeholder="Why you chose this…"
                          className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
                        />
                      </div>
                      {item.allowed_actions.includes('edit') && (
                        <div className="space-y-2">
                          <label
                            htmlFor={`edit-${item.id}`}
                            className="block text-[13px] font-medium text-[var(--cc-text-secondary)]"
                          >
                            Updated instructions (optional)
                          </label>
                          <input
                            id={`edit-${item.id}`}
                            type="text"
                            value={edits[item.id] ?? ''}
                            onChange={(e) => {
                              setEdits((m) => ({ ...m, [item.id]: e.target.value }));
                              if (actionState?.id === item.id && actionState.state === 'error') {
                                setActionState(null);
                              }
                            }}
                            placeholder="Rewrite what you want instead…"
                            className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
                          />
                        </div>
                      )}
                    </div>

                    {/* One clear primary action + aligned secondary choices (48px, 8px gap on mobile) */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center md:gap-3 md:pt-2">
                      {item.allowed_actions.includes('approve') && (
                        <ConfirmMorphButton
                          variant="primary"
                          state={getButtonState(item.id, 'approve')}
                          disabled={busyId === item.id && actionState?.action !== 'approve'}
                          onClick={() => void decide(item, 'approve')}
                          idleLabel="Approve & continue"
                          loadingLabel="Approving…"
                          successLabel="Approved"
                          errorLabel="Try again"
                          className="w-full sm:w-auto"
                        />
                      )}
                      {item.allowed_actions.includes('edit') && (
                        <ConfirmMorphButton
                          variant="secondary"
                          state={getButtonState(item.id, 'edit')}
                          disabled={busyId === item.id && actionState?.action !== 'edit'}
                          onClick={() => void decide(item, 'edit')}
                          idleLabel="Update & continue"
                          loadingLabel="Updating…"
                          successLabel="Updated"
                          errorLabel="Try again"
                          className="w-full px-5 font-medium sm:w-auto"
                        />
                      )}
                      {item.allowed_actions.includes('retry') && (
                        <ConfirmMorphButton
                          variant="secondary"
                          state={getButtonState(item.id, 'retry')}
                          disabled={busyId === item.id && actionState?.action !== 'retry'}
                          onClick={() => void decide(item, 'retry')}
                          idleLabel="Try again"
                          loadingLabel="Retrying…"
                          successLabel="Retrying task"
                          errorLabel="Try again"
                          className="w-full px-5 font-medium sm:w-auto"
                        />
                      )}
                      {item.allowed_actions.includes('reject') && (
                        <ConfirmMorphButton
                          variant="danger"
                          state={getButtonState(item.id, 'reject')}
                          disabled={busyId === item.id && actionState?.action !== 'reject'}
                          onClick={() => void decide(item, 'reject')}
                          idleLabel="Stop task"
                          loadingLabel="Stopping…"
                          successLabel="Task stopped"
                          errorLabel="Try again"
                          className="w-full px-5 font-medium sm:w-auto"
                        />
                      )}
                    </div>
                  </div>
                )}
              </section>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
