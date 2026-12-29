import { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { AlertTriangle, Lock, LogIn, Moon, ShieldCheck, Sun, WifiOff } from 'lucide-react';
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
      recovery: 'The Google sign-in popup was closed before completing. Click "Sign in with Google" to try again.',
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      title: 'Popup blocked by browser',
      recovery: 'Allow popups for this site in your browser settings, then click "Sign in with Google" again.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      title: 'You appear to be offline',
      recovery: 'Check your internet connection and retry signing in.',
    };
  }
  return {
    title: 'Could not sign in right now',
    recovery: 'Verify your browser allows Google sign-in popups and try again in a moment.',
  };
}

export function AuthLoadingScreen() {
  return (
    <div
      data-astryx-theme="neutral"
      className="cc-liquid-canvas flex min-h-screen items-center justify-center px-4 text-[var(--cc-text)]"
    >
      <Card
        padding={8}
        className="cc-liquid-surface flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)] text-center"
      >
        <BrandLogo size={44} />
        <Spinner size="md" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-[var(--cc-text)]">Checking your session…</p>
          <p className="text-xs text-[var(--cc-text-secondary)]">
            Verifying your account before opening your workspace.
          </p>
        </div>
      </Card>
    </div>
  );
}

export function AuthGate({
  sessionExpired,
  offline,
  theme,
  onToggleTheme,
}: {
  sessionExpired?: boolean;
  offline?: boolean;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; recovery: string } | null>(null);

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
      className="cc-liquid-canvas flex min-h-screen items-center justify-center px-4 py-10 text-[var(--cc-text)]"
    >
      {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="fixed right-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface)] px-3 py-1.5 text-xs font-medium text-[var(--cc-text)] transition-colors hover:border-[var(--cc-border-focus)] hover:text-[var(--cc-accent)]"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-3.5 w-3.5 text-[var(--cc-accent)]" aria-hidden="true" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-[var(--cc-accent)]" aria-hidden="true" />
              <span>Dark</span>
            </>
          )}
        </button>
      )}
      <Card
        padding={8}
        className="cc-liquid-surface w-full max-w-md space-y-6 rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]"
      >
        <div className="flex items-center gap-3">
          <BrandLogo size={44} />
          <div className="min-w-0">
            <Heading level={1} className="text-xl font-semibold tracking-tight text-[var(--cc-text)]">
              Agent Orchestration
            </Heading>
            <Text color="secondary" className="block text-xs text-[var(--cc-text-secondary)]">
              Supervised multi-agent workspace
            </Text>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-[var(--cc-text-muted)]">
          Sign in with Google to open your private runs, human review inbox, and scoped long-term memory. All records are saved securely to your account.
        </p>

        {offline && (
          <Banner
            status="warning"
            container="section"
            icon={<WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="You are offline"
            description="Reconnect to the internet before signing in."
          />
        )}

        {sessionExpired && !error && (
          <Banner
            status="warning"
            container="section"
            icon={<AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />}
            title="Your session expired"
            description="Sign in again with Google to pick up where you left off."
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
            className="border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]"
          />
        )}

        <Button
          variant="primary"
          size="md"
          isLoading={busy}
          isDisabled={busy || Boolean(offline)}
          icon={<LogIn className="h-4 w-4" aria-hidden="true" />}
          label={busy ? 'Opening Google sign-in…' : 'Sign in with Google'}
          onClick={() => void handleSignIn()}
          className="w-full justify-center"
        />

        <div className="grid gap-2 border-t border-[var(--cc-border-subtle)] pt-4 text-xs text-[var(--cc-text-secondary)]">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />
            <span>Every API request verifies your account on the server.</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--cc-accent)]" aria-hidden="true" />
            <span>Provider API keys stay strictly on the server environment.</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
