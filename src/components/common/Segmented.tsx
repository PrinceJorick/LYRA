import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/useTheme';

export interface SegOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Segmented control on an inset track. The active capsule slides with a spring; reduced motion moves
 * it at once. `value` may be null (nothing chosen yet).
 */
export function Segmented<T extends string>({
  options, value, onChange, accessibilityLabel, compact,
}: {
  options: SegOption<T>[];
  value: T | null;
  onChange: (v: T) => void;
  accessibilityLabel: string;
  compact?: boolean;
}) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const hasValue = value !== null && options.some((o) => o.value === value);
  const seg = options.length ? (width - 8) / options.length : 0;
  const x = useSharedValue(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduceMotion(v));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!seg) return;
    x.value = reduceMotion ? index * seg : withSpring(index * seg, { damping: 20, stiffness: 260, mass: 0.7 });
  }, [index, seg, reduceMotion, x]);

  const capsule = useAnimatedStyle(() => ({ width: seg, transform: [{ translateX: x.value }] }));

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: c.inset }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {seg && hasValue ? <Animated.View pointerEvents="none" style={[styles.capsule, { backgroundColor: c.primary }, capsule]} /> : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => undefined);
              onChange(o.value);
            }}
            style={[styles.seg, { minHeight: compact ? 36 : 44 }]}
          >
            <Text
              style={[styles.label, compact && styles.labelCompact, { color: on ? c.onPrimary : c.textMuted, fontWeight: on ? '700' : '600' }]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  capsule: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: 999 },
  seg: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  label: { fontSize: 14 },
  labelCompact: { fontSize: 13 },
});
