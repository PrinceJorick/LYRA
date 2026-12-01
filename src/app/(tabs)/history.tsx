import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, CalendarMonth, startOfDay, weekLabel, weekStart, type CalendarScope } from '../../components/CalendarMonth';
import { Dropdown, type Option } from '../../components/Dropdown';
import { PatternTag, StatusBadge } from '../../components/EventCard';
import { PressScale } from '../../components/motion/PressScale';
import { EmptyCard, Notice, Screen, Txt } from '../../components/ui';
import { EVENT_LABEL, patternLabel, sortNewestFirst, tableStatus, tableStatusLabel, type TableStatus } from '../../services/events';
import { useApp } from '../../state/AppState';
import { radius, space, TOUCH } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';
import type { PossibleEvent } from '../../types';
import { dayKey, formatDate, formatTime, LONG_MONTHS } from '../../utils/format';

type Filter = 'all' | TableStatus;
type Sort = 'newest' | 'oldest';

// Same statuses as Reports, so one record reads the same on both pages.
const FILTERS: Option<Filter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'canceled', label: 'Cancelled' },
];
const SORTS: Option<Sort>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];
const EMPTY: Record<Filter, string> = {
  all: 'No events yet. Simulated alerts are saved here.',
  needs_review: 'Nothing needs review.',
  reviewed: 'No reviewed events yet.',
  canceled: 'No cancelled alerts.',
};

/**
 * Calendar plus a chronological timeline grouped by day. The calendar's scope (All, Month, Week, Day) narrows
 * the list; each row opens the record.
 */
export default function History() {
  const c = useTheme();
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [scope, setScope] = useState<CalendarScope>('all');
  const [day, setDay] = useState<number | null>(null); // start of the picked calendar day
  // Months away from the newest record's month. Records load after mount, so the base month follows them.
  const [offset, setOffset] = useState(0);
  const [now] = useState(() => Date.now()); // fixed for this visit

  const byStatus = useMemo(() => events.filter((e) => filter === 'all' || tableStatus(e) === filter), [events, filter]);
  const newest = new Date(events.reduce((m, e) => Math.max(m, e.timestamp), 0) || now);
  const month = new Date(newest.getFullYear(), newest.getMonth() + offset, 1);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime();
  const period =
    scope === 'month'
      ? { start: month.getTime(), end: monthEnd, label: `${LONG_MONTHS[month.getMonth()]} ${month.getFullYear()}` }
      : scope === 'week' && day !== null
        ? { start: weekStart(day), end: addDays(weekStart(day), 7), label: weekLabel(weekStart(day)) }
        : scope === 'day' && day !== null
          ? { start: day, end: addDays(day, 1), label: formatDate(day, true) }
          : null;
  const from = period?.start ?? null;
  const to = period?.end ?? null;
  const shown = useMemo(
    () => (from === null || to === null ? byStatus : byStatus.filter((e) => e.timestamp >= from && e.timestamp < to)),
    [byStatus, from, to],
  );

  const chooseScope = (s: CalendarScope) => {
    setScope(s);
    if (s === 'all') return setDay(null);
    // Week and Day start on the newest record in the shown month, or on its first day.
    if ((s === 'week' || s === 'day') && day === null) {
      const inMonth = byStatus.filter((e) => e.timestamp >= month.getTime() && e.timestamp < monthEnd);
      setDay(startOfDay(sortNewestFirst(inMonth)[0]?.timestamp ?? month.getTime()));
    }
  };
  const pick = (ts: number) => {
    if (scope === 'day' && day === ts) {
      // Tapping the picked day again shows everything.
      setScope('all');
      return setDay(null);
    }
    setDay(ts);
    if (scope === 'all' || scope === 'month') setScope('day');
  };
  const clear = () => {
    setScope('all');
    setDay(null);
  };

  const groups = useMemo(() => {
    const newest = sortNewestFirst(shown);
    const list = sort === 'newest' ? newest : [...newest].reverse();
    const map = new Map<string, { label: string; items: PossibleEvent[] }>();
    for (const e of list) {
      const key = dayKey(e.timestamp);
      if (!map.has(key)) map.set(key, { label: formatDate(e.timestamp, true), items: [] });
      map.get(key)!.items.push(e);
    }
    return [...map.values()];
  }, [shown, sort]);

  return (
    <Screen top title="History">
      <View style={styles.filters}>
        <Dropdown label="Filter" value={filter} options={FILTERS} onChange={setFilter} />
        <Dropdown label="Sort" value={sort} options={SORTS} onChange={setSort} />
      </View>

      <CalendarMonth
        events={byStatus}
        month={month}
        onMonth={(d) => setOffset((o) => o + d)}
        scope={scope}
        onScope={chooseScope}
        picked={day}
        onPick={pick}
      />

      {period ? (
        <View style={styles.dayBar}>
          <Txt v="small" style={[styles.dayLabel, styles.grow]} accessibilityLiveRegion="polite">
            {period.label} · {shown.length} {shown.length === 1 ? 'event' : 'events'}
          </Txt>
          <Pressable accessibilityRole="button" onPress={clear} style={styles.clear}>
            <Txt v="small" color={c.primary} style={styles.dayLabel}>Show all</Txt>
          </Pressable>
        </View>
      ) : null}

      {groups.length === 0 ? <EmptyCard>{period ? 'Nothing in this period for this filter.' : EMPTY[filter]}</EmptyCard> : null}

      {groups.map((g) => (
        <View key={g.label} style={styles.group}>
          <Text style={[styles.day, { color: c.textMuted }]}>{g.label}</Text>
          {g.items.map((e) => {
            const status = tableStatus(e);
            return (
              <PressScale
                key={e.id}
                accessibilityRole="button"
                accessibilityLabel={`${EVENT_LABEL}, ${formatTime(e.timestamp)}, ${patternLabel[e.pattern ?? 'none']}, ${tableStatusLabel[status]}`}
                onPress={() => router.push(`/event/${e.id}`)}
                style={[
                  styles.item,
                  { backgroundColor: c.surface, borderColor: c.divider },
                ]}
              >
                <View style={styles.text}>
                  <View style={styles.line}>
                    <Text style={[styles.title, { color: c.text }]}>{EVENT_LABEL}</Text>
                    <Text style={[styles.time, { color: c.textMuted }]}>{formatTime(e.timestamp)}</Text>
                  </View>
                  <View style={styles.tags}>
                    <PatternTag pattern={e.pattern} />
                    <StatusBadge event={e} />
                  </View>
                </View>
                <ChevronRight size={18} color={c.textMuted} />
              </PressScale>
            );
          })}
        </View>
      ))}

      <Notice>“Demo data” records are samples, not detections.</Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.sm, zIndex: 2 },
  dayBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -space.md },
  dayLabel: { fontWeight: '600' },
  grow: { flex: 1 },
  clear: { minHeight: TOUCH, justifyContent: 'center', paddingLeft: space.md },
  group: { gap: GROUP_GAP },
  day: { fontSize: 14, fontWeight: '600', paddingLeft: 2 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP, paddingVertical: space.md, paddingHorizontal: space.lg,
    borderRadius: radius.lg, borderWidth: 1,
  },
  text: { flex: 1, gap: 6, minWidth: 0 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  title: { fontSize: 16, fontWeight: '600' },
  time: { fontSize: 13, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});
