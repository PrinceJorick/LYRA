import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import React, { useEffect, useState, type ComponentType } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/useTheme';
import { getShadowSoft } from '../../theme/colors';

const BAR_HEIGHT = 60;
const PILL_W = 56;
const PILL_H = 30;

/**
 * Docked bottom bar: solid surface, hairline top edge, padding for the device's bottom inset.
 * A soft pill slides under the active tab; the icon gives a small bounce on focus.
 */
export function LyraTabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const slot = width / state.routes.length;
  const x = useSharedValue(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduceMotion(v));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!slot) return;
    const target = state.index * slot + (slot - PILL_W) / 2;
    x.value = reduceMotion ? target : withSpring(target, { damping: 22, stiffness: 260, mass: 0.7 });
  }, [state.index, slot, reduceMotion, x]);

  const pill = useAnimatedStyle(() => ({
    opacity: slot ? 1 : 0,
    transform: [{ translateX: x.value }],
  }));

  const shadow = getShadowSoft(c);

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, {
        backgroundColor: c.isDark ? c.background : c.surface,
        borderTopColor: c.divider,
        paddingBottom: insets.bottom,
        height: BAR_HEIGHT + insets.bottom,
        ...shadow,
      }]}
    >
      <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: c.tint }, pill]} />
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const opts = descriptors[route.key].options;
        const Icon = opts.tabBarIcon as unknown as ComponentType<{ color: string; size: number; focused: boolean }> | undefined;
        const color = focused ? c.primary : c.textMuted;
        return (
          <Tab
            key={route.key}
            label={opts.title ?? route.name}
            color={color}
            focused={focused}
            reduceMotion={reduceMotion}
            icon={Icon ? <Icon color={color} size={22} focused={focused} /> : null}
            onPress={() => {
              if (focused) return;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              navigateToTab(route.key);
            }}
          />
        );
      })}
    </View>
  );
}

function Tab({
  label, color, focused, reduceMotion, icon, onPress,
}: { label: string; color: string; focused: boolean; reduceMotion: boolean; icon: React.ReactNode; onPress: () => void }) {
  const bounce = useSharedValue(1);
  useEffect(() => {
    if (!focused || reduceMotion) return;
    bounce.value = withSequence(withTiming(1.1, { duration: 110 }), withSpring(1, { damping: 10, stiffness: 260 }));
  }, [focused, reduceMotion, bounce]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }] }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.View style={[styles.iconWrap, iconStyle]}>{icon}</Animated.View>
      <Text style={[styles.label, { color, fontWeight: focused ? '700' : '600' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'flex-start', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  pill: { position: 'absolute', top: 6, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', height: BAR_HEIGHT - 6, gap: 2 },
  iconWrap: { width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, letterSpacing: 0.1 },
});
