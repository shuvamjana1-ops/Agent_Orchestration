import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { flushSync } from 'react-dom';

export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'cc-theme';
const REVEAL_DURATION_MS = 420;
const FADE_FALLBACK_MS = 260;

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

function getSavedTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return null;
}

function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function getInitialTheme(): ThemeMode {
  return getSavedTheme() ?? getSystemTheme();
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function applyTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.classList.toggle('dark', mode === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const bg = window.getComputedStyle(root).getPropertyValue('--cc-bg').trim();
    if (bg) meta.setAttribute('content', bg);
  }
}

function getRevealOrigin(origin?: ReactMouseEvent<HTMLElement> | HTMLElement | null): {
  x: number;
  y: number;
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 0;

  if (!origin) {
    return { x: vw / 2, y: vh / 2 };
  }

  if (typeof HTMLElement !== 'undefined' && origin instanceof HTMLElement) {
    const rect = origin.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  const event = origin as ReactMouseEvent<HTMLElement>;
  // Keyboard activation fires click with clientX === 0 && clientY === 0; anchor at the button center.
  if (event.clientX === 0 && event.clientY === 0 && event.currentTarget) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  return {
    x: event.clientX,
    y: event.clientY,
  };
}

// Apply synchronously on client module load to match saved or system theme before first paint.
if (typeof document !== 'undefined') {
  applyTheme(getInitialTheme());
}

export function useThemeMode() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [announcement, setAnnouncement] = useState<string>('');
  const fadeTimerRef = useRef<number | null>(null);
  const transitioningRef = useRef(false);

  // Sync theme attributes without overwriting user's saved preference on initial mount.
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Follow system theme live until the user makes an explicit choice.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (getSavedTheme() !== null) return;
      const next: ThemeMode = event.matches ? 'light' : 'dark';
      setTheme(next);
      applyTheme(next);
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
    };
  }, []);

  const persistTheme = (next: ThemeMode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
  };

  const toggleTheme = useCallback(
    (origin?: ReactMouseEvent<HTMLElement> | HTMLElement | null) => {
      const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
      persistTheme(next);
      setAnnouncement(next === 'light' ? 'Switched to light mode' : 'Switched to dark mode');

      if (typeof document === 'undefined' || prefersReducedMotion()) {
        setTheme(next);
        applyTheme(next);
        return;
      }

      const root = document.documentElement;
      const doc = document as DocumentWithViewTransition;

      // Primary path: View Transitions API circular reveal from the switch coordinates.
      if (typeof doc.startViewTransition === 'function' && !transitioningRef.current) {
        const { x, y } = getRevealOrigin(origin);
        const endRadius = Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y),
        );

        transitioningRef.current = true;
        root.classList.add('theme-view-transition');

        try {
          const transition = doc.startViewTransition(() => {
            flushSync(() => {
              setTheme(next);
            });
            applyTheme(next);
          });

          void transition.ready
            .then(() => {
              root.animate(
                {
                  clipPath: [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`,
                  ],
                },
                {
                  duration: REVEAL_DURATION_MS,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  pseudoElement: '::view-transition-new(root)',
                },
              );
            })
            .catch(() => {
              // Ignore aborted transition snapshots cleanly.
            });

          void transition.finished.finally(() => {
            root.classList.remove('theme-view-transition');
            transitioningRef.current = false;
          });
          return;
        } catch {
          root.classList.remove('theme-view-transition');
          transitioningRef.current = false;
        }
      }

      // Fallback path: smooth cross-fade when View Transitions API is unavailable.
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
      root.classList.add('theme-fade-fallback');
      setTheme(next);
      applyTheme(next);
      fadeTimerRef.current = window.setTimeout(() => {
        root.classList.remove('theme-fade-fallback');
        fadeTimerRef.current = null;
      }, FADE_FALLBACK_MS);
    },
    [theme],
  );

  return { theme, setTheme, toggleTheme, announcement };
}
