import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banner } from '@astryxdesign/core/Banner';
import {
  AlertTriangle,
  Bookmark,
  CheckSquare,
  Clock,
  Plus,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import { useThemeMode, type ThemeMode } from './lib/theme';
import { BrandLogo } from './components/BrandLogo';
import { LiquidThemeToggle } from './components/LiquidThemeToggle';
import { MemoryView } from './components/MemoryView';
import { NewTaskView } from './components/NewTaskView';
import { ReviewInboxView } from './components/ReviewInboxView';
import { RunsView } from './components/RunsView';
import { SettingsView } from './components/SettingsView';
import {
  DesktopSidebar,
  Sidebar,
  SidebarLink,
  useSidebar,
} from './components/ui/sidebar';
import type { PublicSettings, RunRecord } from './types';

type Tab = 'new' | 'runs' | 'reviews' | 'memory' | 'settings';

function BrandMark({ showLabel, flush }: { showLabel: boolean; flush?: boolean }) {
  return (
    <div className={`flex items-center gap-2 ${flush ? 'px-0' : 'px-1'}`}>
      <BrandLogo size={32} />
      {showLabel && (
        <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--cc-text)]">
          Assistant
        </span>
      )}
    </div>
  );
}

function SidebarContent({
  tab,
  setTab,
  setSelectedRunId,
  pendingReviews,
  theme,
  onToggleTheme,
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  setSelectedRunId: (id: string | null) => void;
  pendingReviews: number;
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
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

      <div className="border-t border-[var(--cc-border-subtle)] pt-4">
        <LiquidThemeToggle
          theme={theme}
          onToggle={onToggleTheme}
          compact={!open}
          fullWidth={open}
        />
      </div>
    </div>
  );

  return (
    <>
      <DesktopSidebar>{body}</DesktopSidebar>
      <header className="flex min-h-[64px] w-full items-center justify-between gap-2 border-b border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] pb-2 pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-[max(var(--space-sm),var(--safe-top))] md:hidden">
        <div className="min-w-0 flex-1">
          <BrandMark showLabel flush />
        </div>
        <LiquidThemeToggle theme={theme} onToggle={onToggleTheme} showLabel={false} />
      </header>
    </>
  );
}

function MobileBottomNav({
  tab,
  setTab,
  setSelectedRunId,
  pendingReviews,
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  setSelectedRunId: (id: string | null) => void;
  pendingReviews: number;
}) {
  const shouldReduceMotion = useReducedMotion();
  const items: Array<{
    id: Tab;
    label: string;
    ariaLabel: string;
    icon: typeof Plus;
    badge?: number;
  }> = [
    { id: 'new', label: 'Ask', ariaLabel: 'Ask', icon: Plus },
    { id: 'runs', label: 'History', ariaLabel: 'History', icon: Clock },
    { id: 'reviews', label: 'Review', ariaLabel: 'Needs review', icon: CheckSquare, badge: pendingReviews },
    { id: 'memory', label: 'Notes', ariaLabel: 'Notes', icon: Bookmark },
    { id: 'settings', label: 'Settings', ariaLabel: 'Settings', icon: Settings },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--cc-border-subtle)] bg-[var(--cc-surface)]/95 pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)] backdrop-blur-md md:hidden"
    >
      <ul className="grid h-[var(--mobile-bottom-nav-h)] grid-cols-5 items-stretch">
        {items.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <li key={item.id} className="min-w-0">
              <button
                type="button"
                aria-label={item.ariaLabel}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setTab(item.id);
                  if (item.id === 'runs' && tab !== 'runs') setSelectedRunId(null);
                }}
                className={`relative flex h-full min-h-[48px] w-full flex-col items-center justify-center gap-1 px-1 text-[11px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cc-border-focus)] ${
                  active
                    ? 'font-semibold text-[var(--cc-text)]'
                    : 'font-medium text-[var(--cc-text-secondary)] hover:text-[var(--cc-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-bottom-nav-indicator"
                    aria-hidden="true"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 380, damping: 32 }
                    }
                    className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-[var(--cc-primary)]"
                  />
                )}
                <span className="relative flex h-6 w-6 items-center justify-center">
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      active ? 'text-[var(--cc-accent)]' : 'text-[var(--cc-text-secondary)]'
                    }`}
                    aria-hidden="true"
                  />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cc-primary)] px-1 text-[10px] font-semibold tabular-nums text-[var(--cc-primary-text)]">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function App() {
  const { theme, toggleTheme, announcement } = useThemeMode();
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
  const metaErrorRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef(false);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    metaErrorRef.current = metaError;
  }, [metaError]);

  const refreshMeta = async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try {
      const [cfgRes, hlthRes, reviewsRes] = await Promise.allSettled([
        api.settings(),
        api.health(),
        api.listReviews('pending'),
      ]);

      if (cfgRes.status === 'fulfilled') setSettings(cfgRes.value);
      if (hlthRes.status === 'fulfilled') setHealth(hlthRes.value);
      if (reviewsRes.status === 'fulfilled') setPendingReviews(reviewsRes.value.length);

      const firstFailure = [cfgRes, hlthRes, reviewsRes].find(
        (res): res is PromiseRejectedResult => res.status === 'rejected',
      );
      if (!firstFailure) {
        setMetaError(null);
      } else {
        const err = firstFailure.reason;
        setMetaError(
          err instanceof Error
            ? err.message
            : 'Could not reach the server. Check your connection and try again.',
        );
      }
    } finally {
      refreshInFlightRef.current = false;
    }
  };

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
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void refreshMeta();
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    void refreshMeta();
    const timer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (metaErrorRef.current) {
        void refreshMeta();
        return;
      }
      api
        .listReviews('pending')
        .then((list) => setPendingReviews(list.length))
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const handleRunCreated = (run: RunRecord) => {
    setSelectedRunId(run.id);
    setTab('runs');
    void refreshMeta();
  };

  const handleOpenRun = (runId: string) => {
    setSelectedRunId(runId);
    setTab('runs');
  };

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
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>

      <Sidebar open={sidebarOpen} setOpen={setSidebarOpen}>
        <SidebarContent
          tab={tab}
          setTab={setTab}
          setSelectedRunId={setSelectedRunId}
          pendingReviews={pendingReviews}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Sidebar>

      <main
        id="main-content"
        className="min-w-0 flex-1 pb-[calc(var(--mobile-bottom-nav-h)+var(--space-lg)+var(--safe-bottom))] pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-4 md:px-8 md:py-6 lg:px-12 lg:py-10"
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
                  className="apple-secondary-btn inline-flex min-h-[48px] items-center rounded-full px-4 text-[14px] font-medium md:min-h-[44px] md:text-[13px]"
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

      <MobileBottomNav
        tab={tab}
        setTab={setTab}
        setSelectedRunId={setSelectedRunId}
        pendingReviews={pendingReviews}
      />
    </div>
  );
}
