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

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="apple-surface space-y-4 rounded-2xl p-4 md:rounded-3xl md:p-6"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-2 border-b border-[var(--cc-border-subtle)] pb-4 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-2/3 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
            <div className="h-3 w-1/3 animate-pulse rounded-full bg-[var(--cc-skeleton-soft)]" />
          </div>
          <div className="h-6 w-20 shrink-0 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
        </div>
      ))}
    </div>
  );
}
