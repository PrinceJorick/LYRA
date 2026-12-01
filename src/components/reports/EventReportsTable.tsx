import { router } from 'expo-router';
import { ClipboardPen, Share2 } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { brandGlow, lift, radius, space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import type { PossibleEvent } from '../../types';
import { formatDate, formatTime } from '../../utils/format';
import { PatternTag, StatusBadge } from '../EventCard';
import { PressScale } from '../motion/PressScale';
import { BrandFill } from '../ui';

export type SortKey = 'newest' | 'oldest' | 'status';

const ICON_BTN = 44;

/**
 * Table of records. Each row: record info on the left, two icon actions on the right.
 * Observe (notes icon) opens the observation form; Export (share icon) opens the summary preview.
 * Pattern and status use the same tags as History.
 */
export function EventReportsTable({ events }: { events: PossibleEvent[] }) {
  const c = useTheme();
  return (
    <View accessibilityRole="grid" style={[styles.table, { backgroundColor: c.surface, borderColor: c.glassBorder, boxShadow: lift(c) }]}>
      <View style={[styles.head, { borderBottomColor: c.divider }]}>
        <Text style={[styles.th, { color: c.textMuted }]}>Record</Text>
        <Text style={[styles.th, { color: c.textMuted }]}>Actions</Text>
      </View>
      {events.map((e, i) => (
        <View
          key={e.id}
          accessibilityRole="row"
          style={[styles.row, i < events.length - 1 && { borderBottomColor: c.divider, borderBottomWidth: StyleSheet.hairlineWidth }]}
        >
          <View style={styles.info}>
            <Text style={[styles.strong, { color: c.text }]}>{formatDate(e.timestamp)}</Text>
            <Text style={[styles.cell, { color: c.textMuted }]}>{formatTime(e.timestamp)} · {e.id}</Text>
            <View style={styles.statusLine}>
              <PatternTag pattern={e.pattern} />
              <StatusBadge event={e} />
            </View>
          </View>
          <View style={styles.actions}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Observe ${e.id}`}
              onPress={() => router.push(`/observation/${e.id}`)}
              style={[styles.iconBtn, { backgroundColor: c.tint, borderWidth: 1, borderColor: c.glassBorder }]}
            >
              <ClipboardPen size={20} color={c.primary} />
            </PressScale>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Export summary for ${e.id}`}
              onPress={() => router.push(`/summary/${e.id}`)}
              wrapperStyle={{ borderRadius: ICON_BTN / 2, boxShadow: brandGlow(c, 4, 12) }}
              style={[styles.iconBtn, styles.clip]}
            >
              <BrandFill />
              <View>
                <Share2 size={20} color={c.onPrimary} />
              </View>
            </PressScale>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderRadius: radius.lg, borderWidth: 1 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  th: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 14, gap: space.md },
  info: { flex: 1, minWidth: 0, gap: 3 },
  statusLine: { alignItems: 'flex-start', gap: 6, marginTop: 3 }, // pattern above status: every row the same shape
  strong: { fontSize: 14, fontWeight: '700' },
  cell: { fontSize: 12, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space.sm },
  iconBtn: { width: ICON_BTN, height: ICON_BTN, borderRadius: ICON_BTN / 2, alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
});
