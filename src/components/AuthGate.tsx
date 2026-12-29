import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banner } from '@astryxdesign/core/Banner';
import { Spinner } from '@astryxdesign/core/Spinner';
import { AlertTriangle, Lock, Moon, Sun, WifiOff } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import type { ThemeMode } from '../lib/theme';
import { BrandLogo } from './BrandLogo';

function getAuthErrorMessage(error: unknown): { title: string; recovery: string } {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  if (code === 'auth/popup-closed-by-user') {
    return {
      title: 'Sign-in cancelled',
      recovery: 'The Google window was closed early. Tap "Continue with Google" to try again.',
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      title: 'Popup blocked',
      recovery: 'Allow popups for this site in your browser settings, then try again.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      title: 'You appear to be offline',
      recovery: 'Check your internet connection and try again.',
    };
  }
  return {
    title: 'Could not sign in right now',
    recovery: 'Please make sure popups are allowed and try again in a moment.',
  };
}

export function AuthLoadingScreen() {
  return (
    <div
      data-astryx-theme="neutral"
      className="apple-screen cc-liquid-canvas flex min-h-screen items-center justify-center pb-[max(var(--space-lg),var(--safe-bottom))] pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-[max(var(--space-lg),var(--safe-top))] text-[var(--cc-text)]"
    >
      <div className="apple-surface flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl p-6 text-center md:p-8">
        <BrandLogo size={44} />
        <Spinner size="md" />
        <p className="text-[15px] font-medium text-[var(--cc-text)]">Opening your workspace…</p>
      </div>
    </div>
  );
}

export function AuthGate({
  sessionExpired,
  offline,
  theme,
  onToggleTheme,
  themeAnnouncement,
}: {
  sessionExpired?: boolean;
  offline?: boolean;
  theme?: ThemeMode;
  onToggleTheme?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  themeAnnouncement?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; recovery: string } | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const handleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-astryx-theme="neutral"
      className="apple-screen cc-liquid-canvas flex min-h-screen flex-col items-center justify-center gap-6 pb-[max(var(--space-lg),var(--safe-bottom))] pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-[max(var(--space-lg),var(--safe-top))] text-[var(--cc-text)] md:px-4 md:py-10"
    >
      <span role="status" aria-live="polite" className="sr-only">
        {themeAnnouncement ?? ''}
      </span>
      {onToggleTheme && (
        <div className="flex w-full max-w-md justify-end md:fixed md:right-4 md:top-4 md:w-auto">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={theme === 'light'}
            className="apple-secondary-btn inline-flex min-h-[48px] items-center gap-2 rounded-full px-4 text-[14px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] md:min-h-[44px] md:text-[13px]"
          >
            <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme ?? 'dark'}
                  initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.65, rotate: -45 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.65, rotate: 45 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="flex items-center justify-center"
                >
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )}
                </motion.span>
              </AnimatePresence>
            </span>
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      )}

      <section className="apple-surface w-full max-w-md space-y-6 rounded-3xl p-6 md:p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <BrandLogo size={48} />
          <div className="space-y-2">
            <h1 className="text-[24px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] md:text-[26px]">
              Welcome back
            </h1>
            <p className="text-[15px] leading-relaxed text-[var(--cc-text-secondary)]">
              Sign in with Google to ask questions, review paused tasks, and view your saved notes.
            </p>
          </div>
        </div>

        {offline && (
          <Banner
            status="warning"
            container="section"
            icon={<WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="You are offline"
            description="Reconnect to the internet to sign in."
          />
        )}

        {sessionExpired && !error && (
          <Banner
            status="warning"
            container="section"
            icon={<AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="Session ended"
            description="Please sign in again to pick up where you left off."
          />
        )}

        {error && (
          <Banner
            status="error"
            container="section"
            icon={
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]"
                aria-hidden="true"
              />
            }
            title={error.title}
            description={error.recovery}
            className="rounded-2xl border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]"
          />
        )}

        <button
          type="button"
          disabled={busy || Boolean(offline)}
          onClick={() => void handleSignIn()}
          className="apple-primary-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-full px-6 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-surface)]"
        >
          {busy ? 'Opening Google…' : 'Continue with Google'}
        </button>

        <p className="flex items-center justify-center gap-2 border-t border-[var(--cc-border-subtle)] pt-4 text-center text-[12px] text-[var(--cc-text-secondary)]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Your tasks and notes stay private to your account.</span>
        </p>
      </section>
    </div>
  );
}
