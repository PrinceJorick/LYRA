import React, { useEffect, useId, useState } from 'react';
import { Image, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/useTheme';
import { Txt, useOnBrand } from './ui';

/* ---------- Brand ---------- */
// assets/lyra-mark.png is the supplied side-profile head logo, converted to a transparent
// purple PNG. Replace the file to swap the mark; it is tinted white in dark mode.
const MARK = require('../../assets/lyra-mark.png');

export function LyraLogo({ size = 36, wordmark = true }: { size?: number; wordmark?: boolean }) {
  const c = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Lyra"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
    >
      <Image
        source={MARK}
        style={{ width: size * (396 / 516), height: size, tintColor: c.isDark ? '#FFFFFF' : undefined }}
        resizeMode="contain"
      />
      {wordmark ? (
        <Txt style={{ fontSize: size * 0.8, fontWeight: '800', letterSpacing: 0.5, color: c.isDark ? c.text : c.primaryDeep }}>
          Lyra
        </Txt>
      ) : null}
    </View>
  );
}

/* ---------- Pod ---------- */
// Abstract drawing of the pod from the Blender renders: white rounded dome on an adhesive
// patch, lavender side clips, status LED. No strap, no screen. Replace with a real render later.
export function PodGraphic({ size = 140, connected = true }: { size?: number; connected?: boolean }) {
  const c = useTheme();
  const gid = `dome${useId().replace(/\W/g, '')}`; // unique: several pods can be mounted at once
  const breath = useSharedValue(0);
  useEffect(() => {
    if (connected) breath.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true);
    else {
      cancelAnimation(breath);
      breath.value = 0;
    }
    return () => cancelAnimation(breath);
  }, [connected, breath]);
  const ledHalo = useAnimatedProps(() => ({ r: 7 + 5 * breath.value, fillOpacity: connected ? 0.12 + 0.2 * (1 - breath.value) : 0.25 }));
  return (
    <Svg
      width={size}
      height={size * 0.85}
      viewBox="0 0 200 170"
      accessibilityRole="image"
      accessibilityLabel={`LYRA Pod, ${connected ? 'connected' : 'not connected'}`}
    >
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#E9E4F4" />
        </LinearGradient>
      </Defs>
      <Rect x="6" y="8" width="188" height="150" rx="58" fill={c.isDark ? '#3A3050' : '#EFE8DC'} />
      <Rect x="42" y="68" width="16" height="38" rx="5" fill="#B7A2E8" />
      <Rect x="142" y="68" width="16" height="38" rx="5" fill="#B7A2E8" />
      <Rect x="54" y="26" width="92" height="116" rx="30" fill={`url(#${gid})`} stroke="#DCD4EC" strokeWidth="1.5" />
      <AnimatedCircle cx="100" cy="52" fill={connected ? '#4FD1F0' : '#B9B3C6'} animatedProps={ledHalo} />
      <Circle cx="100" cy="52" r="4.5" fill={connected ? '#3CC3E6' : '#A59FB4'} />
    </Svg>
  );
}

/* ---------- Waveform ---------- */
/** Draws `values` (roughly -1..1) as a line. Used only for illustrative sample data. */
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function Waveform({ values, height = 56, color }: { values: number[]; height?: number; color?: string }) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const mid = height / 2;
  const d = w
    ? values
        .map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)} ${(mid - v * (mid - 3)).toFixed(1)}`)
        .join(' ')
    : '';
  return (
    <View onLayout={onLayout} style={{ height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {w ? (
        <Svg width={w} height={height}>
          <Path d={d} stroke={color ?? c.primary} strokeWidth={1.8} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}

/* ---------- Battery ---------- */
export function Battery({ percent }: { percent: number }) {
  const c = useTheme();
  const onBrand = useOnBrand();
  const level = Math.max(0, Math.min(100, Math.round(percent)));
  const low = level <= 20;
  const fill = onBrand ? (low ? c.warningOnBrand : c.successOnBrand) : low ? c.warning : c.success;
  const frame = onBrand ? c.onPrimaryMuted : c.textMuted;
  const number = onBrand ? c.onPrimary : low ? c.warningText : c.successText;
  return (
    <View
      accessible
      accessibilityLabel={`Battery ${level} percent${low ? ', low' : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 34, height: 16, borderRadius: 6, borderWidth: 1.5, borderColor: frame,
            padding: 2, justifyContent: 'center',
          }}
        >
          <View style={{ width: `${Math.max(6, level)}%`, height: '100%', borderRadius: 3, backgroundColor: fill }} />
        </View>
        <View style={{ width: 2.5, height: 6, marginLeft: 1, borderTopRightRadius: 2, borderBottomRightRadius: 2, backgroundColor: frame }} />
      </View>
      <Text style={{ color: number, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'], lineHeight: 16 }}>
        {level}%
      </Text>
    </View>
  );
}

/**
 * Countdown dial, like a kitchen timer: full at mount, it drains at a constant rate for `durationMs` and
 * ends empty at 12 o'clock. The arc's free end runs back round to the top as time runs out.
 */
export function CountdownRing({
  durationMs, size = 240, stroke = 14, color, children,
}: { durationMs: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode }) {
  const c = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const left = useSharedValue(1);
  useEffect(() => {
    // Runs even with reduced motion: it carries the time left, and skipping to empty would misread as 0.
    left.value = withTiming(0, { duration: durationMs, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
    return () => cancelAnimation(left);
  }, [durationMs, left]);
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: circ * (1 - left.value),
    // A round cap leaves a dot at 12 o'clock even at zero length, so the last 2% fades as it arrives there.
    strokeOpacity: Math.min(1, left.value * 50),
  }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.divider} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2} cy={size / 2} r={r} stroke={color ?? c.warning} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={`${circ}`} animatedProps={arc}
        />
      </Svg>
      {children}
    </View>
  );
}

