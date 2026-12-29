import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { AlertTriangle } from 'lucide-react';
import type { RunStatus } from '../types';

const STATUS_META: Record<
  RunStatus,
  {
    label: string;
    badgeVariant: 'neutral' | 'blue' | 'yellow' | 'green' | 'red';
    dotVariant: 'neutral' | 'accent' | 'warning' | 'success' | 'error';
    pulsing?: boolean;
  }
> = {
  queued: {
    label: 'Waiting',
    badgeVariant: 'neutral',
    dotVariant: 'neutral',
  },
  running: {
    label: 'Working',
    badgeVariant: 'blue',
    dotVariant: 'accent',
    pulsing: true,
  },
  waiting_for_review: {
    label: 'Needs review',
    badgeVariant: 'yellow',
    dotVariant: 'warning',
    pulsing: true,
  },
  succeeded: {
    label: 'Done',
    badgeVariant: 'green',
    dotVariant: 'success',
  },
  failed: {
    label: 'Failed',
    badgeVariant: 'red',
    dotVariant: 'error',
  },
  cancelled: {
    label: 'Cancelled',
    badgeVariant: 'neutral',
    dotVariant: 'neutral',
  },
};

export function StatusBadge({ status }: { status: RunStatus }) {
  const cfg = STATUS_META[status] ?? STATUS_META.queued;
  return (
    <Badge
      variant={cfg.badgeVariant}
      label={cfg.label}
      icon={<StatusDot variant={cfg.dotVariant} label={cfg.label} isPulsing={cfg.pulsing} />}
      className="whitespace-nowrap"
    />
  );
}

export function ErrorNotice({
  message,
  recovery,
  onRetry,
}: {
  message: string;
  recovery?: string;
  onRetry?: () => void;
}) {
  return (
    <Banner
      status="error"
      container="card"
      icon={
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]"
          aria-hidden="true"
        />
      }
      title={message}
      description={recovery}
      endContent={
        onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="apple-secondary-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-full px-4 text-[14px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] sm:w-auto md:min-h-[44px] md:text-[13px]"
          >
            Try again
          </button>
        ) : undefined
      }
      className="rounded-2xl border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]"
    />
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Loading tasks"
      className="apple-surface overflow-hidden rounded-2xl md:rounded-3xl"
    >
      <span className="sr-only">Loading…</span>
      <ul className="divide-y divide-[var(--cc-border-subtle)]">
        {Array.from({ length: rows }).map((_, idx) => (
          <li
            key={idx}
            className="flex min-h-[64px] flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between md:px-6 md:py-4"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-3/4 max-w-md rounded-full" />
              <div className="cc-skeleton-bar h-3 w-1/2 max-w-[220px] rounded-full" />
            </div>
            <div className="cc-skeleton-bar cc-skeleton-bar--strong h-6 w-24 shrink-0 rounded-full" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RunDetailSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading task details" className="mx-auto max-w-3xl space-y-6 md:py-4">
      <span className="sr-only">Loading task details…</span>
      <div className="flex items-center justify-between gap-2">
        <div className="cc-skeleton-bar h-12 w-36 rounded-full md:h-11" />
        <div className="flex gap-2">
          <div className="cc-skeleton-bar h-12 w-24 rounded-full md:h-11" />
          <div className="cc-skeleton-bar h-12 w-12 rounded-full md:h-11 md:w-11" />
        </div>
      </div>
      <section className="apple-surface space-y-4 rounded-2xl p-4 md:space-y-6 md:rounded-3xl md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="cc-skeleton-bar cc-skeleton-bar--strong h-6 w-2/3 rounded-full" />
            <div className="cc-skeleton-bar h-3 w-48 rounded-full" />
          </div>
          <div className="cc-skeleton-bar cc-skeleton-bar--strong h-6 w-20 rounded-full" />
        </div>
        <div className="space-y-2 border-t border-[var(--cc-border-subtle)] pt-4 md:pt-6">
          <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-20 rounded-full" />
          <div className="cc-skeleton-bar h-4 w-full rounded-full" />
          <div className="cc-skeleton-bar h-4 w-5/6 rounded-full" />
          <div className="cc-skeleton-bar h-4 w-2/3 rounded-full" />
        </div>
      </section>
    </div>
  );
}

export function ReviewListSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div role="status" aria-live="polite" aria-label="Loading reviews" className="space-y-4 md:space-y-6">
      <span className="sr-only">Loading items needing review…</span>
      {Array.from({ length: cards }).map((_, idx) => (
        <section
          key={idx}
          className="apple-surface space-y-4 rounded-2xl p-4 md:space-y-6 md:rounded-3xl md:p-8"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="cc-skeleton-bar h-5 w-28 rounded-full" />
            <div className="cc-skeleton-bar h-4 w-32 rounded-full" />
          </div>
          <div className="cc-skeleton-bar h-16 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-2 md:gap-6">
            <div className="space-y-2">
              <div className="cc-skeleton-bar h-3 w-24 rounded-full" />
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-full rounded-full" />
            </div>
            <div className="space-y-2">
              <div className="cc-skeleton-bar h-3 w-28 rounded-full" />
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-4/5 rounded-full" />
            </div>
          </div>
          <div className="flex flex-col gap-2 border-t border-[var(--cc-border-subtle)] pt-4 sm:flex-row">
            <div className="cc-skeleton-bar cc-skeleton-bar--strong h-12 w-full rounded-full sm:w-44 md:h-11" />
            <div className="cc-skeleton-bar h-12 w-full rounded-full sm:w-36 md:h-11" />
          </div>
        </section>
      ))}
    </div>
  );
}

