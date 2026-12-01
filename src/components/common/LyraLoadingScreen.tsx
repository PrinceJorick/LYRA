import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { seizeitPulse } from '../../services/signal/pulse';
import { useTheme } from '../../theme/useTheme';

const MARK = require('../../../assets/lyra-mark.png');
const AnimatedPath = Animated.createAnimatedComponent(Path);

const WAVE_W = 240; // same width as the wordmark block, so the trace is centred under it
const WAVE_H = 40;
const AMP = 17; // half-height of the trace in points
const SAMPLES = 72; // 18 s of recording at 4 Hz
const HALO = 220;
const DRAW_MS = 1500;
const TOTAL_MS = 2300;

/** SVG path for the trace, plus its length (used to draw it on with a dash offset). */
function toPath(values: number[]) {
  const n = values.length;
  const pts = values.map((v, i) => [(i / (n - 1)) * WAVE_W, WAVE_H / 2 + (0.5 - v) * 2 * AMP] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { d, len };
}

interface Props {
  onDone: () => void;
}

/**
 * Launch loader. The LYRA mark settles, a soft halo breathes, the wordmark appears, and a trace drawn
 * from a random stretch of the recorded SeizeIT2 motion data draws itself beneath it, like a heartbeat.
 * The screen then fades and calls onDone. Reduced motion skips the drawing and breathing.
 */
export function LyraLoadingScreen({ onDone }: Props) {
  const c = useTheme();
  const [seed] = useState(() => Math.random()); // a different stretch of the recording each launch
  const pulse = useMemo(() => toPath(seizeitPulse(seed, SAMPLES)), [seed]);
  const mark = useSharedValue(0);
  const halo = useSharedValue(0);
  const draw = useSharedValue(0);
  const word = useSharedValue(0);
  const out = useSharedValue(1);

  useEffect(() => {
    mark.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
    halo.value = withDelay(300, withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), 2, true));
    word.value = withDelay(500, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }));
    draw.value = withDelay(800, withTiming(1, { duration: DRAW_MS, easing: Easing.out(Easing.quad) }));
    out.value = withDelay(
      TOTAL_MS,
      withTiming(0, { duration: 280 }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
    return () => {
      [mark, halo, draw, word, out].forEach((v) => cancelAnimation(v));
    };
  }, [mark, halo, draw, word, out, onDone]);

  const root = useAnimatedStyle(() => ({ opacity: out.value }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: mark.value,
    transform: [{ translateY: 14 * (1 - mark.value) }, { scale: 0.92 + 0.08 * mark.value }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + 0.22 * halo.value,
    transform: [{ scale: 0.9 + 0.16 * halo.value }],
  }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: 8 * (1 - word.value) }] }));
  const traceProps = useAnimatedProps(() => ({ strokeDashoffset: pulse.len * (1 - draw.value) }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: c.background }, root]} accessibilityLabel="Loading LYRA">
      <View style={styles.stack}>
        {/* Soft violet glow that fades to nothing at its edge, so it breathes without a visible rim. */}
        <Animated.View style={[styles.halo, haloStyle]}>
          <Svg width={HALO} height={HALO}>
            <Defs>
              <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={c.primary} stopOpacity={1} />
                <Stop offset="0.55" stopColor={c.primary} stopOpacity={0.35} />
                <Stop offset="1" stopColor={c.primary} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={HALO / 2} cy={HALO / 2} r={HALO / 2} fill="url(#halo)" />
          </Svg>
        </Animated.View>
        <Animated.View style={markStyle}>
          <Image source={MARK} style={styles.mark} resizeMode="contain" tintColor={c.isDark ? '#FFFFFF' : undefined} />
        </Animated.View>
      </View>
      <Animated.View style={[styles.wordWrap, wordStyle]}>
        <Text style={[styles.word, { color: c.isDark ? c.text : c.primaryDeep }]}>Lyra</Text>
        <Svg width={WAVE_W} height={WAVE_H} viewBox={`0 0 ${WAVE_W} ${WAVE_H}`} style={styles.wave}>
          <AnimatedPath
            d={pulse.d}
            stroke={c.primary}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray={pulse.len}
            animatedProps={traceProps}
          />
        </Svg>
        <Text style={[styles.sub, { color: c.textMuted }]}>Companion</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', gap: 28, zIndex: 10 },
  stack: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: HALO, height: HALO },
  mark: { width: 170, height: 170 },
  wordWrap: { alignItems: 'center', gap: 4, width: WAVE_W },
  wave: { marginVertical: 10 },
  word: { fontSize: 36, fontWeight: '800', letterSpacing: 0.5, textAlign: 'center' },
  // trailing letter-spacing pushes the text left; the matching left padding keeps it optically centred
  sub: { fontSize: 12, letterSpacing: 3, paddingLeft: 3, textTransform: 'uppercase', fontWeight: '600', textAlign: 'center' },
});
