import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { StatusDot } from '@astryxdesign/core/StatusDot';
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
    label: 'Queued',
    badgeVariant: 'neutral',
    dotVariant: 'neutral',
  },
  running: {
    label: 'Running',
    badgeVariant: 'blue',
    dotVariant: 'accent',
    pulsing: true,
  },
  waiting_for_review: {
    label: 'Waiting for review',
    badgeVariant: 'yellow',
    dotVariant: 'warning',
    pulsing: true,
  },
  succeeded: {
    label: 'Succeeded',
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
      title={message}
      description={recovery}
      endContent={
        onRetry ? (
          <Button variant="secondary" size="sm" label="Retry" onClick={onRetry} />
        ) : undefined
      }
      className="border border-rose-400/55"
    />
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading items"
      className="space-y-3 rounded-xl border border-[#7A5200] bg-[#4A3200] p-5"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-2.5 border-b border-[#7A5200]/60 pb-3 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-2/3 animate-pulse rounded bg-[#7A5200]/60" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-[#7A5200]/40" />
          </div>
          <div className="h-6 w-24 shrink-0 animate-pulse rounded-full bg-[#7A5200]/55" />
        </div>
      ))}
    </div>
  );
}
