import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banner } from '@astryxdesign/core/Banner';
import {
  AlertTriangle,
  Bookmark,
  CheckSquare,
  Clock,
  LogOut,
  Moon,
  Plus,
  Settings,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, setSessionExpiredHandler } from './api';
import { auth, logOut } from './lib/firebase';
import { useThemeMode, type ThemeMode } from './lib/theme';
import { AuthGate, AuthLoadingScreen } from './components/AuthGate';
import { BrandLogo } from './components/BrandLogo';
import { MemoryView } from './components/MemoryView';
import { NewTaskView } from './components/NewTaskView';
import { ReviewInboxView } from './components/ReviewInboxView';
import { RunsView } from './components/RunsView';
import { SettingsView } from './components/SettingsView';
import {
  DesktopSidebar,
  MobileSidebar,
  Sidebar,
  SidebarLink,
  useSidebar,
} from './components/ui/sidebar';
import type { PublicSettings, RunRecord } from './types';

type Tab = 'new' | 'runs' | 'reviews' | 'memory' | 'settings';

function BrandMark({ showLabel }: { showLabel: boolean }) {
  return (
    <div className="flex items-center gap-3 px-1">
      <BrandLogo size={32} />
      {showLabel && (
        <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--cc-text)]">
          Assistant
        </span>
      )}
    </div>
  );
}

function ThemeToggleButton({
  theme,
  onToggle,
  compact,
}: {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
}) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={
        compact
          ? 'mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[var(--cc-text-secondary)] transition-colors hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]'
          : 'flex min-h-[44px] w-full items-center gap-3 rounded-full px-3 text-[14px] font-medium text-[var(--cc-text-secondary)] transition-colors hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]'
      }
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {!compact && <span>{isDark ? 'Light mode' : 'Dark mode'}</span>}
    </button>
  );
}

