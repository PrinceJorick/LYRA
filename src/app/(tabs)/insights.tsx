import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { Card, Notice, Screen, Section, Txt } from '../../components/ui';
import { associations, MIN_LINKED } from '../../services/insights';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import type { DailyCheckIn, MedicationAdherence, SleepBand, StressLevel } from '../../types';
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
const NAMES: Record<string, string> = { sleep: 'Sleep', medication: 'Medication', stress: 'Stress or illness' };

export default function Insights() {
  const { events, checkIns, saveCheckIn } = useApp();
  const [now] = useState(() => Date.now()); // fixed for this visit
  const today = dayKey(now);
  const saved = checkIns.find((x) => x.date === today);
  // Answers are kept here until all three are chosen; only a complete check-in is saved.
  const [draft, setDraft] = useState<Partial<DailyCheckIn>>(saved ?? {});
  const assoc = useMemo(() => associations(events, checkIns), [events, checkIns]);
  const sampleOnly = checkIns.every((x) => x.date < today);
  const complete = !!(saved ?? (draft.sleep && draft.medication && draft.stress));

  const choose = (patch: Partial<DailyCheckIn>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (next.sleep && next.medication && next.stress) {
      saveCheckIn({ date: today, sleep: next.sleep, medication: next.medication, stress: next.stress });
    }
  };

  return (
    <Screen top title="Insights">
      <Section title="Today's check-in">
        <Card>
          <Txt v="caption" muted>{formatDate(now, true)}</Txt>
          <Field label="Sleep">
            <Segmented options={SLEEP} value={draft.sleep ?? null} onChange={(v) => choose({ sleep: v })} accessibilityLabel="Sleep duration" />
          </Field>
          <Field label="Medication">
            <Segmented options={MEDS} value={draft.medication ?? null} onChange={(v) => choose({ medication: v })} accessibilityLabel="Medication adherence" />
          </Field>
          <Field label="Stress or illness">
            <Segmented options={STRESS} value={draft.stress ?? null} onChange={(v) => choose({ stress: v })} accessibilityLabel="Stress or illness" />
          </Field>
          <Txt v="caption" muted>{complete ? 'Saved for today.' : 'Choose all three to save.'}</Txt>
        </Card>
      </Section>

      <Section title="Observed associations">
        <Txt v="caption" muted>Each event is matched to the check-in from its day. Descriptive only.</Txt>
        {assoc.linked < MIN_LINKED ? (
          <Card>
            <Txt v="h3">Not enough yet</Txt>
            <Txt v="small" muted>
              {assoc.linked} of {MIN_LINKED} events have a same-day check-in. Patterns appear at {MIN_LINKED}.
            </Txt>
          </Card>
        ) : (
          assoc.items.map((a) => (
            <Card key={a.id}>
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Txt v="small" style={{ fontWeight: '600' }}>{label}</Txt>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm, marginTop: GROUP_GAP },
});
