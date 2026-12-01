import { router } from 'expo-router';
import { Check, ChevronRight, ClipboardPen } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EventCalendar, periodOf, startOfDay, type CalendarView } from '../../components/EventCalendar';
import { Dropdown, type Option } from '../../components/Dropdown';
import { PatternTag, StatusBadge } from '../../components/EventCard';
import { PressScale } from '../../components/motion/PressScale';
import { EmptyCard, Notice, Screen, Txt } from '../../components/ui';
import { EVENT_LABEL, patternLabel, sortNewestFirst, tableStatus, tableStatusLabel, type TableStatus } from '../../services/events';
import { formatDuration, observationState, observationStateLabel, type ObservationState } from '../../services/observation';
import { useApp } from '../../state/AppState';
import { radius, space } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';
import type { PossibleEvent } from '../../types';
import { addDays, dayKey, formatDate, formatTime } from '../../utils/format';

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
const OBSERVE: Record<ObservationState, string> = { none: 'Observe', draft: 'Finish', complete: 'Observed' };
const EMPTY: Record<Filter, string> = {
  all: 'No events yet. Simulated alerts are saved here.',
  needs_review: 'Nothing needs review.',
  reviewed: 'No reviewed events yet.',
  canceled: 'No cancelled alerts.',
};

/**
 * Calendar (month, week or day) above a timeline grouped by day. The list shows what the calendar shows,
 * narrowed by the status filter, or only the selected date once one is tapped; each row opens the record.
 */
export default function History() {
  const c = useTheme();
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [view, setView] = useState<CalendarView>('month');
  // The date shown. Until the person moves, it follows the newest record (records load after mount).
  const [chosen, setChosen] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null); // start of the tapped date
  const [now] = useState(() => Date.now()); // fixed for this visit

  const byStatus = useMemo(() => events.filter((e) => filter === 'all' || tableStatus(e) === filter), [events, filter]);
  const at = chosen ?? startOfDay(events.reduce((m, e) => Math.max(m, e.timestamp), 0) || now);
  const period = periodOf(view, at);
  // A selected date narrows the list while it is inside the period shown (Day view is one date already).
  const sel = view !== 'day' && selected !== null && selected >= period.start && selected < period.end ? selected : null;
  const [start, end] = sel !== null ? [sel, addDays(sel, 1)] : [period.start, period.end];
  const shown = useMemo(() => byStatus.filter((e) => e.timestamp >= start && e.timestamp < end), [byStatus, start, end]);
  const scope = sel !== null ? formatDate(sel) : `this ${view}`;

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
        selected={sel}
        onSelect={setSelected}
      />

      <View style={styles.countRow}>
        <Txt v="small" style={styles.count} accessibilityLiveRegion="polite">
          {shown.length} {shown.length === 1 ? 'event' : 'events'} {sel !== null ? 'on ' : ''}{scope}
        </Txt>
        {sel !== null ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setSelected(null)}>
            <Text style={[styles.clear, { color: c.primary }]}>Show whole {view}</Text>
          </Pressable>
        ) : null}
      </View>

      {groups.length === 0 ? (
        <EmptyCard>{byStatus.length ? (sel !== null ? 'No events recorded on this date.' : `Nothing ${scope}.`) : EMPTY[filter]}</EmptyCard>
      ) : null}

      {groups.map((g) => (
        <View key={g.label} style={styles.group}>
          <Text style={[styles.day, { color: c.textMuted }]}>{g.label}</Text>
          {g.items.map((e) => {
            const status = tableStatus(e);
            const obs = observationState(e.observation);
            const canObserve = status !== 'canceled';
            return (
              <View key={e.id}>
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel={`${EVENT_LABEL}, ${formatTime(e.timestamp)}, ${e.id}, ${patternLabel[e.pattern ?? 'none']}, ${tableStatusLabel[status]}, ${observationStateLabel[obs]}`}
                  accessibilityHint="Opens event details"
                  onPress={() => router.push(`/event/${e.id}`)}
                  style={[
                    styles.item,
                    { backgroundColor: c.surface, borderColor: c.divider },
                  ]}
                >
                  <View style={styles.line}>
                    <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{EVENT_LABEL}</Text>
                    <Text style={[styles.time, { color: c.textMuted }]}>{formatTime(e.timestamp)}</Text>
                    <ChevronRight size={18} color={c.textMuted} />
                  </View>
                  <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>
                    {e.id} · {formatDuration(e.durationSec)} · {e.classification ? 'Clinician classified' : 'Not classified'}
                  </Text>
                  <View style={[styles.foot, { borderTopColor: c.divider }]}>
                    <View style={[styles.tags, canObserve && styles.tagsRoom]}>
                      <PatternTag pattern={e.pattern} />
                      <StatusBadge event={e} />
                    </View>
                  </View>
                </PressScale>
                {/* Beside the row, not inside it: a button may not contain another button. */}
                {canObserve ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${OBSERVE[obs]} for ${e.id}`}
                    hitSlop={10}
                    onPress={() => router.push(`/observation/${e.id}`)}
                    style={[styles.observe, styles.observeAt, { backgroundColor: obs === 'complete' ? c.tint : c.inset }]}
                  >
                    {obs === 'complete' ? <Check size={13} color={c.primary} /> : <ClipboardPen size={13} color={c.text} />}
                    <Text style={[styles.observeText, { color: obs === 'complete' ? c.primary : c.text }]}>{OBSERVE[obs]}</Text>
                  </Pressable>
                ) : null}
              </View>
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
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginTop: -space.sm },
  count: { fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 12, fontVariant: ['tabular-nums'] },
  group: { gap: GROUP_GAP },
  day: { fontSize: 14, fontWeight: '600', paddingLeft: 2 },
  item: { gap: 6, paddingTop: space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, fontSize: 16, fontWeight: '600' },
  time: { fontSize: 13, fontVariant: ['tabular-nums'] },
  foot: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm,
    marginTop: space.xs, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, flex: 1 },
  observe: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 10, borderRadius: radius.pill },
  // Sits over the footer's right end: bottom padding (sm) + half the footer row minus half its height.
  observeAt: { position: 'absolute', right: space.lg, bottom: space.sm + 1 },
  tagsRoom: { paddingRight: 104 },
  observeText: { fontSize: 12, fontWeight: '700' },
  clear: { fontSize: 14, fontWeight: '600' },
});
