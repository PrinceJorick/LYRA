import { Info, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, TOUCH } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { IconButton, Txt } from '../ui';

/**
 * Pop-up for longer text and confirmations, so screens stay short. Phones: a bottom sheet that slides up.
 * Tablets: a centred dialog. Tap outside or Close to dismiss.
 */
export function Sheet({ visible, onClose, title, children, footer }: {
  visible: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700;
  const t = useSharedValue(0);
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
  }, []);
  useEffect(() => {
    t.value = visible ? withTiming(1, { duration: reduce ? 0 : 260, easing: Easing.out(Easing.cubic) }) : 0;
  }, [visible, reduce, t]);
  const card = useAnimatedStyle(() => ({
    opacity: wide ? t.value : 1,
    transform: wide ? [{ scale: 0.96 + 0.04 * t.value }] : [{ translateY: (1 - t.value) * 360 }],
  }));
  const scrim = useAnimatedStyle(() => ({ opacity: t.value }));
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.root, wide ? styles.center : styles.bottom]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, scrim]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={onClose} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: c.surface, borderColor: c.divider, maxHeight: height * 0.85 },
            wide ? styles.dialog : { paddingBottom: insets.bottom + space.lg, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
            card,
          ]}
        >
          <View style={styles.head}>
            <Txt v="h2" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
            <IconButton label="Close" onPress={onClose}><X size={18} color={c.text} /></IconButton>
          </View>
          <ScrollView contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={{ gap: space.sm }}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Small "More info" control that opens a Sheet with the longer explanation. */
export function InfoButton({ title, children, label = 'More info' }: { title: string; children: React.ReactNode; label?: string }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${title}`}
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.info, { backgroundColor: c.inset, opacity: pressed ? 0.7 : 1 }]}
      >
        <Info size={14} color={c.primary} />
        <Txt v="caption" color={c.primary} style={{ fontWeight: '600' }}>{label}</Txt>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={title}>{children}</Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bottom: { justifyContent: 'flex-end' },
  center: { justifyContent: 'center', alignItems: 'center', padding: space.xxl },
  card: { borderWidth: 1, borderRadius: radius.lg + 4, padding: space.lg, paddingTop: space.md, gap: space.md },
  dialog: { width: '100%', maxWidth: 520 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH },
  info: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
});
