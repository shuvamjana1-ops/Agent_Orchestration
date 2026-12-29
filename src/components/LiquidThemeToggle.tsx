import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../lib/theme';

export function LiquidThemeToggle({
  theme,
  onToggle,
  compact = false,
  fullWidth = false,
  showLabel = true,
}: {
  theme: ThemeMode;
  onToggle: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  compact?: boolean;
  fullWidth?: boolean;
  showLabel?: boolean;
}) {
  const shouldReduceMotion = useReducedMotion();
  const isLight = theme === 'light';
  const [pulseCount, setPulseCount] = useState(0);

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    setPulseCount((c) => c + 1);
    onToggle(event);
  };

  // Collapsed desktop sidebar icon-only pill toggle
  if (compact) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isLight}
        aria-label={isLight ? 'Light mode on. Switch to dark mode' : 'Dark mode on. Switch to light mode'}
        title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        onClick={handleClick}
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-track)] p-1 transition-colors hover:border-[var(--cc-border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]"
      >
        <motion.span
          key={pulseCount}
          initial={shouldReduceMotion ? false : { scale: 0.85, rotate: isLight ? -30 : 30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 420, damping: 24 }
          }
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cc-primary)] text-[var(--cc-primary-text)] shadow-sm"
        >
          {isLight ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </motion.span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={isLight ? 'Light mode on. Switch to dark mode' : 'Dark mode on. Switch to light mode'}
      onClick={handleClick}
      className={`group inline-flex min-h-[48px] items-center gap-3 rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] px-3 text-[14px] font-medium text-[var(--cc-text)] transition-colors hover:border-[var(--cc-border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] ${
        fullWidth ? 'w-full justify-between' : 'justify-center'
      }`}
    >
      {showLabel && (
        <span className="truncate whitespace-nowrap text-[14px] font-medium text-[var(--cc-text)]">
          {isLight ? 'Light mode' : 'Dark mode'}
        </span>
      )}

      {/* Liquid pill track with sliding droplet thumb */}
      <span
        aria-hidden="true"
        className="relative inline-flex h-8 w-[60px] shrink-0 items-center overflow-hidden rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface-track)] p-1 shadow-inner"
      >
        {/* Subtle liquid fill wash that glides behind the droplet */}
        <motion.span
          initial={false}
          animate={{
            x: isLight ? 0 : -28,
            opacity: isLight ? 0.28 : 0.14,
          }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 320, damping: 28 }
          }
          className="pointer-events-none absolute inset-y-0 left-0 w-full rounded-full bg-[var(--cc-primary)]"
        />

        {/* Quiet background icons in the track */}
        <span className="pointer-events-none relative z-0 flex w-full items-center justify-between px-1">
          <Moon
            className={`h-3.5 w-3.5 transition-opacity duration-200 ${
              isLight ? 'text-[var(--cc-text-secondary)] opacity-60' : 'opacity-0'
            }`}
          />
          <Sun
            className={`h-3.5 w-3.5 transition-opacity duration-200 ${
              isLight ? 'opacity-0' : 'text-[var(--cc-text-secondary)] opacity-60'
            }`}
          />
        </span>

        {/* Liquid droplet thumb with elastic stretch on toggle */}
        <motion.span
          initial={false}
          animate={{
            x: isLight ? 28 : 0,
            scaleX: shouldReduceMotion || pulseCount === 0 ? 1 : [1, 1.28, 0.96, 1],
            scaleY: shouldReduceMotion || pulseCount === 0 ? 1 : [1, 0.88, 1.03, 1],
          }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : {
                  x: { type: 'spring', stiffness: 420, damping: 28, mass: 0.72 },
                  scaleX: { duration: 0.34, times: [0, 0.32, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
                  scaleY: { duration: 0.34, times: [0, 0.32, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
                }
          }
          className="cc-liquid-toggle-thumb absolute left-1 top-1 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--cc-primary)] text-[var(--cc-primary-text)] shadow-sm"
        >
          <motion.span
            key={theme}
            initial={shouldReduceMotion ? false : { opacity: 0, rotate: isLight ? -60 : 60, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="flex items-center justify-center"
          >
            {isLight ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </motion.span>
        </motion.span>
      </span>
    </button>
  );
}
