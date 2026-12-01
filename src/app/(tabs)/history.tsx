import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { EventCalendar, periodOf, startOfDay, type CalendarView } from '../../components/EventCalendar';
import { Dropdown, type Option } from '../../components/Dropdown';
import { PatternTag, StatusBadge } from '../../components/EventCard';
import { PressScale } from '../../components/motion/PressScale';
import { EmptyCard, Notice, Screen, Txt } from '../../components/ui';
import { EVENT_LABEL, patternLabel, sortNewestFirst, tableStatus, tableStatusLabel, type TableStatus } from '../../services/events';
import { useApp } from '../../state/AppState';
import { radius, space } from '../../theme/colors';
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

/**
 * Calendar (month, week or day) above a timeline grouped by day. The list shows what the calendar shows,
 * narrowed by the status filter; each row opens the record.
 */
export default function History() {
  const c = useTheme();
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [view, setView] = useState<CalendarView>('month');
  // The date shown. Until the person moves, it follows the newest record (records load after mount).
  const [chosen, setChosen] = useState<number | null>(null);
  const [now] = useState(() => Date.now()); // fixed for this visit

  const byStatus = useMemo(() => events.filter((e) => filter === 'all' || tableStatus(e) === filter), [events, filter]);
  const at = chosen ?? startOfDay(events.reduce((m, e) => Math.max(m, e.timestamp), 0) || now);
  const { start, end } = periodOf(view, at);
  const shown = useMemo(() => byStatus.filter((e) => e.timestamp >= start && e.timestamp < end), [byStatus, start, end]);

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

      <EventCalendar
        events={byStatus}
        view={view}
        onView={setView}
        at={at}
        onAt={setChosen}
        now={now}
        onOpen={(id) => router.push(`/event/${id}`)}
      />

      <Txt v="small" style={styles.count} accessibilityLiveRegion="polite">
        {shown.length} {shown.length === 1 ? 'event' : 'events'} this {view}
      </Txt>

      {groups.length === 0 ? <EmptyCard>{byStatus.length ? `Nothing this ${view}.` : EMPTY[filter]}</EmptyCard> : null}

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
  count: { fontWeight: '600', marginTop: -space.sm },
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
