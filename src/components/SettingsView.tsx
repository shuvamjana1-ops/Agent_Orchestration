import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import type { PublicSettings } from '../types';

export function SettingsView({
  settings,
  health,
}: {
  settings: PublicSettings | null;
  health: { status: string; dependencies: Record<string, { status: string; detail: string }> } | null;
}) {
  if (!settings) {
    return (
      <Card padding={8} className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[#7A5200] bg-[#4A3200]">
        <Spinner size="md" />
        <Text color="secondary" className="text-sm text-[#F5D76A]">
          Loading configuration…
        </Text>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <Heading level={1} className="text-2xl font-semibold tracking-tight text-[#FFF3C2]">
          Settings
        </Heading>
        <Text color="secondary" className="mt-1 block text-sm text-[#F5D76A]">
          Provider availability, allowlisted tools, and enforced run budgets. API keys are configured strictly via server environment variables outside the UI.
        </Text>
      </div>

      <Card padding={5} className="rounded-xl border border-[#7A5200] bg-[#4A3200]">
        <Heading level={2} className="text-sm font-semibold text-[#FFF3C2]">
          Runtime &amp; dependency status
        </Heading>
        <Text color="secondary" className="mt-1 block text-xs text-[#F5D76A]/90">
          {settings.runtime_label}
        </Text>
        <div className="mt-3 divide-y divide-[#7A5200]/70">
          {Object.entries(health?.dependencies ?? {}).map(([dep, info]) => (
            <div key={dep} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-mono text-xs font-medium text-[#F5D76A]">{dep}</span>
              <span className="text-xs text-[#FFF3C2]/90">{info.detail}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card padding={5} className="rounded-xl border border-[#7A5200] bg-[#4A3200]">
        <Heading level={2} className="text-sm font-semibold text-[#FFF3C2]">
          Model providers
        </Heading>
        <div className="mt-3 divide-y divide-[#7A5200]/70">
          {Object.entries(settings.providers).map(([name, info]) => (
            <div key={name} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium text-[#FFF3C2]">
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
                  <span className="font-mono text-xs font-normal text-[#F5D76A]">
                    ({info.default_model})
                  </span>
                </p>
                {info.models && info.models.length > 1 && (
                  <p className="mt-0.5 font-mono text-[11px] text-[#FFF3C2]/75">
                    Models: {info.models.join(', ')}
                  </p>
                )}
                {info.reason && <p className="mt-0.5 text-xs text-[#F5D76A]/85">{info.reason}</p>}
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

      <Card padding={5} className="rounded-xl border border-[#7A5200] bg-[#4A3200]">
        <Heading level={2} className="text-sm font-semibold text-[#FFF3C2]">
          Allowlisted low-risk tools
        </Heading>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {settings.tools.map((tool) => (
            <div key={tool.name} className="rounded-lg border border-[#7A5200] bg-[#2B1D00] p-3">
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono text-xs font-semibold text-[#F5D76A]">{tool.name}</code>
                <span className="text-xs capitalize text-[#F5D76A]/80">{tool.risk_level} risk</span>
              </div>
              <p className="mt-1.5 text-xs text-[#FFF3C2]/85">{tool.description}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card padding={5} className="rounded-xl border border-[#7A5200] bg-[#4A3200]">
        <Heading level={2} className="text-sm font-semibold text-[#FFF3C2]">
          Enforced run budgets
        </Heading>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.entries(settings.budgets).map(([key, val]) => (
            <div key={key} className="rounded-lg border border-[#7A5200] bg-[#2B1D00] p-3">
              <dt className="font-mono text-[11px] text-[#F5D76A]">{key}</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-[#FFF3C2]">{val}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
