import React, { createContext, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface SidebarLinkItem {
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
    <motion.div
      className={cn(
        'hidden h-screen shrink-0 border-r border-[#7A5200] bg-[#4A3200] px-3 py-5 md:sticky md:top-0 md:flex md:flex-col',
        className,
      )}
      initial={false}
      animate={{
        width: animate ? (open ? '268px' : '68px') : '268px',
      }}
      transition={{ duration: 0.22, ease: 'easeInOut' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      {...props}
    >
      {children}
    </motion.div>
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
    <>
      <div
        className={cn(
          'flex h-14 w-full flex-row items-center justify-between border-b border-[#7A5200] bg-[#4A3200] px-4 md:hidden',
        )}
        {...props}
      >
        <div className="min-w-0">{mobileHeader}</div>
        <button
          type="button"
          aria-label="Open navigation menu"
          onClick={() => setOpen(!open)}
          className="z-20 flex h-10 w-10 items-center justify-center rounded-lg border border-[#7A5200] bg-[#2B1D00] text-[#FFF3C2] transition-colors hover:border-[#F5D76A] hover:text-[#F5D76A]"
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
                ease: 'easeInOut',
              }}
              className={cn(
                'fixed inset-0 z-[100] flex h-full w-full flex-col justify-between bg-[#4A3200] p-6 text-[#FFF3C2]',
                className,
              )}
            >
              <button
                type="button"
                aria-label="Close navigation menu"
                className="absolute right-5 top-5 z-50 flex h-10 w-10 items-center justify-center rounded-lg border border-[#7A5200] bg-[#2B1D00] text-[#FFF3C2] hover:border-[#F5D76A] hover:text-[#F5D76A]"
                onClick={() => setOpen(false)}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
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
  const isActive = Boolean(link.active);

  const inner = (
    <>
      <span className="relative flex shrink-0 items-center justify-center">
        {link.icon}
        {!open && animate && typeof link.badge === 'number' && link.badge > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F5D76A] px-1 text-[10px] font-bold text-[#2B1D00]">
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
        className="min-w-0 flex-1 items-center justify-between gap-2 whitespace-pre text-sm transition-transform duration-150 group-hover/sidebar:translate-x-0.5"
      >
        <span className="truncate">{link.label}</span>
        {typeof link.badge === 'number' && link.badge > 0 && (
          <span
            className={cn(
              'shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold',
              isActive
                ? 'bg-[#2B1D00] text-[#F5D76A]'
                : 'bg-[#F5D76A] text-[#2B1D00]',
            )}
          >
            {link.badge}
          </span>
        )}
      </motion.span>
    </>
  );

  const classes = cn(
    'group/sidebar flex w-full items-center gap-3 rounded-lg border px-2.5 py-2.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-[#F5D76A]/50',
    open || !animate ? 'justify-start' : 'justify-center',
    isActive
      ? 'border-[#F5D76A]/70 bg-[#B78400] font-semibold text-[#2B1D00]'
      : 'border-transparent text-[#FFF3C2] hover:border-[#7A5200] hover:bg-[#2B1D00]/60 hover:text-[#F5D76A]',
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
