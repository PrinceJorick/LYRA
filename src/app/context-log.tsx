import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, Field, Labelled, Notice, Screen, Section, Stack, Txt } from '../components/ui';
import { TRIGGER_OPTIONS } from '../data/mockReports';
import { useApp } from '../state/AppState';
import { space } from '../theme/colors';
import { GROUP_GAP } from '../theme/metrics';
import { formatDateTime } from '../utils/format';

export default function ContextLogForm() {
  const { contextLogs, addContextLog } = useApp();
  const [triggers, setTriggers] = useState<string[]>([]);
  const [medicationNote, setMedicationNote] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const toggle = (t: string) => setTriggers((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const save = () => {
    if (!triggers.length && !medicationNote.trim() && !notes.trim()) {
      setError('Add at least one item before saving.');
      return;
    }
    addContextLog({ triggers, medicationNote: medicationNote.trim(), notes: notes.trim() });
    router.back();
  };

  return (
    <Screen back="close" title="Today's notes" keyboard footer={<Button label="Save notes" onPress={save} />}>
      <Stack>
        <Notice>Personal record only. LYRA gives no medication advice or dosing guidance.</Notice>

        <Labelled label="Possible triggers you noticed">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, rowGap: GROUP_GAP }}>
            {TRIGGER_OPTIONS.map((t) => (
              <Chip key={t} role="checkbox" label={t} selected={triggers.includes(t)} onPress={() => toggle(t)} />
            ))}
          </View>
        </Labelled>

        <Field
          label="Medication log (your own entry)"
          placeholder="What you took and when, as you recorded it"
          multiline
          value={medicationNote}
          onChangeText={(t) => { setMedicationNote(t); setError(''); }}
        />
        <Field label="Other observations" multiline value={notes} onChangeText={(t) => { setNotes(t); setError(''); }} error={error} />
      </Stack>

      {contextLogs.length ? (
        <Section title="Earlier notes">
          {contextLogs.map((l) => (
            <Card key={l.id} style={{ gap: space.xs }}>
              <Txt v="caption" muted>{formatDateTime(l.at, true)}</Txt>
              {l.triggers.length ? <Txt v="small">Triggers: {l.triggers.join(', ')}</Txt> : null}
              {l.medicationNote ? <Txt v="small">Medication: {l.medicationNote}</Txt> : null}
              {l.notes ? <Txt v="small">{l.notes}</Txt> : null}
            </Card>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
