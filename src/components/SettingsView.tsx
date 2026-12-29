import { useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import type { PublicSettings } from '../types';
import { SettingsSkeleton } from './StatusBadge';

const PROVIDER_NAMES: Record<string, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
};

export function SettingsView({
  settings,
  health,
}: {
  settings: PublicSettings | null;
  health: {
    status: string;
    dependencies: Record<string, { status: string; detail: string }>;
  } | null;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!settings ? (
        <motion.div
          key="settings-loading"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <SettingsSkeleton />
        </motion.div>
      ) : (
        <motion.div
          key="settings-ready"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
          }
          className="mx-auto max-w-3xl space-y-6 md:py-6"
        >
      <header className="space-y-2">
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] sm:text-[32px]">
          Settings
        </h1>
        <p className="text-[15px] text-[var(--cc-text-secondary)]">
          Connected AI services, limits, and system status. API keys are managed securely on the server.
        </p>
      </header>

      {/* Primary settings section: AI services */}
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">AI services</h2>
        <div className="mt-4 divide-y divide-[var(--cc-border-subtle)]">
          {Object.entries(settings.providers).map(([name, info]) => (
            <div key={name} className="flex flex-wrap items-start justify-between gap-2 py-4">
              <div className="min-w-0 flex-1 space-y-2">
                <p className="break-words text-[15px] font-medium text-[var(--cc-text)]">
                  {PROVIDER_NAMES[name] ?? name}{' '}
                  <span className="break-all font-normal text-[var(--cc-text-secondary)]">
                    · {info.default_model}
                  </span>
                </p>
                {info.reason && (
                  <p className="break-words text-[13px] text-[var(--cc-text-secondary)]">{info.reason}</p>
                )}
              </div>
              <Badge
                variant={info.configured ? 'green' : 'yellow'}
                label={info.configured ? 'Ready' : 'Needs setup'}
                icon={
                  <StatusDot
                    variant={info.configured ? 'success' : 'warning'}
                    label={info.configured ? 'Ready' : 'Needs setup'}
                  />
                }
              />
            </div>
          ))}
        </div>
      </section>

      {/* Clean safety limits summary */}
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">Safety limits</h2>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Object.entries(settings.budgets).map(([key, val]) => (
            <div key={key} className="min-w-0 space-y-2 py-2">
              <dt className="break-words text-[12px] text-[var(--cc-text-secondary)]">
                {key.replaceAll('_', ' ')}
              </dt>
              <dd className="text-[20px] font-semibold tabular-nums text-[var(--cc-text)]">
                {val}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Technical details tucked neatly into a collapsible menu */}
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <button
          type="button"
          aria-expanded={showAdvanced}
          aria-controls="advanced-settings-panel"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="flex min-h-[48px] w-full items-center justify-between gap-2 text-left text-[15px] font-semibold text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px]"
        >
          <span>System status &amp; allowed actions</span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--cc-text-secondary)] transition-transform duration-200 ${
              showAdvanced ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <AnimatePresence initial={false}>
          {showAdvanced && (
            <motion.div
              id="advanced-settings-panel"
              initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, height: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
              }
              className="overflow-hidden"
            >
              <div className="space-y-4 border-t border-[var(--cc-border-subtle)] pt-4 md:space-y-6 md:pt-6">
                <div className="space-y-2">
                  <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
                    System status
                  </h3>
                  <p className="break-words text-[13px] text-[var(--cc-text-secondary)]">
                    {settings.runtime_label}
                  </p>
                  <div className="divide-y divide-[var(--cc-border-subtle)]">
                    {Object.entries(health?.dependencies ?? {}).map(([dep, info]) => (
                      <div
                        key={dep}
                        className="flex flex-wrap items-center justify-between gap-2 py-4 text-[13px] md:py-3"
                      >
                        <span className="break-all font-mono font-medium text-[var(--cc-text)]">{dep}</span>
                        <span className="break-words text-[var(--cc-text-secondary)]">{info.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[var(--cc-border-subtle)] pt-4 md:pt-6">
                  <h3 className="text-[14px] font-semibold text-[var(--cc-text)]">
                    Allowed low-risk actions
                  </h3>
                  <div className="divide-y divide-[var(--cc-border-subtle)]">
                    {settings.tools.map((tool) => (
                      <div key={tool.name} className="space-y-2 py-4 md:space-y-1 md:py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="break-all font-mono text-[13px] font-medium text-[var(--cc-text)]">
                            {tool.name}
                          </span>
                          <span className="text-[12px] capitalize text-[var(--cc-text-secondary)]">
                            {tool.risk_level} risk
                          </span>
                        </div>
                        <p className="break-words text-[13px] text-[var(--cc-text-secondary)]">
                          {tool.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
