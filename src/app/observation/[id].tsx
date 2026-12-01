import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, Field, Labelled, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import {
  ANSWERS, emptyObservation, FEATURE_OPTIONS, MEASURED_OPTIONS, PACE_OPTIONS, REPORTER_OPTIONS, WITNESSED_OPTIONS,
} from '../../services/observation';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import type { Observation } from '../../types';
import { formatDateTime } from '../../utils/format';

/** Single-choice chips. Tapping the chosen chip again clears it, so no question is ever forced. */
function Choice<T extends string>({
  label, options, value, onChange,
}: { label: string; options: readonly { value: T; label: string }[]; value?: T; onChange: (v: T | undefined) => void }) {
  return (
    <Labelled label={label}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
        {options.map((o) => (
          <Chip key={o.value} role="radio" label={o.label} selected={value === o.value} onPress={() => onChange(value === o.value ? undefined : o.value)} />
        ))}
      </View>
    </Labelled>
  );
}

/**
 * Patient / witness questionnaire, sections A–G, worded after ILAE seizure-description terms (see
 * services/observation). Every answer is optional and "Unsure" / "Not seen" are valid. Save draft keeps an
 * unfinished account to continue later; nothing here classifies the event.
 */
export default function ObservationForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, saveObservation } = useApp();
  const event = events.find((e) => e.id === id);
  const [o, setO] = useState<Observation>(() => event?.observation ?? emptyObservation());

  if (!event)
    return (
      <Screen back="close" title="Observation">
        <Txt muted>This event could not be found.</Txt>
      </Screen>
    );

  const set = <K extends keyof Observation>(k: K) => (v: Observation[K]) => setO((cur) => ({ ...cur, [k]: v }));
  const text = (k: 'startNote' | 'durationApprox' | 'activityBefore' | 'firstChange' | 'phases' | 'recoveryTime' | 'recovery' | 'notes') => ({
    value: o[k],
    onChangeText: set(k),
  });
  const toggle = (f: string) =>
    setO((cur) => ({ ...cur, features: cur.features.includes(f) ? cur.features.filter((x) => x !== f) : [...cur.features, f] }));
  const save = (complete: boolean) => {
    const trim = (s: string) => s.trim();
    saveObservation(event.id, {
      ...o,
      startNote: trim(o.startNote), durationApprox: trim(o.durationApprox), activityBefore: trim(o.activityBefore),
      firstChange: trim(o.firstChange), phases: trim(o.phases), recoveryTime: trim(o.recoveryTime),
      recovery: trim(o.recovery), notes: trim(o.notes), complete, recordedAt: Date.now(),
    });
    router.back();
  };

  return (
    <Screen
      back="close"
      title="Observation"
      keyboard
      footer={
        <View style={styles.footer}>
          <Button kind="secondary" label="Save draft" onPress={() => save(false)} style={{ flex: 1 }} />
          <Button label="Save" onPress={() => save(true)} style={{ flex: 1 }} />
        </View>
      }
    >
      <Stack>
        <Txt v="caption" muted>{formatDateTime(event.timestamp, true)} · {event.id}</Txt>
        <Notice>Describe what you saw. Every question is optional. This does not classify or diagnose the event.</Notice>

        <Section title="Event">
          <Choice label="Who is filling this in?" options={REPORTER_OPTIONS} value={o.reporter} onChange={(v) => set('reporter')(v ?? 'witness')} />
          <Choice label="Was it seen directly?" options={WITNESSED_OPTIONS} value={o.witnessed} onChange={set('witnessed')} />
          <Field label="When did it begin?" placeholder="e.g. around 9 PM" {...text('startNote')} />
          <Field label="How long did it last?" placeholder="e.g. about 1 minute" {...text('durationApprox')} />
          <Choice label="Was the time measured?" options={MEASURED_OPTIONS} value={o.durationMeasured} onChange={set('durationMeasured')} />
        </Section>

        <Section title="Beginning">
          <Field label="What was the person doing just before?" {...text('activityBefore')} />
          <Choice label="How did it start?" options={PACE_OPTIONS} value={o.onset} onChange={set('onset')} />
          <Field label="What was the first change you noticed?" multiline {...text('firstChange')} />
        </Section>

        <Section title="What you saw">
          <Txt v="caption" muted>Choose all that apply.</Txt>
          <View style={styles.chips}>
            {FEATURE_OPTIONS.map((f) => (
              <Chip key={f.id} role="checkbox" label={f.label} selected={o.features.includes(f.id)} onPress={() => toggle(f.id)} />
            ))}
          </View>
        </Section>

        <Section title="Awareness and response">
          <Choice label="Did they respond when spoken to?" options={ANSWERS} value={o.respondedToVoice} onChange={set('respondedToVoice')} />
          <Choice label="Could they follow a simple instruction?" options={ANSWERS} value={o.followedInstructions} onChange={set('followedInstructions')} />
          <Choice label="Did they seem aware of what was happening?" options={ANSWERS} value={o.aware} onChange={set('aware')} />
          <Choice label="Do they remember it afterwards?" options={ANSWERS} value={o.remembers} onChange={set('remembers')} />
        </Section>

        <Section title="How it changed">
          <Choice label="Did the movements or behaviour change during it?" options={ANSWERS} value={o.changedDuring} onChange={set('changedDuring')} />
          <Field label="Describe any phases, in order" placeholder="e.g. stiff first, then jerking" multiline {...text('phases')} />
          <Choice label="How did it stop?" options={PACE_OPTIONS} value={o.ending} onChange={set('ending')} />
        </Section>

        <Section title="Afterwards">
          <Field label="How long until they were back to usual?" {...text('recoveryTime')} />
          <Choice label="Tired or confused?" options={ANSWERS} value={o.tiredOrConfused} onChange={set('tiredOrConfused')} />
          <Choice label="Trouble speaking or finding words?" options={ANSWERS} value={o.speechDifficulty} onChange={set('speechDifficulty')} />
          <Choice label="Did they need help?" options={ANSWERS} value={o.assistanceNeeded} onChange={set('assistanceNeeded')} />
          <Field label="Other changes afterwards" multiline {...text('recovery')} />
        </Section>

        <Field label="Other notes" multiline {...text('notes')} />
      </Stack>
    </Screen>
  );
}

const styles = {
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: space.sm, rowGap: GROUP_GAP },
  footer: { flexDirection: 'row' as const, gap: space.sm },
};