export function NotesListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Loading notes"
      className="apple-surface overflow-hidden rounded-2xl md:rounded-3xl"
    >
      <span className="sr-only">Loading notes…</span>
      <ul className="divide-y divide-[var(--cc-border-subtle)]">
        {Array.from({ length: rows }).map((_, idx) => (
          <li
            key={idx}
            className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between md:px-6 md:py-5"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-full max-w-lg rounded-full" />
              <div className="cc-skeleton-bar h-4 w-2/3 max-w-sm rounded-full" />
              <div className="cc-skeleton-bar h-3 w-40 rounded-full" />
            </div>
            <div className="cc-skeleton-bar h-12 w-full shrink-0 rounded-full sm:w-36 md:h-11" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SettingsSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading settings" className="mx-auto max-w-3xl space-y-6 md:py-6">
      <span className="sr-only">Loading settings…</span>
      <header className="space-y-2">
        <div className="cc-skeleton-bar cc-skeleton-bar--strong h-8 w-36 rounded-full" />
        <div className="cc-skeleton-bar h-4 w-full max-w-md rounded-full" />
      </header>
      <section className="apple-surface space-y-4 rounded-2xl p-4 md:rounded-3xl md:p-8">
        <div className="cc-skeleton-bar cc-skeleton-bar--strong h-5 w-28 rounded-full" />
        <div className="divide-y divide-[var(--cc-border-subtle)]">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 py-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="cc-skeleton-bar cc-skeleton-bar--strong h-4 w-48 rounded-full" />
                <div className="cc-skeleton-bar h-3 w-32 rounded-full" />
              </div>
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-6 w-20 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </section>
      <section className="apple-surface space-y-4 rounded-2xl p-4 md:rounded-3xl md:p-8">
        <div className="cc-skeleton-bar cc-skeleton-bar--strong h-5 w-32 rounded-full" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="space-y-2 py-2">
              <div className="cc-skeleton-bar h-3 w-24 rounded-full" />
              <div className="cc-skeleton-bar cc-skeleton-bar--strong h-6 w-12 rounded-full" />
            </div>
          ))}
        </div>
      </section>
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <div className="cc-skeleton-bar h-6 w-56 rounded-full" />
      </section>
    </div>
  );
}
