import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tableStatus, tableStatusLabel, type TableStatus } from '../services/events';
import { space, TOUCH, type Palette } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import type { PossibleEvent } from '../types';
import { dayKey, LONG_MONTHS } from '../utils/format';
import { Card } from './ui';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const ORDER: TableStatus[] = ['needs_review', 'reviewed', 'canceled'];
const dotColor = (c: Palette, s: TableStatus) => ({ needs_review: c.warning, reviewed: c.success, canceled: c.textMuted })[s];

/**
 * Month view of the records. A day with records shows one dot per status and can be tapped to filter the
 * list to it; tapping it again clears the filter. Opens on the month of the newest record.
 */
export function CalendarMonth({
  events, selected, onSelect,
}: { events: PossibleEvent[]; selected: number | null; onSelect: (day: number | null) => void }) {
  const c = useTheme();
  const [now] = useState(() => Date.now()); // fixed for this visit
  // Months away from the newest record's month. Records load after mount, so the base month follows them.
  const [offset, setOffset] = useState(0);
  const newest = new Date(events.reduce((m, e) => Math.max(m, e.timestamp), 0) || now);
  const month = new Date(newest.getFullYear(), newest.getMonth() + offset, 1);
  const today = dayKey(now);
  const counts = useMemo(() => {
    const m = new Map<string, Record<TableStatus, number>>();
    for (const e of events) {
      const k = dayKey(e.timestamp);
      const day = m.get(k) ?? { needs_review: 0, reviewed: 0, canceled: 0 };
      day[tableStatus(e)] += 1;
      m.set(k, day);
    }
    return m;
  }, [events]);

  const y = month.getFullYear();
  const mo = month.getMonth();
  const cells: (number | null)[] = [
    ...Array<null>(new Date(y, mo, 1).getDay()).fill(null),
    ...Array.from({ length: new Date(y, mo + 1, 0).getDate() }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const picked = selected === null ? null : dayKey(selected);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setOffset((o) => o - 1)} style={styles.nav}>
          <ChevronLeft size={20} color={c.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.month, { color: c.text }]}>{LONG_MONTHS[mo]} {y}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setOffset((o) => o + 1)} style={styles.nav}>
          <ChevronRight size={20} color={c.text} />
        </Pressable>
      </View>

      <View style={styles.week}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={[styles.weekday, { color: c.textMuted }]} importantForAccessibility="no">{w}</Text>
        ))}
      </View>

      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((d, i) => {
            if (d === null) return <View key={i} style={styles.cell} />;
            const ts = new Date(y, mo, d).getTime();
            const k = dayKey(ts);
            const day = counts.get(k);
            const on = k === picked;
            const isToday = k === today;
            const body = (
              <>
                <View style={[styles.num, on && { backgroundColor: c.primaryFill }]}>
                  <Text
                    style={[
                      styles.numText,
                      { color: on ? c.onPrimary : isToday ? c.primary : day ? c.text : c.textMuted, fontWeight: day || isToday ? '700' : '500' },
                    ]}
                  >
                    {d}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {day ? ORDER.filter((s) => day[s]).map((s) => <View key={s} style={[styles.dot, { backgroundColor: dotColor(c, s) }]} />) : null}
                </View>
              </>
            );
            if (!day) return <View key={i} style={styles.cell}>{body}</View>;
            const what = ORDER.filter((s) => day[s]).map((s) => `${day[s]} ${tableStatusLabel[s].toLowerCase()}`).join(', ');
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`${LONG_MONTHS[mo]} ${d}, ${what}`}
                accessibilityState={{ selected: on }}
                onPress={() => onSelect(on ? null : ts)}
                style={styles.cell}
              >
                {body}
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={styles.legend} importantForAccessibility="no-hide-descendants">
        {ORDER.map((s) => (
          <View key={s} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: dotColor(c, s) }]} />
            <Text style={[styles.keyText, { color: c.textMuted }]}>{tableStatusLabel[s]}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: space.sm, gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  month: { fontSize: 16, fontWeight: '700' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingVertical: space.xs },
  cell: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  num: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md, paddingTop: space.sm, paddingBottom: space.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  keyText: { fontSize: 12 },
});
