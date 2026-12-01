import { Check, ChevronDown } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { lift, radius } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { PressScale } from './motion/PressScale';

// Timing follows the laizawin menu panel: ease-out-expo for the panel and its items (staggered in),
// a shorter close, and the chevron turns on the same 340 ms in-out curve as their bag icon.
const EXPO_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
const OPEN_MS = 320;
const CLOSE_MS = 200;
const ITEM_MS = 420;
const ITEM_DELAY = 70;
const STAGGER = 45;

export interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  label: string; // small caption, e.g. "Sort"
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  accessibilityLabel?: string;
}

/** Pill trigger that opens a menu under it. The menu closes on selection or a tap outside. */
export function Dropdown<T extends string>({ label, value, options, onChange, accessibilityLabel }: Props<T>) {
  const c = useTheme();
  const [mounted, setMounted] = useState(false); // the Modal is in the tree
  const [open, setOpen] = useState(false); // the menu is meant to be open
  const [anchor, setAnchor] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const panel = useSharedValue(0);
  const chevron = useSharedValue(0);
  const ref = useRef<React.ElementRef<typeof View>>(null);
  const current = options.find((o) => o.value === value)?.label ?? value;

  // Drive the panel and chevron. Closing animates out first; the Modal unmounts when it finishes.
  useEffect(() => {
    chevron.value = withTiming(open ? 1 : 0, { duration: 340, easing: IN_OUT });
    if (!mounted) return;
    if (open) {
      panel.value = withTiming(1, { duration: OPEN_MS, easing: EXPO_OUT });
    } else {
      panel.value = withTiming(0, { duration: CLOSE_MS, easing: EXPO_OUT }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [open, mounted, panel, chevron]);

  const openMenu = () => {
    ref.current?.measureInWindow((x, y, w, h) => {
      setAnchor({ x, y, w, h });
      setMounted(true);
      setOpen(true);
    });
  };

  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${180 * chevron.value}deg` }] }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: panel.value,
    transform: [{ translateY: -8 * (1 - panel.value) }, { scale: 0.98 + 0.02 * panel.value }],
  }));

  return (
    <View ref={ref} collapsable={false}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `${label}: ${current}`}
        accessibilityState={{ expanded: open }}
        onPress={() => (open ? setOpen(false) : openMenu())}
        style={[styles.trigger, { backgroundColor: c.surface, borderColor: c.glassBorder, boxShadow: lift(c, 2, 8) }]}
      >
        <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.value, { color: c.text }]} numberOfLines={1}>{current}</Text>
        <Animated.View style={chevronStyle}>
          <ChevronDown size={16} color={c.primary} />
        </Animated.View>
      </PressScale>

      <Modal transparent visible={mounted} animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        <Animated.View
          style={[
            styles.menu,
            {
              top: anchor.y + anchor.h + 6, left: anchor.x, minWidth: Math.max(anchor.w, 180),
              backgroundColor: c.surface, borderColor: c.glassBorder, boxShadow: `${lift(c, 12, 32)}, ${lift(c, 2, 6)}`,
            },
            panelStyle,
          ]}
        >
          {options.map((o, i) => (
            <MenuItem
              key={o.value}
              label={o.label}
              selected={o.value === value}
              open={open}
              index={i}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
            />
          ))}
        </Animated.View>
      </Modal>
    </View>
  );
}

/** One menu row. Rows reveal in sequence when the menu opens, so the list reads top to bottom. */
function MenuItem({
  label, selected, open, index, onPress,
}: { label: string; selected: boolean; open: boolean; index: number; onPress: () => void }) {
  const c = useTheme();
  const reveal = useSharedValue(0);
  useEffect(() => {
    reveal.value = open
      ? withDelay(ITEM_DELAY + index * STAGGER, withTiming(1, { duration: ITEM_MS, easing: EXPO_OUT }))
      : withTiming(0, { duration: CLOSE_MS / 2, easing: EXPO_OUT });
  }, [open, index, reveal]);
  const style = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [{ translateY: 10 * (1 - reveal.value) }],
  }));
  return (
    <Animated.View style={style}>
      <Pressable
        accessibilityRole="menuitem"
        accessibilityState={{ selected }}
        onPress={onPress}
        style={({ pressed }) => [styles.item, pressed && { backgroundColor: c.tint }]}
      >
        <Text style={[styles.itemText, { color: selected ? c.primary : c.text }]}>{label}</Text>
        {selected ? <Check size={16} color={c.primary} /> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingLeft: 14, paddingRight: 10, borderRadius: 999, borderWidth: 1,
  },
  label: { fontSize: 12, fontWeight: '600' },
  value: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  menu: {
    position: 'absolute', borderRadius: radius.md + 4, borderWidth: 1, paddingVertical: 6,
  },
  // Rows sit inset with their own radius, so the pressed highlight never needs the menu to clip (and hide its shadow).
  item: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44,
    marginHorizontal: 6, paddingHorizontal: 12, borderRadius: radius.sm, gap: 24,
  },
  itemText: { fontSize: 14, fontWeight: '600' },
});
