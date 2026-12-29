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
  layoutId: string;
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
  layoutId = 'sidebar-nav',
}: {
  children: React.ReactNode;
  open?: boolean;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  animate?: boolean;
  layoutId?: string;
}) => {
  const [openState, setOpenState] = useState(false);

  const open = openProp !== undefined ? openProp : openState;
  const setOpen = setOpenProp !== undefined ? setOpenProp : setOpenState;

  return (
    <SidebarContext.Provider value={{ open, setOpen, animate, layoutId }}>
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
    <LayoutGroup id="desktop-sidebar-liquid">
      <motion.div
        className={cn(
          'cc-liquid-surface hidden h-screen shrink-0 border-r border-[var(--cc-border)] bg-[var(--cc-surface)] px-3 py-5 md:sticky md:top-0 md:flex md:flex-col',
          className,
        )}
        initial={false}
        animate={{
          width: animate ? (open ? '268px' : '72px') : '268px',
        }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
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
  ...props
}: React.ComponentProps<'div'> & { mobileHeader?: React.ReactNode }) => {
  const { open, setOpen } = useSidebar();
  return (
    <div
      className={cn(
        'cc-liquid-surface flex h-14 w-full flex-row items-center justify-between border-b border-[var(--cc-border)] bg-[var(--cc-surface)] px-4 md:hidden',
      )}
      {...props}
    >
      <div className="min-w-0">{mobileHeader}</div>
      <button
        type="button"
        aria-label="Open navigation menu"
        onClick={() => setOpen(!open)}
        className="z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] text-[var(--cc-text)] transition-colors hover:border-[var(--cc-border-focus)] hover:text-[var(--cc-accent)]"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ x: '-100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '-100%', opacity: 0 }}
            transition={{
              duration: 0.28,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={cn(
              'fixed inset-0 z-[100] flex h-full w-full flex-col justify-between bg-[var(--cc-surface)] p-6 text-[var(--cc-text)]',
              className,
            )}
          >
            <button
              type="button"
              aria-label="Close navigation menu"
              className="absolute right-5 top-5 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] text-[var(--cc-text)] hover:border-[var(--cc-border-focus)] hover:text-[var(--cc-accent)]"
              onClick={() => setOpen(false)}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <LayoutGroup id="mobile-sidebar-liquid">{children}</LayoutGroup>
          </motion.div>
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
          layoutId="sidebar-active-liquid-pill"
          aria-hidden="true"
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 320, damping: 26, mass: 0.85 }
          }
          className="cc-liquid-pill-active pointer-events-none absolute inset-0 rounded-full"
        />
      )}
      <span className="relative z-10 flex shrink-0 items-center justify-center">
        {link.icon}
        {!open && animate && typeof link.badge === 'number' && link.badge > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cc-primary)] px-1 text-[10px] font-bold text-[var(--cc-primary-text)] shadow-sm">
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
        transition={{ duration: 0.16 }}
        className="relative z-10 min-w-0 flex-1 items-center justify-between gap-2 whitespace-pre text-sm transition-transform duration-150 group-hover/sidebar:translate-x-0.5"
      >
        <span className="truncate">{link.label}</span>
        {typeof link.badge === 'number' && link.badge > 0 && (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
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
    'group/sidebar relative flex w-full items-center gap-3 rounded-full border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cc-border-focus)]',
    open || !animate ? 'justify-start' : 'justify-center',
    isActive
      ? 'border-transparent font-semibold text-[var(--cc-primary-text)]'
      : 'border-transparent text-[var(--cc-text)] hover:border-[var(--cc-border)] hover:bg-[var(--cc-surface-hover)] hover:text-[var(--cc-text)]',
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
