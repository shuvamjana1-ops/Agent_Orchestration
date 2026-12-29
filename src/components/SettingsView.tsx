import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import type { PublicSettings } from '../types';
import { ListSkeleton } from './StatusBadge';

export function SettingsView({
  settings,
  health,
}: {
  settings: PublicSettings | null;
  health: { status: string; dependencies: Record<string, { status: string; detail: string }> } | null;
}) {
  if (!settings) {
    return <ListSkeleton rows={4} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <Heading level={1} className="text-2xl font-semibold tracking-tight text-[var(--cc-text)]">
          Settings
        </Heading>
        <Text color="secondary" className="mt-1 block text-sm text-[var(--cc-text-secondary)]">
          Provider availability, allowlisted tools, and enforced run budgets. API keys are configured strictly via server environment variables outside the UI.
        </Text>
      </div>

      <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <Heading level={2} className="text-sm font-semibold text-[var(--cc-text)]">
          Runtime &amp; dependency status
        </Heading>
        <Text color="secondary" className="mt-1 block text-xs text-[var(--cc-text-secondary)]">
          {settings.runtime_label}
        </Text>
        <div className="mt-3 divide-y divide-[var(--cc-border-subtle)]">
          {Object.entries(health?.dependencies ?? {}).map(([dep, info]) => (
            <div key={dep} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-mono text-xs font-medium text-[var(--cc-accent)]">{dep}</span>
              <span className="text-xs text-[var(--cc-text-muted)]">{info.detail}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <Heading level={2} className="text-sm font-semibold text-[var(--cc-text)]">
          Model providers
        </Heading>
        <div className="mt-3 divide-y divide-[var(--cc-border-subtle)]">
          {Object.entries(settings.providers).map(([name, info]) => (
            <div key={name} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium text-[var(--cc-text)]">
                  <span>
                    {name === 'openai'
                      ? 'OpenAI'
                      : name === 'gemini'
                        ? 'Gemini'
                        : name === 'groq'
                          ? 'Groq'
                          : name === 'openrouter'
                            ? 'OpenRouter'
                            : name}
                  </span>{' '}
                  <span className="font-mono text-xs font-normal text-[var(--cc-accent)]">
                    ({info.default_model})
                  </span>
                </p>
                {info.models && info.models.length > 1 && (
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--cc-text-muted)]">
                    Models: {info.models.join(', ')}
                  </p>
                )}
                {info.reason && <p className="mt-0.5 text-xs text-[var(--cc-text-secondary)]">{info.reason}</p>}
              </div>
              <Badge
                variant={info.configured ? 'green' : 'yellow'}
                label={info.configured ? 'Available' : 'Not configured'}
                icon={
                  <StatusDot
                    variant={info.configured ? 'success' : 'warning'}
                    label={info.configured ? 'Available' : 'Not configured'}
                  />
                }
              />
            </div>
          ))}
        </div>
      </Card>

      <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <Heading level={2} className="text-sm font-semibold text-[var(--cc-text)]">
          Allowlisted low-risk tools
        </Heading>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {settings.tools.map((tool) => (
            <div key={tool.name} className="rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-3">
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono text-xs font-semibold text-[var(--cc-accent)]">{tool.name}</code>
                <span className="text-xs capitalize text-[var(--cc-text-secondary)]">{tool.risk_level} risk</span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--cc-text-muted)]">{tool.description}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <Heading level={2} className="text-sm font-semibold text-[var(--cc-text)]">
          Enforced run budgets
        </Heading>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.entries(settings.budgets).map(([key, val]) => (
            <div key={key} className="rounded-xl border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] p-3">
              <dt className="font-mono text-[11px] text-[var(--cc-accent)]">{key}</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-[var(--cc-text)]">{val}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
