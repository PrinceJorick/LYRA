import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useColorScheme, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useApp } from '../../state/AppState';
import { resolvePalette } from '../../theme/colors';
import { PaletteContext } from '../../theme/useTheme';
import type { ThemeMode } from '../../types';
import { capture, release, viewTransition } from './themeReveal';

// The portfolio's theme change: the new theme spreads in a circle from the pressed point, 560 ms on
// cubic-bezier(0.65, 0, 0.35, 1). The app re-renders once and only the circle animates, so it stays smooth.
// Web uses the View Transitions API, like the portfolio. Native snapshots the screen before and after the
// switch and grows the new snapshot over the old one. Reduced motion, or a failed snapshot, switches at once.
const DURATION_MS = 560;
const EASE = Easing.bezier(0.65, 0, 0.35, 1);
const STUCK_MS = 3000; // safety net: never leave the snapshot covering the app

export interface Origin {
  x: number;
  y: number;
}
interface SwitchCtx {
  /** With `from` (the header button): the circle reveal. Without (Settings → Appearance): a soft cross-fade. */
  switchTheme: (mode: ThemeMode, from?: Origin) => void;
}
const ThemeSwitchContext = createContext<SwitchCtx | null>(null);

interface Reveal {
  before: string;
  after?: string;
  fade?: boolean;
}
const FADE_MS = 320;

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

export function ThemeTransitionProvider({ children }: { children: React.ReactNode }) {
  const { themeMode, setThemeMode } = useApp();
  const system = useColorScheme();
  const palette = useMemo(() => resolvePalette(themeMode, system), [themeMode, system]);
  // Snapshot geometry follows the root view, which can differ from the window under edge-to-edge.
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const root = useRef<React.ComponentRef<typeof View>>(null);
  const reduceMotion = useRef(false);
  const busy = useRef(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const shots = useRef<string[]>([]);
  const stuck = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Resolved when the old snapshot is on screen, and when the new theme has rendered.
  const shown = useRef<(() => void) | null>(null);
  const painted = useRef<(() => void) | null>(null);
  const t = useSharedValue(0);
  const fadeOut = useSharedValue(1);
  const geo = useSharedValue({ x: 0, y: 0, r: 0 });

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) reduceMotion.current = v;
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    painted.current?.();
    painted.current = null;
  }, [palette]);

  const finish = useCallback(() => {
    if (stuck.current) clearTimeout(stuck.current);
    shots.current.forEach(release);
    shots.current = [];
    setReveal(null);
    busy.current = false;
  }, []);

  const switchTheme = useCallback(
    async (mode: ThemeMode, from?: Origin) => {
      if (mode === themeMode || busy.current) return;
      // Switches the theme; resolves once the app has rendered in it.
      const commit = () =>
        new Promise<void>((done) => {
          painted.current = done;
          setThemeMode(mode);
        });
      // Same look (e.g. System while the phone matches): nothing to reveal.
      if (resolvePalette(mode, system) === palette || reduceMotion.current) return setThemeMode(mode);
      if (!from) {
        // Cross-fade: the old screen fades over the new one. Web and failed snapshots switch at once.
        if (viewTransition || !capture) return setThemeMode(mode);
        busy.current = true;
        stuck.current = setTimeout(finish, STUCK_MS);
        try {
          const before = await capture(root);
          shots.current.push(before);
          fadeOut.set(1);
          await new Promise<void>((done) => {
            shown.current = done;
            setReveal({ before, fade: true });
          });
          await nextFrame();
          await commit();
          fadeOut.set(withTiming(0, { duration: FADE_MS, easing: Easing.out(Easing.quad) }, (done) => {
            if (done) runOnJS(finish)();
          }));
        } catch {
          setThemeMode(mode);
          finish();
        }
        return;
      }
      const x = from?.x ?? width / 2;
      const y = from?.y ?? height / 2;
      const r = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
      if (viewTransition) return viewTransition(commit, x, y, r, DURATION_MS);
      if (!capture) return setThemeMode(mode);

      busy.current = true;
      stuck.current = setTimeout(finish, STUCK_MS);
      try {
        const before = await capture(root);
        shots.current.push(before);
        await new Promise<void>((done) => {
          shown.current = done;
          setReveal({ before });
        });
        await nextFrame();
        await commit();
        await nextFrame();
        const after = await capture(root);
        shots.current.push(after);
        geo.set({ x, y, r });
        t.set(0);
        setReveal({ before, after });
      } catch {
        setThemeMode(mode);
        finish();
      }
    },
    [themeMode, system, palette, width, height, setThemeMode, finish, geo, t, fadeOut],
  );

  // Starts once the new snapshot is decoded, so the circle never opens onto a blank image.
  const grow = useCallback(() => {
    t.set(
      withTiming(1, { duration: DURATION_MS, easing: EASE }, (done) => {
        if (done) runOnJS(finish)();
      }),
    );
  }, [t, finish]);

  const circle = useAnimatedStyle(() => {
    const { x, y, r } = geo.value;
    const d = r * t.value;
    return { left: x - d, top: y - d, width: d * 2, height: d * 2, borderRadius: d };
  });
  const inside = useAnimatedStyle(() => {
    const { x, y, r } = geo.value;
    const d = r * t.value;
    return { left: d - x, top: d - y };
  });

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fadeOut.value }));
  const actions = useMemo(() => ({ switchTheme }), [switchTheme]);

  return (
    <ThemeSwitchContext.Provider value={actions}>
      <PaletteContext.Provider value={palette}>
        <View ref={root} collapsable={false} style={styles.fill} onLayout={(e) => setSize(e.nativeEvent.layout)}>
          {children}
        </View>
        {reveal ? (
          // Also takes touches, so nothing is pressed half-way through the change.
          <View style={StyleSheet.absoluteFill}>
            <Animated.Image
              source={{ uri: reveal.before }}
              style={[{ width, height }, reveal.fade ? fadeStyle : null]}
              fadeDuration={0}
              onLoad={() => shown.current?.()}
              onError={() => shown.current?.()}
            />
            {reveal.after ? (
              <Animated.View style={[styles.circle, circle]}>
                <Animated.Image
                  source={{ uri: reveal.after }}
                  style={[{ width, height }, styles.shot, inside]}
                  fadeDuration={0}
                  onLoad={grow}
                  onError={finish}
                />
              </Animated.View>
            ) : null}
          </View>
        ) : null}
      </PaletteContext.Provider>
    </ThemeSwitchContext.Provider>
  );
}

export function useThemeTransition(): SwitchCtx {
  const v = useContext(ThemeSwitchContext);
  if (!v) throw new Error('useThemeTransition must be used inside ThemeTransitionProvider');
  return v;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  circle: { position: 'absolute', overflow: 'hidden' },
  shot: { position: 'absolute' },
});
