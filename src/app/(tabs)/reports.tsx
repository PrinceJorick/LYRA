import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Dropdown, type Option } from '../../components/Dropdown';
import { EventReportsTable, type SortKey } from '../../components/reports/EventReportsTable';
import { EmptyCard, Screen } from '../../components/ui';
import { tableStatus, type TableStatus } from '../../services/events';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import type { PossibleEvent } from '../../types';

type Filter = 'all' | TableStatus;
const FILTERS: Option<Filter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'canceled', label: 'Cancelled' },
];
const SORTS: Option<SortKey>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'status', label: 'By status' },
];
const STATUS_ORDER: Record<TableStatus, number> = { needs_review: 0, canceled: 1, reviewed: 2 };

export default function Reports() {
  const { events } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<SortKey>('newest');

  const rows = useMemo(() => {
    const f = events.filter((e) => filter === 'all' || tableStatus(e) === filter);
    return [...f].sort((a: PossibleEvent, b: PossibleEvent) => {
      if (sort === 'status') return STATUS_ORDER[tableStatus(a)] - STATUS_ORDER[tableStatus(b)] || b.timestamp - a.timestamp;
      return sort === 'oldest' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp;
    });
  }, [events, filter, sort]);

  return (
    <Screen top title="Reports">
      <View style={styles.filters}>
        <Dropdown label="Filter" value={filter} options={FILTERS} onChange={setFilter} />
        <Dropdown label="Sort" value={sort} options={SORTS} onChange={setSort} />
      </View>

      {rows.length === 0 ? <EmptyCard>No records match this filter.</EmptyCard> : <EventReportsTable events={rows} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.sm, zIndex: 2 },
});
