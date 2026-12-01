import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { Dropdown, type Option } from '../../components/Dropdown';
import { Badge, Card, Divider, Labelled, Notice, Screen, Section, Stack, Txt, type Tone } from '../../components/ui';
import { SAMPLE_RANGE } from '../../data/sampleData';
import { activity, tableStatus, type ActivityRange, type ActivityUnit, type TableStatus } from '../../services/events';
import {
  adherence, adherenceLabel, buildDays, factors, factorStatusLabel, fromKey, patterns, recommendations, type Adherence, type FactorStatus,
} from '../../services/insights';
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
const STATUS_TONE: Record<FactorStatus, Tone> = { pattern: 'purple', insufficient: 'neutral', none: 'success' };

export default function Insights() {
  const c = useTheme();
  const { events, checkIns, contextLogs, saveCheckIn } = useApp();
  const [now] = useState(() => Date.now()); // fixed for this visit
  const today = dayKey(now);
  const saved = checkIns.find((x) => x.date === today);
  // Answers are kept here until all three are chosen; only a complete check-in is saved.
  // Saved answers can arrive after mount (storage loads asynchronously), so they sit under the draft.
  const [draft, setDraft] = useState<Partial<DailyCheckIn>>({});
  const answers: Partial<DailyCheckIn> = { ...saved, ...draft };
  const { days, planned } = useMemo(
    () => buildDays(events, checkIns, contextLogs, today, SAMPLE_RANGE.last),
    [events, checkIns, contextLogs, today],
  );
  const adh = useMemo(() => adherence(days), [days]);
  const facts = useMemo(() => factors(days), [days]);
  const lines = useMemo(() => patterns(days), [days]);
  const tips = recommendations(days, events, facts.some((f) => f.status === 'pattern'));
  const sampleOnly = checkIns.every((x) => x.sample || x.date < today);
  const fill: Record<Adherence, string> = { taken: c.success, delayed: c.warning, missed: c.primaryFill, not_recorded: c.divider };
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

      <Section title="Medication adherence">
        <Card>
          <Txt v="small" style={{ fontWeight: '600' }}>
            {adh.recorded} check-ins over {adh.totalDays} days · {adh.events} recorded {adh.events === 1 ? 'event' : 'events'}
          </Txt>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={adh.rows.map((r) => `${adherenceLabel[r.value]}: ${r.days} days`).join(', ')}
            style={[styles.stack, { backgroundColor: c.inset }]}
          >
            {adh.rows.map((r) => (r.days ? <View key={r.value} style={{ flex: r.days, backgroundColor: fill[r.value] }} /> : null))}
          </View>
          {adh.rows.map((r, i) => (
            <React.Fragment key={r.value}>
              {i ? <Divider /> : null}
              <View style={styles.adhRow}>
                <View style={[styles.swatch, { backgroundColor: fill[r.value] }]} />
                <Txt v="small" style={{ flex: 1 }}>{adherenceLabel[r.value]}</Txt>
                <Txt v="small" muted style={styles.num}>{r.days} {r.days === 1 ? 'day' : 'days'}</Txt>
                <Txt v="small" style={[styles.num, { fontWeight: '600' }]}>{r.events} {r.events === 1 ? 'event' : 'events'}</Txt>
              </View>
            </React.Fragment>
          ))}
          {planned.length ? (
            <Txt v="caption" muted>
              {planned.map((d) => formatDate(fromKey(d))).join(', ')}: planned, not yet recorded. Not counted.
            </Txt>
          ) : null}
        </Card>
      </Section>

      <Section title="Observed Patterns & Context">
        <Txt v="caption" muted>Counts from your records, matched by calendar day. Cancelled alerts are not counted.</Txt>
        <Card style={TIGHT}>
          {lines.map((l) => (
            <Txt key={l} v="small">{l}</Txt>
          ))}
        </Card>
        {facts.map((f) => (
          <Card key={f.id} style={TIGHT}>
            <View style={styles.factorHead}>
              <Txt v="h3" style={{ flex: 1 }}>{f.label}</Txt>
              <Badge label={factorStatusLabel[f.status]} tone={STATUS_TONE[f.status]} />
            </View>
            <Txt v="small" muted>{f.text}</Txt>
          </Card>
        ))}
        <Notice>
          These are associations in a small set of records. They do not show cause, predict events or estimate risk.
          LYRA does not forecast seizures.
        </Notice>
      </Section>

      <Section title="Suggestions">
        <Card style={TIGHT}>
          {tips.map((t) => (
            <Txt key={t} v="small">• {t}</Txt>
          ))}
          <Txt v="caption" muted>Never change or stop prescribed medication without your healthcare professional.</Txt>
        </Card>
      </Section>

      {sampleOnly ? <Txt v="caption" muted>Check-ins marked sample, and all events labelled Demo data, are simulated records.</Txt> : null}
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
  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  adhRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  num: { fontVariant: ['tabular-nums'], minWidth: 64, textAlign: 'right' },
  factorHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
