import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type TextStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../theme/useTheme';

/**
 * Number that changes like a combination lock: the new digit slides up into place from below while
 * the previous one moves up and fades out. Also used for the countdown, so each second reads as a step.
 */
export function RollingNumber({
  value, size = 56, color, width, style, suffix = '',
}: { value: number; size?: number; color?: string; width?: number; style?: TextStyle; suffix?: string }) {
  const c = useTheme();
  const H = Math.round(size * 1.12);
  const t = useSharedValue(1);
  const mounted = useRef(false);
  // The digit that was on screen before the latest change.
  const [prev, setPrev] = useState(value);
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setPrev(last);
  }

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    t.value = 0;
    t.value = withTiming(1, { duration: 440, easing: Easing.out(Easing.cubic) });
  }, [value, t]);

  const outgoing = useAnimatedStyle(() => ({
    opacity: 1 - t.value,
    transform: [{ translateY: -H * t.value }],
  }));
  const incoming = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: H * (1 - t.value) }],
  }));

  const text = { fontSize: size, lineHeight: H, fontWeight: '800' as const, color: color ?? c.text, fontVariant: ['tabular-nums' as const], textAlign: 'center' as const };

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${value}${suffix}`}
      style={[styles.box, { height: H, width: width ?? undefined }, style]}
    >
      <Animated.Text importantForAccessibility="no" style={[styles.layer, text, outgoing]}>{`${prev}${suffix}`}</Animated.Text>
      <Animated.Text importantForAccessibility="no" style={[styles.layer, text, incoming]}>{`${value}${suffix}`}</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', left: 0, right: 0 },
});
