import React, { createContext, useContext, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface SidebarLinkItem {
  id?: string;
  label: string;
  href?: string;
  icon: React.JSX.Element | React.ReactNode;
  badge?: number;
  active?: boolean;
  onClick?: () => void;
}

interface SidebarContextProps {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  animate: boolean;
}

const SidebarContext = createContext<SidebarContextProps | undefined>(undefined);

export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return context;
};

export const SidebarProvider = ({
  children,
  open: openProp,
  setOpen: setOpenProp,
  animate = true,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  const [openState, setOpenState] = useState(false);

  const open = openProp !== undefined ? openProp : openState;
  const setOpen = setOpenProp !== undefined ? setOpenProp : setOpenState;

  return (
    <SidebarContext.Provider value={{ open, setOpen, animate }}>
      {children}
    </SidebarContext.Provider>
  );
};

export const Sidebar = ({
  children,
  open,
  setOpen,
  animate,
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
}) => {
  return (
    <SidebarProvider open={open} setOpen={setOpen} animate={animate}>
      {children}
    </SidebarProvider>
  );
};

export const SidebarBody = (props: React.ComponentProps<typeof motion.div>) => {
  return (
    <>
      <DesktopSidebar {...props} />
      <MobileSidebar {...(props as React.ComponentProps<'div'>)} />
    </>
  );
};

export const DesktopSidebar = ({
  className,
  children,
  ...props
}: React.ComponentProps<typeof motion.div>) => {
  const { open, setOpen, animate } = useSidebar();
  return (
    <LayoutGroup id="desktop-sidebar-nav">
      <motion.div
        className={cn(
          'hidden h-screen shrink-0 border-r border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] px-3 py-6 md:sticky md:top-0 md:flex md:flex-col',
          className,
        )}
        initial={false}
        animate={{
          width: animate ? (open ? '248px' : '72px') : '248px',
        }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        {...props}
      >
        {children}
      </motion.div>
    </LayoutGroup>
  );
};

export const MobileSidebar = ({
  className,
  children,
  mobileHeader,
  triggerLabel = 'Account menu',
  triggerIcon,
  ...props
}: React.ComponentProps<'div'> & {
  mobileHeader?: React.ReactNode;
  triggerLabel?: string;
  triggerIcon?: React.ReactNode;
}) => {
  const { open, setOpen } = useSidebar();
  const shouldReduceMotion = useReducedMotion();
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);
  return (
    <div
      className={cn(
        'flex min-h-[64px] w-full flex-row items-center justify-between gap-2 border-b border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] pb-2 pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-[max(var(--space-sm),var(--safe-top))] md:hidden',
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">{mobileHeader}</div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          aria-label={triggerLabel}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] text-[var(--cc-text)] transition-colors hover:border-[var(--cc-border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]"
        >
          {triggerIcon ?? <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[100] flex items-end md:hidden" role="dialog" aria-modal="true" aria-label={triggerLabel}>
            <motion.button
              type="button"
              aria-label="Close menu"
              initial={shouldReduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-[var(--cc-overlay)] backdrop-blur-sm"
            />
            <motion.div
              initial={shouldReduceMotion ? false : { y: '100%' }}
              animate={{ y: 0 }}
              exit={shouldReduceMotion ? undefined : { y: '100%' }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
              }
              className={cn(
                'relative z-10 flex max-h-[85vh] w-full flex-col gap-4 overflow-y-auto rounded-t-3xl border-t border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] pb-[max(var(--space-lg),var(--safe-bottom))] pl-[max(var(--mobile-gutter),var(--safe-left))] pr-[max(var(--mobile-gutter),var(--safe-right))] pt-4 text-[var(--cc-text)] shadow-xl',
                className,
              )}
            >
              <div className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-[var(--cc-border)]" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[16px] font-semibold text-[var(--cc-text)]">Account</span>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface-alt)] text-[var(--cc-text)] hover:border-[var(--cc-border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]"
                  onClick={() => setOpen(false)}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <LayoutGroup id="mobile-sidebar-nav">{children}</LayoutGroup>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const SidebarLink = ({
  link,
  className,
}: {
  link: SidebarLinkItem;
  className?: string;
}) => {
  const { open, setOpen, animate } = useSidebar();
  const shouldReduceMotion = useReducedMotion();
  const isActive = Boolean(link.active);

  const inner = (
    <>
      {isActive && (
        <motion.span
          layoutId="sidebar-active-pill"
          aria-hidden="true"
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 360, damping: 30 }
          }
          className="cc-liquid-pill-active pointer-events-none absolute inset-0 rounded-full"
        />
      )}
      <span className="relative z-10 flex shrink-0 items-center justify-center">
        {link.icon}
        {!open && animate && typeof link.badge === 'number' && link.badge > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cc-primary)] px-1 text-[10px] font-semibold text-[var(--cc-primary-text)]">
            {link.badge}
          </span>
        )}
      </span>
      <motion.span
        initial={false}
        animate={{
          display: animate ? (open ? 'inline-flex' : 'none') : 'inline-flex',
          opacity: animate ? (open ? 1 : 0) : 1,
        }}
        transition={{ duration: 0.14 }}
        className="relative z-10 min-w-0 flex-1 items-center justify-between gap-2 whitespace-nowrap text-[14px]"
      >
        <span className="truncate">{link.label}</span>
        {typeof link.badge === 'number' && link.badge > 0 && (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
              isActive
                ? 'bg-[var(--cc-primary-text)]/20 text-[var(--cc-primary-text)]'
                : 'bg-[var(--cc-primary)] text-[var(--cc-primary-text)]',
            )}
          >
            {link.badge}
          </span>
        )}
      </motion.span>
    </>
  );

  const classes = cn(
    'group/sidebar relative flex min-h-[44px] w-full items-center gap-3 rounded-full px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]',
    open || !animate ? 'justify-start' : 'justify-center',
    isActive
      ? 'font-semibold text-[var(--cc-primary-text)]'
      : 'font-medium text-[var(--cc-text)] hover:bg-[var(--cc-surface-hover)]',
    className,
  );

  if (link.onClick || !link.href) {
    return (
      <button
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => {
          link.onClick?.();
          if (window.innerWidth < 768) {
            setOpen(false);
          }
        }}
        className={classes}
        title={!open && animate ? link.label : undefined}
      >
        {inner}
      </button>
    );
  }

  return (
    <a
      href={link.href}
      aria-current={isActive ? 'page' : undefined}
      className={classes}
      title={!open && animate ? link.label : undefined}
    >
      {inner}
    </a>
  );
};
