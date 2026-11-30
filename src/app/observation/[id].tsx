import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, Field, Labelled, Notice, Screen, Stack, Txt } from '../../components/ui';
import { MOVEMENT_OPTIONS, RESPONSIVENESS_OPTIONS } from '../../data/mockReports';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import type { Reporter, Responsiveness } from '../../types';
import { formatDateTime } from '../../utils/format';

export default function ObservationForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, saveObservation } = useApp();
  const event = events.find((e) => e.id === id);
  const prev = event?.observation;

  const [reporter, setReporter] = useState<Reporter>(prev?.reporter ?? 'witness');
  const [duration, setDuration] = useState(prev?.durationApprox ?? '');
  const [movements, setMovements] = useState<string[]>(prev?.movements ?? []);
  const [resp, setResp] = useState<Responsiveness>(prev?.responsiveness ?? 'unsure');
  const [recovery, setRecovery] = useState(prev?.recovery ?? '');
  const [notes, setNotes] = useState(prev?.notes ?? '');

  if (!event)
    return (
      <Screen back="close" title="Observation">
        <Txt muted>This event could not be found.</Txt>
      </Screen>
    );

  const toggle = (m: string) => setMovements((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  const save = () => {
    saveObservation(event.id, {
      reporter, durationApprox: duration.trim(), movements, responsiveness: resp,
      recovery: recovery.trim(), notes: notes.trim(), recordedAt: Date.now(),
    });
    router.back();
  };

  return (
    <Screen back="close" title="Observation" keyboard footer={<Button label="Save observations" onPress={save} />}>
      <Stack>
        <Txt v="caption" muted>{formatDateTime(event.timestamp, true)} · {event.id}</Txt>
        <Notice>Reported by you or a witness. Not verified by LYRA.</Notice>

        <Labelled label="Reported by">
          <View accessibilityRole="radiogroup" style={styles.chips}>
            <Chip role="radio" label="Witness" selected={reporter === 'witness'} onPress={() => setReporter('witness')} />
            <Chip role="radio" label="Myself" selected={reporter === 'self'} onPress={() => setReporter('self')} />
          </View>
        </Labelled>

        <Field label="Approximate duration" placeholder="e.g. about 1 minute" value={duration} onChangeText={setDuration} />

        <Labelled label="Visible movements">
          <View style={styles.chips}>
            {MOVEMENT_OPTIONS.map((m) => (
              <Chip key={m} role="checkbox" label={m} selected={movements.includes(m)} onPress={() => toggle(m)} />
            ))}
          </View>
        </Labelled>

        <Labelled label="Responsiveness">
          <View accessibilityRole="radiogroup" style={styles.chips}>
            {RESPONSIVENESS_OPTIONS.map((r) => (
              <Chip key={r.value} role="radio" label={r.label} selected={resp === r.value} onPress={() => setResp(r.value)} />
            ))}
          </View>
        </Labelled>

        <Field label="Recovery" placeholder="e.g. how long it took to feel back to normal" multiline value={recovery} onChangeText={setRecovery} />
        <Field label="Other notes" multiline value={notes} onChangeText={setNotes} />
      </Stack>
    </Screen>
  );
}

const styles = {
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: space.sm, rowGap: GROUP_GAP },
};
