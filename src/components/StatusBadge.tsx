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
