import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarMonth } from '../../components/CalendarMonth';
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
import { dayKey, formatDate, formatTime } from '../../utils/format';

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

/** Calendar plus a chronological timeline grouped by day. Picking a day narrows the list; each row opens the record. */
export default function History() {
  const c = useTheme();
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [day, setDay] = useState<number | null>(null); // start of the picked calendar day

  const byStatus = useMemo(() => events.filter((e) => filter === 'all' || tableStatus(e) === filter), [events, filter]);
  const groups = useMemo(() => {
    const newest = sortNewestFirst(day === null ? byStatus : byStatus.filter((e) => dayKey(e.timestamp) === dayKey(day)));
    const list = sort === 'newest' ? newest : [...newest].reverse();
    const map = new Map<string, { label: string; items: PossibleEvent[] }>();
    for (const e of list) {
      const key = dayKey(e.timestamp);
      if (!map.has(key)) map.set(key, { label: formatDate(e.timestamp, true), items: [] });
      map.get(key)!.items.push(e);
    }
    return [...map.values()];
  }, [byStatus, day, sort]);

  return (
    <Screen top title="History">
      <View style={styles.filters}>
        <Dropdown label="Filter" value={filter} options={FILTERS} onChange={setFilter} />
        <Dropdown label="Sort" value={sort} options={SORTS} onChange={setSort} />
      </View>

      <CalendarMonth events={byStatus} selected={day} onSelect={setDay} />

      {day !== null ? (
        <View style={styles.dayBar}>
          <Txt v="small" style={styles.dayLabel}>Showing {formatDate(day, true)}</Txt>
          <Pressable accessibilityRole="button" onPress={() => setDay(null)} style={styles.clear}>
            <Txt v="small" color={c.primary} style={styles.dayLabel}>Show all days</Txt>
          </Pressable>
        </View>
      ) : null}

      {groups.length === 0 ? <EmptyCard>{day !== null ? 'Nothing on this day for this filter.' : EMPTY[filter]}</EmptyCard> : null}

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
                  { backgroundColor: c.surface },
                  status === 'needs_review' ? { borderColor: c.warning, borderWidth: 1.5 } : { borderColor: c.divider },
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
