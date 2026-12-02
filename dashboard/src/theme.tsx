import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { DARK, LIGHT, radius, space, type Palette } from '../../src/theme/colors';

/**
 * The phone app's design tokens (src/theme/colors.ts) as CSS variables: one palette, radius and spacing scale for
 * both products. Mode is System (default), Light or Dark, kept per browser. Switching animates like the app: the
 * new theme grows in a circle from the control that was pressed (View Transitions; a plain swap where unsupported).
 */
export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'lyra.theme';
const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function apply(mode: ThemeMode) {
  const dark = mode === 'dark' || (mode === 'system' && systemDark());
  const p: Palette = dark ? DARK : LIGHT;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(p)) if (typeof v === 'string') root.style.setProperty(`--c-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(radius)) root.style.setProperty(`--r-${k}`, `${v}px`);
  for (const [k, v] of Object.entries(space)) root.style.setProperty(`--s-${k}`, `${v}px`);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.background);
  return dark;
}

const Ctx = createContext<{ mode: ThemeMode; dark: boolean; setMode: (m: ThemeMode, from?: { x: number; y: number }) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [dark, setDark] = useState(() => apply(readMode()));

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => mode === 'system' && setDark(apply('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mode]);

  const setMode = useCallback((m: ThemeMode, from?: { x: number; y: number }) => {
    try {
      localStorage.setItem(KEY, m);
    } catch {
      // private mode: the choice lasts for this page only
    }
    const swap = () => {
      setModeState(m);
      setDark(apply(m));
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }).startViewTransition;
    if (!vt || reduce || !from) return swap();
    const r = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
    vt.call(document, swap).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${r}px at ${from.x}px ${from.y}px)`] },
        { duration: 520, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    });
  }, []);

  return <Ctx.Provider value={{ mode, dark, setMode }}>{children}</Ctx.Provider>;
}

export const useTheme = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme outside ThemeProvider');
  return v;
};
