import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';

export type ConfirmButtonState = 'idle' | 'loading' | 'success' | 'error';

function AnimatedCheck() {
  const shouldReduceMotion = useReducedMotion();
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <motion.path
        d="M5 13l4.5 4.5L19 7"
        initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
        }
      />
    </svg>
  );
}

function MorphSpinner() {
  const shouldReduceMotion = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      animate={shouldReduceMotion ? undefined : { rotate: 360 }}
      transition={
        shouldReduceMotion
          ? { duration: 0 }
          : { duration: 0.72, repeat: Infinity, ease: 'linear' }
      }
      className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function ConfirmMorphButton({
  state,
  idleLabel,
  loadingLabel,
  successLabel,
  errorLabel = 'Try again',
  type = 'button',
  disabled = false,
  onClick,
  variant = 'primary',
  className = '',
  children,
}: {
  state: ConfirmButtonState;
  idleLabel: string;
  loadingLabel: string;
  successLabel: string;
  errorLabel?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  className?: string;
  children?: ReactNode;
}) {
  const shouldReduceMotion = useReducedMotion();
  const isBusy = state === 'loading';
  const isSuccess = state === 'success';
  const isError = state === 'error';

  const variantClasses = isSuccess
    ? 'border border-[var(--cc-success-border)] bg-[var(--cc-success-bg)] text-[var(--cc-success-text)]'
    : variant === 'primary'
      ? 'apple-primary-btn'
      : variant === 'danger'
        ? 'border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)] hover:opacity-90'
        : 'apple-secondary-btn';

  const announcement =
    state === 'loading'
      ? loadingLabel
      : state === 'success'
        ? successLabel
        : state === 'error'
          ? errorLabel
          : '';

  return (
    <button
      type={type}
      disabled={disabled || isBusy}
      aria-busy={isBusy}
      onClick={onClick}
      className={`relative inline-flex min-h-[48px] items-center justify-center overflow-hidden rounded-full px-6 text-[15px] font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-surface)] disabled:cursor-not-allowed disabled:opacity-60 md:min-h-[44px] md:text-[14px] ${variantClasses} ${className}`}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      <AnimatePresence mode="wait" initial={false}>
        {state === 'idle' && (
          <motion.span
            key="idle"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4, scale: 0.96 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
            }
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {children ?? idleLabel}
          </motion.span>
        )}

        {state === 'loading' && (
          <motion.span
            key="loading"
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.85 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
            }
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <MorphSpinner />
            <span>{loadingLabel}</span>
          </motion.span>
        )}

        {state === 'success' && (
          <motion.span
            key="success"
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.92 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <AnimatedCheck />
            <span>{successLabel}</span>
          </motion.span>
        )}

        {isError && (
          <motion.span
            key="error"
            initial={shouldReduceMotion ? false : { opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: [0, -3, 3, -2, 0] }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.95 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
            }
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorLabel}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