function SidebarContent({
  tab,
  setTab,
  setSelectedRunId,
  pendingReviews,
  user,
  onSignOut,
  theme,
  onToggleTheme,
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  setSelectedRunId: (id: string | null) => void;
  pendingReviews: number;
  user: User;
  onSignOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}) {
  const { open } = useSidebar();

  const navItems: Array<{
    id: Tab;
    label: string;
    icon: typeof Plus;
    badge?: number;
  }> = [
    { id: 'new', label: 'Ask', icon: Plus },
    { id: 'runs', label: 'History', icon: Clock },
    { id: 'reviews', label: 'Needs review', icon: CheckSquare, badge: pendingReviews },
    { id: 'memory', label: 'Notes', icon: Bookmark },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const links = navItems.map((item) => {
    const Icon = item.icon;
    const active = tab === item.id;
    return {
      id: item.id,
      label: item.label,
      active,
      badge: item.badge,
      icon: (
        <Icon
          className={`h-5 w-5 shrink-0 ${
            active ? 'text-[var(--cc-primary-text)]' : 'text-[var(--cc-text-secondary)]'
          }`}
          aria-hidden="true"
        />
      ),
      onClick: () => {
        setTab(item.id);
        if (item.id === 'runs' && tab !== 'runs') setSelectedRunId(null);
      },
    };
  });

  const userLabel = user.displayName || user.email || 'Account';
  const userSub = user.email || 'Signed in';

  const body = (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden">
        <BrandMark showLabel={open} />
        <nav aria-label="Primary navigation" className="mt-8 flex flex-col gap-2">
          {links.map((link) => (
            <SidebarLink key={link.label} link={link} />
          ))}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[var(--cc-border-subtle)] pt-4">
        <ThemeToggleButton theme={theme} onToggle={onToggleTheme} compact={!open} />
        {open ? (
          <div className="min-w-0 space-y-2 pt-2">
            <div className="min-w-0 px-3">
              <p className="truncate text-[13px] font-medium text-[var(--cc-text)]">{userLabel}</p>
              <p className="truncate text-[12px] text-[var(--cc-text-secondary)]">{userSub}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-full px-3 text-[14px] font-medium text-[var(--cc-text-secondary)] transition-colors hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={`Sign out (${userLabel})`}
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[var(--cc-text-secondary)] transition-colors hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <DesktopSidebar>{body}</DesktopSidebar>
      <MobileSidebar mobileHeader={<BrandMark showLabel />}>
        <div className="flex h-full flex-col justify-between gap-6 pt-8">
          <div className="flex flex-1 flex-col overflow-y-auto">
            <BrandMark showLabel />
            <nav aria-label="Mobile navigation" className="mt-8 flex flex-col gap-2">
              {links.map((link) => (
                <SidebarLink key={link.label} link={link} />
              ))}
            </nav>
          </div>
          <div className="space-y-3 border-t border-[var(--cc-border-subtle)] pt-4">
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <div className="min-w-0 px-3">
              <p className="truncate text-[14px] font-medium text-[var(--cc-text)]">{userLabel}</p>
              <p className="truncate text-[12px] text-[var(--cc-text-secondary)]">{userSub}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="apple-secondary-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </MobileSidebar>
    </>
  );
}

export default function App() {
  const { theme, toggleTheme } = useThemeMode();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [reconnecting, setReconnecting] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('new');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [health, setHealth] = useState<{
    status: string;
    dependencies: Record<string, { status: string; detail: string }>;
  } | null>(null);
  const [pendingReviews, setPendingReviews] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setSessionExpired(false);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setSessionExpired(true);
      void logOut().catch(() => undefined);
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    const handleOffline = () => {
      setOffline(true);
      setReconnecting(false);
    };
    const handleOnline = () => {
      setOffline(false);
      setReconnecting(true);
      void refreshMeta().finally(() => {
        window.setTimeout(() => setReconnecting(false), 1200);
      });
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [user]);

  const refreshMeta = async () => {
    try {
      const [cfg, hlth] = await Promise.all([api.settings(), api.health()]);
      setSettings(cfg);
      setHealth(hlth);
      setMetaError(null);
      if (auth.currentUser) {
        const reviews = await api.listReviews('pending');
        setPendingReviews(reviews.length);
      }
    } catch (err) {
      setMetaError(
        err instanceof Error
          ? err.message
          : 'Could not reach the server. Check your connection and try again.',
      );
    }
  };

  useEffect(() => {
    if (!user) return;
    void refreshMeta();
    const timer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      api
        .listReviews('pending')
        .then((list) => setPendingReviews(list.length))
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [user]);

  const handleSignOut = async () => {
    setSessionExpired(false);
    setPendingReviews(0);
    setSelectedRunId(null);
    await logOut().catch(() => undefined);
  };

  const handleRunCreated = (run: RunRecord) => {
    setSelectedRunId(run.id);
    setTab('runs');
    void refreshMeta();
  };

  const handleOpenRun = (runId: string) => {
    setSelectedRunId(runId);
    setTab('runs');
  };

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return (
      <AuthGate
        sessionExpired={sessionExpired}
        offline={offline}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div
      data-astryx-theme="neutral"
      className="apple-screen cc-liquid-canvas flex min-h-screen flex-col text-[var(--cc-text)] md:flex-row"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-[var(--cc-primary)] focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-[var(--cc-primary-text)]"
      >
        Skip to main content
      </a>

      <Sidebar open={sidebarOpen} setOpen={setSidebarOpen}>
        <SidebarContent
          tab={tab}
          setTab={setTab}
          setSelectedRunId={setSelectedRunId}
          pendingReviews={pendingReviews}
          user={user}
          onSignOut={() => void handleSignOut()}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Sidebar>

      <main
        id="main-content"
        className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-12 lg:py-10"
      >
        <div className="mx-auto w-full max-w-4xl space-y-6">
          {offline && (
            <Banner
              status="warning"
              container="card"
              icon={<WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
              title="You are offline"
              description="Reconnect to save new tasks and update your notes."
            />
          )}

          {reconnecting && !offline && (
            <Banner
              status="success"
              container="card"
              icon={<Wifi className="h-4 w-4 shrink-0" aria-hidden="true" />}
              title="Back online"
              description="Updating your workspace."
            />
          )}

          {metaError && !offline && (
            <Banner
              status="warning"
              container="card"
              icon={<AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />}
              title="Connection issue"
              description={metaError}
              endContent={
                <button
                  type="button"
                  onClick={() => void refreshMeta()}
                  className="apple-secondary-btn inline-flex min-h-[44px] items-center rounded-full px-4 text-[13px] font-medium"
                >
                  Try again
                </button>
              }
            />
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
              }
            >
              {tab === 'new' && (
                <NewTaskView settings={settings} onRunCreated={handleRunCreated} />
              )}
              {tab === 'runs' && (
                <RunsView
                  selectedRunId={selectedRunId}
                  onSelectRun={setSelectedRunId}
                  onOpenReviewInbox={() => setTab('reviews')}
                />
              )}
              {tab === 'reviews' && (
                <ReviewInboxView
                  onOpenRun={handleOpenRun}
                  onPendingCountChange={setPendingReviews}
                />
              )}
              {tab === 'memory' && <MemoryView />}
              {tab === 'settings' && <SettingsView settings={settings} health={health} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
