import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Database,
  Inbox,
  PlusCircle,
  Settings,
} from 'lucide-react';
import { api } from './api';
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
}: {
  tab: Tab;
  setTab: (tab: Tab) => void;
  setSelectedRunId: (id: string | null) => void;
  pendingReviews: number;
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

      <div className="border-t border-[#7A5200] pt-3">
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14 }}
            className="min-w-0 px-1"
          >
            <p className="truncate text-xs font-medium text-[#FFF3C2]">
              Local workspace
            </p>
            <p className="truncate text-[11px] text-[#F5D76A]/85">
              Gemini &middot; OpenAI &middot; Groq &middot; OpenRouter
            </p>
          </motion.div>
        ) : (
          <p className="text-center text-[10px] font-medium text-[#F5D76A]/80" title="Gemini · OpenAI · Groq · OpenRouter">
            API
          </p>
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
          <div className="border-t border-[#7A5200] pt-4 text-xs text-[#F5D76A]">
            Local workspace &middot; Gemini / OpenAI / Supervised
          </div>
        </div>
      </MobileSidebar>
    </>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('new');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [health, setHealth] = useState<{
    status: string;
    dependencies: Record<string, { status: string; detail: string }>;
  } | null>(null);
  const [pendingReviews, setPendingReviews] = useState(0);

  const refreshMeta = async () => {
    try {
      const [cfg, hlth, reviews] = await Promise.all([
        api.settings(),
        api.health(),
        api.listReviews('pending'),
      ]);
      setSettings(cfg);
      setHealth(hlth);
      setPendingReviews(reviews.length);
    } catch {
      // Individual screens render actionable Astryx Banner error notices
    }
  };

  useEffect(() => {
    refreshMeta();
    const timer = window.setInterval(() => {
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
    refreshMeta();
  };

  const handleOpenRun = (runId: string) => {
    setSelectedRunId(runId);
    setTab('runs');
  };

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
        />
      </Sidebar>

      <main
        id="main-content"
        className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
      >
        <div className="mx-auto w-full max-w-5xl">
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
        </div>
      </main>
    </div>
  );
}
