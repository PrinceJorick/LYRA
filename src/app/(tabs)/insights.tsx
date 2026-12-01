import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { Card, Labelled, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { eventStats } from '../../services/events';
import { associations, MIN_LINKED } from '../../services/insights';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import type { DailyCheckIn, MedicationAdherence, PossibleEvent, SleepBand, StressLevel } from '../../types';
import { dayKey, formatDate } from '../../utils/format';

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

/** Events per day for the 14 days up to the latest record, as bars. */
function ActivityChart({ events }: { events: PossibleEvent[] }) {
  const c = useTheme();
  const st = useMemo(() => eventStats(events), [events]);
  const max = Math.max(1, ...st.perDay.map((d) => d.count));
  const total = st.perDay.reduce((n, d) => n + d.count, 0);
  const days = st.perDay.filter((d) => d.count).map((d) => `${formatDate(d.ts)}: ${d.count}`).join('; ');
  return (
    <Card>
      <Txt v="caption" muted>
        {total} {total === 1 ? 'event' : 'events'} in the 14 days to {formatDate(st.anchor)}, the latest record.
      </Txt>
      <View accessible accessibilityRole="image" accessibilityLabel={`Bar chart of events per day. ${days || 'No events'}`} style={styles.chart}>
        {st.perDay.map((d) => (
          <View key={d.key} style={styles.col}>
            {d.count ? <Text style={[styles.count, { color: c.textMuted }]}>{d.count}</Text> : null}
            <View
              style={[
                styles.bar,
                { height: d.count ? 8 + (d.count / max) * (BAR_MAX - 8) : 3, backgroundColor: d.count ? c.primaryFill : c.divider },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.axis}>
        <Txt v="caption" muted>{formatDate(st.perDay[0].ts)}</Txt>
        <Txt v="caption" muted>{formatDate(st.anchor)}</Txt>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: BAR_MAX + 18 },
  col: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { alignSelf: 'stretch', borderRadius: 3 },
  count: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
