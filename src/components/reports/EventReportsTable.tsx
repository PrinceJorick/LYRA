import { router } from 'expo-router';
import { ClipboardPen, Share2 } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { patternLabel, tableStatus, tableStatusLabel, type TableStatus } from '../../services/events';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import type { PossibleEvent } from '../../types';
import { formatDate, formatTime } from '../../utils/format';
import { PressScale } from '../motion/PressScale';

export type SortKey = 'newest' | 'oldest' | 'status';

const ICON_BTN = 44;

/**
 * Table of records. Each row: record info on the left, two icon actions on the right.
 * Observe (notes icon) opens the observation form; Export (share icon) opens the summary preview.
 */
export function EventReportsTable({ events }: { events: PossibleEvent[] }) {
  const c = useTheme();
  const tone: Record<TableStatus, { fg: string; bg: string }> = {
    needs_review: { fg: c.warningText, bg: c.warningBg },
    reviewed: { fg: c.successText, bg: c.successBg },
    canceled: { fg: c.textMuted, bg: c.inset },
  };

  return (
    <View accessibilityRole="grid" style={[styles.table, { backgroundColor: c.surface, borderColor: c.divider }]}>
      <View style={[styles.head, { borderBottomColor: c.divider }]}>
        <Text style={[styles.th, { color: c.textMuted }]}>Record</Text>
        <Text style={[styles.th, { color: c.textMuted }]}>Actions</Text>
      </View>
      {events.map((e, i) => {
        const st = tableStatus(e);
        const t = tone[st];
        return (
          <View
            key={e.id}
            accessibilityRole="row"
            style={[styles.row, i < events.length - 1 && { borderBottomColor: c.divider, borderBottomWidth: StyleSheet.hairlineWidth }]}
          >
            <View style={styles.info}>
              <Text style={[styles.strong, { color: c.text }]}>{formatDate(e.timestamp)}</Text>
              <Text style={[styles.cell, { color: c.textMuted }]}>{formatTime(e.timestamp)} · {e.id}</Text>
              <View style={styles.statusLine}>
                <Text style={[styles.cell, { color: c.text, fontWeight: '600' }]}>{patternLabel[e.pattern ?? 'none']}</Text>
                <Text style={[styles.badge, { color: t.fg, backgroundColor: t.bg }]}>{tableStatusLabel[st]}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`Observe ${e.id}`}
                onPress={() => router.push(`/observation/${e.id}`)}
                style={[styles.iconBtn, { backgroundColor: c.accentTint }]}
              >
                <ClipboardPen size={20} color={c.accentInk} />
              </PressScale>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`Export summary for ${e.id}`}
                onPress={() => router.push(`/summary/${e.id}`)}
                style={[styles.iconBtn, { backgroundColor: c.primary }]}
              >
                <Share2 size={20} color={c.onPrimary} />
              </PressScale>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  th: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  info: { flex: 1, minWidth: 0, gap: 3 },
  statusLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, marginTop: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  strong: { fontSize: 14, fontWeight: '800' },
  cell: { fontSize: 12, flexShrink: 1 },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: 8 },
  iconBtn: { width: ICON_BTN, height: ICON_BTN, borderRadius: ICON_BTN / 2, alignItems: 'center', justifyContent: 'center' },
});
