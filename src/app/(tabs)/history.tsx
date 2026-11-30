import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Dropdown, type Option } from '../../components/Dropdown';
import { PatternTag, ReviewBadge } from '../../components/EventCard';
import { PressScale } from '../../components/motion/PressScale';
import { Card, Notice, Screen, Txt } from '../../components/ui';
import { filterByReview, patternLabel, reviewLabel, sortNewestFirst } from '../../services/events';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { GROUP_GAP, SECTION_GAP } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';
import type { PossibleEvent, ReviewStatus } from '../../types';
import { dayKey, formatDate, formatTime } from '../../utils/format';

type Filter = 'all' | ReviewStatus;
type Sort = 'newest' | 'oldest';

const FILTERS: Option<Filter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'reviewed', label: 'Reviewed' },
];
const SORTS: Option<Sort>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];
const EMPTY: Record<Filter, string> = {
  all: 'No events yet. Simulated alerts are saved here.',
  needs_review: 'Nothing needs review.',
  reviewed: 'No reviewed events yet.',
};

/** Chronological timeline grouped by day. Each row opens the event record. */
export default function History() {
  const c = useTheme();
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');

  const groups = useMemo(() => {
    const newest = sortNewestFirst(filterByReview(events, filter));
    const list = sort === 'newest' ? newest : [...newest].reverse();
    const map = new Map<string, { label: string; items: PossibleEvent[] }>();
    for (const e of list) {
      const key = dayKey(e.timestamp);
      if (!map.has(key)) map.set(key, { label: formatDate(e.timestamp, true), items: [] });
      map.get(key)!.items.push(e);
    }
    return [...map.values()];
  }, [events, filter, sort]);

  return (
    <Screen top title="History">
      <View style={styles.filters}>
        <Dropdown label="Filter" value={filter} options={FILTERS} onChange={setFilter} />
        <Dropdown label="Sort" value={sort} options={SORTS} onChange={setSort} />
      </View>

      {groups.length === 0 ? (
        <Card style={styles.empty}>
          <Txt muted accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{EMPTY[filter]}</Txt>
        </Card>
      ) : null}

      {groups.map((g) => (
        <View key={g.label} style={styles.group}>
          <Text style={[styles.day, { color: c.textMuted }]}>{g.label}</Text>
          {g.items.map((e) => (
            <PressScale
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={`Possible event, ${formatTime(e.timestamp)}, ${patternLabel[e.pattern ?? 'none']}, ${reviewLabel[e.review]}`}
              onPress={() => router.push(`/event/${e.id}`)}
              style={[
                styles.item,
                e.review === 'needs_review'
                  ? { backgroundColor: c.surface, borderColor: c.warning, borderWidth: 1.5 }
                  : { backgroundColor: c.glass, borderColor: c.glassBorder },
              ]}
            >
              <View style={styles.text}>
                <View style={styles.line}>
                  <Text style={[styles.title, { color: c.text }]}>Possible event</Text>
                  <Text style={[styles.time, { color: c.textMuted }]}>{formatTime(e.timestamp)}</Text>
                </View>
                <View style={styles.tags}>
                  <PatternTag pattern={e.pattern} />
                  <ReviewBadge event={e} />
                </View>
              </View>
              <ChevronRight size={18} color={c.textMuted} />
            </PressScale>
          ))}
        </View>
      ))}

      <Notice>“Demo data” records are samples, not detections.</Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.sm, zIndex: 2 },
  empty: { alignItems: 'center', paddingVertical: SECTION_GAP },
  group: { gap: GROUP_GAP },
  day: { fontSize: 14, fontWeight: '600', paddingLeft: 2 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP, paddingVertical: space.md, paddingHorizontal: space.lg,
    borderRadius: 20, borderWidth: 1,
  },
  text: { flex: 1, gap: 2, minWidth: 0 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  title: { fontSize: 16, fontWeight: '600' },
  time: { fontSize: 13, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});
