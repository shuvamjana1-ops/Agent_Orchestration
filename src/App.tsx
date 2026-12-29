import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import {
  Activity,
  Database,
  Inbox,
  LogOut,
  PlusCircle,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, setSessionExpiredHandler } from './api';
import { auth, logOut } from './lib/firebase';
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
    <div className="flex items-center gap-3 px-0.5 py-1">
      <BrandLogo size={36} />
      {showLabel && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16 }}
          className="min-w-0"
        >
          <p className="truncate text-sm font-semibold tracking-tight text-[#FFF3C2]">
            Agent Orchestration
          </p>
          <p className="truncate text-[11px] text-[#F5D76A]">
            Supervised multi-agent system
          </p>
        </motion.div>
      )}
    </div>
  );
}

function SidebarContent({
  tab,
  setTab,
  setSelectedRunId,
  pendingReviews,
  user,
  onSignOut,
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  setSelectedRunId: (id: string | null) => void;
  pendingReviews: number;
  user: User;
  onSignOut: () => void;
}) {
  const { open } = useSidebar();

  const navItems: Array<{
    id: Tab;
    label: string;
    icon: typeof PlusCircle;
    badge?: number;
  }> = [
    { id: 'new', label: 'New task', icon: PlusCircle },
    { id: 'runs', label: 'Runs', icon: Activity },
    { id: 'reviews', label: 'Review inbox', icon: Inbox, badge: pendingReviews },
    { id: 'memory', label: 'Memory', icon: Database },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const links = navItems.map((item) => {
    const Icon = item.icon;
    const active = tab === item.id;
    return {
      label: item.label,
      active,
      badge: item.badge,
      icon: (
        <Icon
          className={`h-5 w-5 shrink-0 ${
            active ? 'text-[#2B1D00]' : 'text-[#F5D76A]'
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

  const userLabel = user.displayName || user.email || 'Signed-in account';
  const userSub = user.email || 'Google account';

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

      <div className="space-y-2 border-t border-[#7A5200] pt-3">
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14 }}
            className="min-w-0 space-y-2 px-1"
          >
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#FFF3C2]">{userLabel}</p>
              <p className="truncate text-[11px] text-[#F5D76A]/85">{userSub}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center gap-2 rounded-lg border border-[#7A5200] bg-[#2B1D00] px-2.5 py-1.5 text-xs font-medium text-[#FFF3C2] transition-colors hover:border-[#F5D76A] hover:text-[#F5D76A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D76A]"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </motion.div>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={`Sign out (${userLabel})`}
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-[#7A5200] bg-[#2B1D00] text-[#F5D76A] transition-colors hover:border-[#F5D76A] hover:text-[#FFF3C2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D76A]"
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
        <div className="flex h-full flex-col justify-between gap-6 pt-6">
          <div className="flex flex-1 flex-col overflow-y-auto">
            <BrandMark showLabel />
            <nav aria-label="Mobile navigation" className="mt-8 flex flex-col gap-2">
              {links.map((link) => (
                <SidebarLink key={link.label} link={link} />
              ))}
            </nav>
          </div>
          <div className="space-y-3 border-t border-[#7A5200] pt-4 text-xs text-[#F5D76A]">
            <div className="min-w-0">
              <p className="truncate font-medium text-[#FFF3C2]">{userLabel}</p>
              <p className="truncate text-[#F5D76A]/85">{userSub}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#7A5200] bg-[#2B1D00] px-3 py-2 text-xs font-medium text-[#FFF3C2] hover:border-[#F5D76A] hover:text-[#F5D76A]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </MobileSidebar>
    </>
  );
}

export default function App() {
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
          : 'Unable to reach workspace settings. Check your connection and retry.',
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
    return <AuthGate sessionExpired={sessionExpired} offline={offline} />;
  }

  return (
    <div
      data-astryx-theme="neutral"
      className="flex min-h-screen flex-col bg-[#2B1D00] text-[#FFF3C2] md:flex-row"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-[#B78400] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#2B1D00]"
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
        />
      </Sidebar>

      <main
        id="main-content"
        className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
      >
        <div className="mx-auto w-full max-w-5xl space-y-4">
          {offline && (
            <Banner
              status="warning"
              container="card"
              icon={<WifiOff className="h-4 w-4" aria-hidden="true" />}
              title="You are offline"
              description="Changes cannot be saved while disconnected. Reconnect to the internet to resume syncing your runs and memory."
            />
          )}

          {reconnecting && !offline && (
            <Banner
              status="success"
              container="card"
              icon={<Wifi className="h-4 w-4" aria-hidden="true" />}
              title="Back online — reconnecting"
              description="Refreshing your workspace status and pending review items."
            />
          )}

          {metaError && !offline && (
            <Banner
              status="warning"
              container="card"
              title="Connection issue"
              description={metaError}
              endContent={
                <Button
                  variant="secondary"
                  size="sm"
                  label="Retry"
                  onClick={() => void refreshMeta()}
                />
              }
            />
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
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
