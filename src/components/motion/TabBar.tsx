import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import React, { createContext, useContext, useEffect, useState, type ComponentRef, type ComponentType, type RefObject } from 'react';
import { AccessibilityInfo, Keyboard, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lift } from '../../theme/colors';
import { CONTENT_MAX, GUTTER, TAB_BAR_GAP, TAB_BAR_H } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';

const PAD = 6; // space between the bar's edge and the active capsule
const ROW_H = TAB_BAR_H - 2 - PAD * 2; // inside the 1 pt border and the padding

type Target = RefObject<ComponentRef<typeof View> | null>;
// The focused tab page registers itself as the bar's blur target (see Screen). Setter and value are separate
// contexts, so registering does not re-render every page.
const TabBlurTarget = createContext<Target | null>(null);
export const SetTabBlurTarget = createContext<((t: Target) => void) | null>(null);

export function TabBlurProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  return (
    <SetTabBlurTarget.Provider value={setTarget}>
      <TabBlurTarget.Provider value={target}>{children}</TabBlurTarget.Provider>
    </SetTabBlurTarget.Provider>
  );
}

/**
 * Floating frosted tab bar. The page scrolls under it and shows through blurred; tab pages pad their content
 * past it (see Screen). Monochrome: a neutral capsule slides to the active tab, whose icon rises once and
 * settles. On Android it hides while the keyboard is up, so it never covers a text field.
 */
export function LyraTabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const target = useContext(TabBlurTarget);
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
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
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!slot) return;
    const target = state.index * slot;
    x.value = reduceMotion ? target : withSpring(target, { damping: 22, stiffness: 260, mass: 0.7 });
  }, [state.index, slot, reduceMotion, x]);

  const capsule = useAnimatedStyle(() => ({
    opacity: slot ? 1 : 0,
    width: slot,
    transform: [{ translateX: x.value }],
  }));

  if (keyboard) return null;

  return (
    <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom, TAB_BAR_GAP) }]}>
      <View style={[styles.bar, { borderColor: c.glassBorder, boxShadow: lift(c, 8, 24) }]}>
        {/* Android blurs only once a page has registered as the target, and only on API 31+ (else a plain tint). */}
        <BlurView
          blurTarget={target ?? undefined}
          blurMethod={target ? 'dimezisBlurViewSdk31Plus' : 'none'}
          intensity={60}
          tint={c.isDark ? 'dark' : 'light'}
          style={styles.layer}
        />
        <View style={[styles.layer, { backgroundColor: c.glass }]} />
        <View style={styles.row} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
          <Animated.View style={[styles.capsule, { backgroundColor: c.highlight }, capsule]} />
          {state.routes.map((route, i) => {
            const focused = state.index === i;
            const opts = descriptors[route.key].options;
            const Icon = opts.tabBarIcon as unknown as ComponentType<{ color: string; size: number; focused: boolean }> | undefined;
            const color = focused ? c.text : c.textMuted;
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
      </View>
    </View>
  );
}

function Tab({
  label, color, focused, reduceMotion, icon, onPress,
}: { label: string; color: string; focused: boolean; reduceMotion: boolean; icon: React.ReactNode; onPress: () => void }) {
  const bounce = useSharedValue(1);
  useEffect(() => {
    if (!focused || reduceMotion) return;
    // One rise and settle; a spring here would wobble several times.
    bounce.value = withSequence(
      withTiming(1.08, { duration: 120, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 180, easing: Easing.inOut(Easing.quad) }),
    );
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
      <Animated.View style={iconStyle}>{icon}</Animated.View>
      <Text style={[styles.label, { color, fontWeight: focused ? '700' : '600' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: GUTTER, pointerEvents: 'box-none' },
  bar: {
    width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', height: TAB_BAR_H,
    borderRadius: TAB_BAR_H / 2, borderWidth: 1, padding: PAD,
  },
  // Blur and tint fill the pill; the blur only rounds its corners when it clips (expo-blur).
  layer: { ...StyleSheet.absoluteFill, borderRadius: TAB_BAR_H / 2 - 1, overflow: 'hidden' },
  row: { flex: 1, flexDirection: 'row' },
  capsule: { position: 'absolute', top: 0, left: 0, height: ROW_H, borderRadius: ROW_H / 2, pointerEvents: 'none' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, letterSpacing: 0.1 },
});
