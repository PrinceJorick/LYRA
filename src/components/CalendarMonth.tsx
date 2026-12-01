import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tableStatus, tableStatusLabel, type TableStatus } from '../services/events';
import { space, TOUCH, type Palette } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import type { PossibleEvent } from '../types';
import { dayKey, formatDate, LONG_MONTHS, MONTHS } from '../utils/format';
import { Segmented } from './common/Segmented';
import { Card } from './ui';

export type CalendarScope = 'all' | 'month' | 'week' | 'day';
const SCOPES: { value: CalendarScope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const ORDER: TableStatus[] = ['needs_review', 'reviewed', 'canceled'];
const dotColor = (c: Palette, s: TableStatus) => ({ needs_review: c.warning, reviewed: c.success, canceled: c.textMuted })[s];

/** Calendar-date arithmetic, so daylight saving never shifts a day. */
export const addDays = (ts: number, n: number) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
};
export const startOfDay = (ts: number) => addDays(ts, 0);
/** Sunday that starts the week holding `ts`. */
export const weekStart = (ts: number) => addDays(ts, -new Date(ts).getDay());

export function weekLabel(start: number) {
  const a = new Date(start);
  const b = new Date(addDays(start, 6));
  if (a.getFullYear() !== b.getFullYear()) return `${formatDate(start)} – ${formatDate(b.getTime())}`;
  const to = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS[b.getMonth()]} ${b.getDate()}`;
  return `${MONTHS[a.getMonth()]} ${a.getDate()} – ${to}, ${b.getFullYear()}`;
}

/**
 * Month view of the records with a scope above it: All, the shown Month, the Week of the picked day, or the
 * picked Day. Each day shows one dot per status. History owns the month, the scope and the picked day.
 */
export function CalendarMonth({
  events, month, onMonth, scope, onScope, picked, onPick,
}: {
  events: PossibleEvent[];
  month: Date; // first day of the month shown
  onMonth: (delta: number) => void;
  scope: CalendarScope;
  onScope: (s: CalendarScope) => void;
  picked: number | null; // start of the picked day
  onPick: (day: number) => void;
}) {
  const c = useTheme();
  const [now] = useState(() => Date.now()); // fixed for this visit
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
  const today = dayKey(now);
  const pickedKey = picked === null ? null : dayKey(picked);
  const pickedWeek = picked === null ? null : weekStart(picked);

  return (
    <Card style={styles.card}>
      <Segmented options={SCOPES} value={scope} onChange={onScope} accessibilityLabel="Show records from" compact />

      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => onMonth(-1)} style={styles.nav}>
          <ChevronLeft size={20} color={c.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.month, { color: c.text }]}>{LONG_MONTHS[mo]} {y}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => onMonth(1)} style={styles.nav}>
          <ChevronRight size={20} color={c.text} />
        </Pressable>
      </View>

      <View style={styles.week}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={[styles.weekday, { color: c.textMuted }]} importantForAccessibility="no">{w}</Text>
        ))}
      </View>

      {weeks.map((week, w) => {
        const first = week.find((d) => d !== null) as number;
        const band = scope === 'week' && pickedWeek === weekStart(new Date(y, mo, first).getTime());
        return (
          <View key={w} style={[styles.week, band && { backgroundColor: c.tint, borderRadius: TOUCH / 2 }]}>
            {week.map((d, i) => {
              if (d === null) return <View key={i} style={styles.cell} />;
              const ts = new Date(y, mo, d).getTime();
              const k = dayKey(ts);
              const day = counts.get(k);
              const on = scope === 'day' && k === pickedKey;
              const isToday = k === today;
              const what = day
                ? ORDER.filter((s) => day[s]).map((s) => `${day[s]} ${tableStatusLabel[s].toLowerCase()}`).join(', ')
                : 'no records';
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`${LONG_MONTHS[mo]} ${d}, ${what}`}
                  accessibilityState={{ selected: on || band }}
                  onPress={() => onPick(ts)}
                  style={styles.cell}
                >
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
                </Pressable>
              );
            })}
          </View>
        );
      })}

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
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xs },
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
