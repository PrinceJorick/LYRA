import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { OriginBadge, PatternTag, ReviewBadge } from '../../components/EventCard';
import { Waveform } from '../../components/graphics';
import { NotificationStatus } from '../../components/NotificationStatus';
import { Button, Card, Divider, KeyValue, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { RESPONSIVENESS_OPTIONS } from '../../data/mockReports';
import { emgSample, ILLUSTRATIVE_LABEL, imuSample } from '../../data/mockSignals';
import { EVENT_LABEL, outcomeLabel } from '../../services/events';
import { reportStatusLabel } from '../../services/reports';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { formatDateTime } from '../../utils/format';

export default function EventDetails() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, setReview } = useApp();
  const event = events.find((e) => e.id === id);
  const seed = event?.signalSeed ?? 1;
  const signals = [
    { name: 'sEMG envelope', values: emgSample(seed), color: c.emg },
    { name: 'Accelerometer', values: imuSample(seed, 0), color: c.motion },
    { name: 'Gyroscope', values: imuSample(seed, 1.4), color: c.motion },
  ];

  if (!event)
    return (
      <Screen back title="Event">
        <Txt muted>This event could not be found.</Txt>
        <Button label="Back to History" onPress={() => router.replace('/history')} />
      </Screen>
    );

  const o = event.observation;
  return (
    <Screen back title="Event">
      <View style={styles.head}>
        <Txt v="h2">{EVENT_LABEL}</Txt>
        <Txt v="small" muted>{formatDateTime(event.timestamp, true)} · {event.id}</Txt>
        <View style={styles.badges}>
          <PatternTag pattern={event.pattern} />
          <ReviewBadge event={event} />
          <OriginBadge event={event} />
        </View>
        <Txt v="caption" muted>{outcomeLabel[event.outcome]}</Txt>
      </View>

      <Section title="Automated sensor data">
        {signals.map((s) => (
          <Card key={s.name}>
            <Txt v="small" style={{ fontWeight: '600' }}>{s.name}</Txt>
            <Waveform values={s.values} color={s.color} />
          </Card>
        ))}
        <Txt v="caption" muted>{ILLUSTRATIVE_LABEL}. No real sensor data is attached.</Txt>
      </Section>

      <Notice>A possible event is not a confirmed seizure or a diagnosis.</Notice>

      {event.notification ? (
        <Section title="Caregiver message">
          <Card>
            <Txt v="caption" muted>Simulated. Not sent.</Txt>
            <NotificationStatus result={event.notification} />
          </Card>
        </Section>
      ) : null}

      <Section title="Review">
        <Segmented
          options={[{ value: 'needs_review' as const, label: 'Needs review' }, { value: 'reviewed' as const, label: 'Reviewed' }]}
          value={event.review}
          onChange={(v) => setReview(event.id, v)}
          accessibilityLabel="Review status"
        />
      </Section>

      <Section title="Witness or patient notes">
        <Card>
          {o ? (
            <>
              <Txt v="caption" muted>{o.reporter === 'witness' ? 'Witness-reported' : 'Self-reported'}</Txt>
              <KeyValue label="Duration" value={o.durationApprox || '—'} />
              <Divider />
              <KeyValue label="Movements" value={o.movements.join(', ') || '—'} />
              <Divider />
              <KeyValue label="Responsiveness" value={RESPONSIVENESS_OPTIONS.find((r) => r.value === o.responsiveness)?.label ?? '—'} />
            </>
          ) : (
            <Txt muted>No observations recorded yet.</Txt>
          )}
          <Txt v="caption" muted>{reportStatusLabel[event.reportStatus]}</Txt>
        </Card>
        <Stack gap={space.sm}>
          <Button kind="secondary" label={o ? 'Edit observations' : 'Add observations'} onPress={() => router.push(`/observation/${event.id}`)} />
          <Button label="Export summary" onPress={() => router.push(`/summary/${event.id}`)} />
        </Stack>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.sm },
});
