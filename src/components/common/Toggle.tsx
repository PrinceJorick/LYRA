import * as Haptics from 'expo-haptics';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { TOUCH } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';

const TRACK_W = 50;
const TRACK_H = 30;
const KNOB = 24;
const INSET = 3;

/** On/off switch in the app palette. The knob springs across; the track colour blends with it. */
export function Toggle({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  const c = useTheme();
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.value = withSpring(value ? 1 : 0, { damping: 18, stiffness: 260, mass: 0.6 });
  }, [value, p]);

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [c.inset, c.primaryFill]),
    borderColor: interpolateColor(p.value, [0, 1], [c.divider, c.primaryFill]),
  }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: p.value * (TRACK_W - KNOB - INSET * 2) }],
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
      style={styles.hit}
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onValueChange(!value);
      }}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, { backgroundColor: value ? c.onPrimary : c.textMuted }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: TRACK_W, height: TRACK_H, borderRadius: TRACK_H / 2, borderWidth: 1, padding: INSET, justifyContent: 'center' },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, boxShadow: '0px 1px 3px rgba(0,0,0,0.25)' },
  hit: { minHeight: TOUCH, justifyContent: 'center' },
});
