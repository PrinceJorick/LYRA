import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { Dropdown, type Option } from '../../components/Dropdown';
import { Card, Labelled, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { activity, tableStatus, type ActivityRange, type ActivityUnit, type TableStatus } from '../../services/events';
import { associations, MIN_LINKED } from '../../services/insights';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import type { DailyCheckIn, MedicationAdherence, PossibleEvent, SleepBand, StressLevel } from '../../types';
import { dayKey, formatDate, MONTHS } from '../../utils/format';

const SLEEP = [
  { value: 'lt5' as SleepBand, label: '< 5 h' },
  { value: '5to7' as SleepBand, label: '5–7 h' },
  { value: 'gt7' as SleepBand, label: '7+ h' },
];
const MEDS = [
  { value: 'taken' as MedicationAdherence, label: 'Taken' },
  { value: 'delayed' as MedicationAdherence, label: 'Delayed' },
  { value: 'missed' as MedicationAdherence, label: 'Missed' },
];
const STRESS = [
  { value: 'low' as StressLevel, label: 'Low' },
  { value: 'moderate' as StressLevel, label: 'Moderate' },
  { value: 'high' as StressLevel, label: 'High' },
];
// Title and its sentence sit close together; cards keep the page gap between them.
const TIGHT = { gap: space.xs };
const NAMES: Record<string, string> = { sleep: 'Sleep', medication: 'Medication', stress: 'Stress or illness' };

export default function Insights() {
  const { events, checkIns, saveCheckIn } = useApp();
  const [now] = useState(() => Date.now()); // fixed for this visit
  const today = dayKey(now);
  const saved = checkIns.find((x) => x.date === today);
  // Answers are kept here until all three are chosen; only a complete check-in is saved.
  // Saved answers can arrive after mount (storage loads asynchronously), so they sit under the draft.
  const [draft, setDraft] = useState<Partial<DailyCheckIn>>({});
  const answers: Partial<DailyCheckIn> = { ...saved, ...draft };
  const assoc = useMemo(() => associations(events, checkIns), [events, checkIns]);
  const sampleOnly = checkIns.every((x) => x.date < today);
  const complete = !!(answers.sleep && answers.medication && answers.stress);

  const choose = (patch: Partial<DailyCheckIn>) => {
    const next = { ...answers, ...patch };
    setDraft(next);
    if (next.sleep && next.medication && next.stress) {
      saveCheckIn({ date: today, sleep: next.sleep, medication: next.medication, stress: next.stress });
    }
  };

  return (
    <Screen top title="Insights">
      <Section title="Activity">
        <ActivityChart events={events} />
      </Section>

      <Section title="Today's check-in">
        <Card>
          <Txt v="caption" muted>{formatDate(now, true)}</Txt>
          <Stack gap={space.xl}>
            <Labelled label="Sleep">
              <Segmented options={SLEEP} value={answers.sleep ?? null} onChange={(v) => choose({ sleep: v })} accessibilityLabel="Sleep duration" />
            </Labelled>
            <Labelled label="Medication">
              <Segmented options={MEDS} value={answers.medication ?? null} onChange={(v) => choose({ medication: v })} accessibilityLabel="Medication adherence" />
            </Labelled>
            <Labelled label="Stress or illness">
              <Segmented options={STRESS} value={answers.stress ?? null} onChange={(v) => choose({ stress: v })} accessibilityLabel="Stress or illness" />
            </Labelled>
          </Stack>
          <Txt v="caption" muted>{complete ? 'Saved for today.' : 'Choose all three to save.'}</Txt>
        </Card>
      </Section>

      <Section title="Observed associations">
        <Txt v="caption" muted>Each event is matched to the check-in from its day. Descriptive only.</Txt>
        {assoc.linked < MIN_LINKED ? (
          <Card style={TIGHT}>
            <Txt v="h3">Not enough yet</Txt>
            <Txt v="small" muted>
              {assoc.linked} of {MIN_LINKED} events {assoc.linked === 1 ? 'has' : 'have'} a same-day check-in. Patterns appear at {MIN_LINKED}.
            </Txt>
          </Card>
        ) : (
          assoc.items.map((a) => (
            <Card key={a.id} style={TIGHT}>
              <Txt v="h3">{NAMES[a.id]}</Txt>
              <Txt v="small" muted>{a.text}</Txt>
            </Card>
          ))
        )}
        <Notice>Observational only. Not a cause, prediction or medical advice.</Notice>
      </Section>

      {sampleOnly ? <Txt v="caption" muted>Check-ins before today are sample records.</Txt> : null}
    </Screen>
  );
}

const BAR_MAX = 64; // tallest bar, points
const RANGES: { value: ActivityRange; label: string }[] = [
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '1y', label: '1Y' },
];
const STATUSES: Option<'all' | TableStatus>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'canceled', label: 'Cancelled' },
];

/** Start of a bin as an axis or screen-reader label. */
function binLabel(ts: number, unit: ActivityUnit) {
  const d = new Date(ts);
  return unit === 'month' ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : formatDate(ts);
}

/** Events per day, week or month up to the latest record, as bars. Range and status are chosen above it. */
function ActivityChart({ events }: { events: PossibleEvent[] }) {
  const c = useTheme();
  const [range, setRange] = useState<ActivityRange>('14d');
  const [status, setStatus] = useState<'all' | TableStatus>('all');
  const [now] = useState(() => Date.now()); // fixed for this visit
  // The window ends at the newest record of any status, so changing the status keeps the same dates.
  const latest = useMemo(() => events.reduce((m, e) => Math.max(m, e.timestamp), 0) || now, [events, now]);
  const { bins, unit } = useMemo(
    () => activity(events.filter((e) => status === 'all' || tableStatus(e) === status), range, latest),
    [events, status, range, latest],
  );
  const max = Math.max(1, ...bins.map((b) => b.count));
  const total = bins.reduce((n, b) => n + b.count, 0);
  const counts = bins.length <= 14; // numbers above the bars only while they fit
  const said = bins.filter((b) => b.count).map((b) => `${unit === 'week' ? 'week of ' : ''}${binLabel(b.start, unit)}: ${b.count}`).join('; ');
  return (
    <Card>
      <Segmented options={RANGES} value={range} onChange={setRange} accessibilityLabel="Time range" compact />
      <View style={styles.row}>
        <Dropdown label="Show" value={status} options={STATUSES} onChange={setStatus} />
        <Txt v="small" style={styles.total}>{total} {total === 1 ? 'event' : 'events'}</Txt>
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Bar chart of events per ${unit}. ${said || 'No events'}`}
        style={[styles.chart, { gap: counts ? 5 : 2 }]}
      >
        {bins.map((b) => (
          <View key={b.start} style={styles.col}>
            {counts && b.count ? <Text style={[styles.count, { color: c.textMuted }]}>{b.count}</Text> : null}
            <View
              style={[
                styles.bar,
                { height: b.count ? 8 + (b.count / max) * (BAR_MAX - 8) : 3, backgroundColor: b.count ? c.primaryFill : c.divider },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.axis}>
        <Txt v="caption" muted>{binLabel(bins[0].start, unit)}</Txt>
        <Txt v="caption" muted>{binLabel(unit === 'month' ? bins[bins.length - 1].start : latest, unit)}</Txt>
      </View>
      <Txt v="caption" muted>One bar per {unit}, ending at the latest record.</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  total: { fontWeight: '600' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: BAR_MAX + 18 },
  col: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { alignSelf: 'stretch', borderRadius: 3 },
  count: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
