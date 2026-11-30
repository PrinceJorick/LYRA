import React, { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Easing, useColorScheme } from 'react-native';
import { useApp } from '../../state/AppState';
import { mixPalette, resolvePalette, type Palette } from '../../theme/colors';
import { PaletteContext } from '../../theme/useTheme';
import type { ThemeMode } from '../../types';

// The portfolio's timing and easing (560 ms, cubic-bezier(0.65, 0, 0.35, 1)), applied as a blend of the
// two palettes. Every element stays on screen and its colours move together, so nothing vanishes.
// Updates are sent as non-urgent React work at ~25 per second, so taps and scrolling keep priority.
// Off-screen pages are frozen (enableFreeze in the root layout), so only the visible page re-renders.
// Reduced motion switches at once.
const DURATION_MS = 560;
const FRAME_MS = 40;
const EASE = Easing.bezier(0.65, 0, 0.35, 1);

interface SwitchCtx {
  switchTheme: (mode: ThemeMode) => void;
}
const ThemeSwitchContext = createContext<SwitchCtx | null>(null);

interface Run {
  from: Palette;
  to: Palette;
  start: number;
}

export function ThemeTransitionProvider({ children }: { children: React.ReactNode }) {
  const { themeMode, setThemeMode } = useApp();
  const system = useColorScheme();
  const [run, setRun] = useState<Run | null>(null);
  const [mix, setMix] = useState(0);
  const reduceMotion = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) reduceMotion.current = v;
    });
    return () => {
      alive = false;
    };
  }, []);

  const target = useMemo(() => resolvePalette(themeMode, system), [themeMode, system]);
  const display = useMemo(() => (run ? mixPalette(run.from, run.to, mix) : target), [run, mix, target]);

  // Advance the blend until the run ends.
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => {
      const raw = Math.min(1, (Date.now() - run.start) / DURATION_MS);
      startTransition(() => setMix(EASE(raw)));
      if (raw >= 1) {
        clearInterval(id);
        setRun(null);
      }
    }, FRAME_MS);
    return () => clearInterval(id);
  }, [run]);

  const switchTheme = useCallback(
    (mode: ThemeMode) => {
      if (mode === themeMode || run) return;
      setThemeMode(mode); // saved at once; the blend below only changes what is drawn
      if (reduceMotion.current) return;
      setMix(0);
      setRun({ from: display, to: resolvePalette(mode, system), start: Date.now() });
    },
    [themeMode, run, system, display, setThemeMode],
  );

  const actions = useMemo(() => ({ switchTheme }), [switchTheme]);

  return (
    <ThemeSwitchContext.Provider value={actions}>
      <PaletteContext.Provider value={display}>{children}</PaletteContext.Provider>
    </ThemeSwitchContext.Provider>
  );
}

export function useThemeTransition(): SwitchCtx {
  const v = useContext(ThemeSwitchContext);
  if (!v) throw new Error('useThemeTransition must be used inside ThemeTransitionProvider');
  return v;
}
