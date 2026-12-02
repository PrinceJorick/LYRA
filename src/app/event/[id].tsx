import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Segmented } from '../../components/common/Segmented';
import { OriginBadge, PatternTag, ReviewBadge } from '../../components/EventCard';
import { Waveform } from '../../components/graphics';
import { NotificationStatus } from '../../components/NotificationStatus';
import { Button, Card, Divider, KeyValue, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { emgSample, ILLUSTRATIVE_LABEL, imuSample } from '../../data/mockSignals';
import { EVENT_LABEL, outcomeLabel } from '../../services/events';
import { formatDuration, observationRows, observationState, observationStateLabel, reporterLabel } from '../../services/observation';
import { reportStatusLabel } from '../../services/reports';
import { useCloud } from '../../services/cloud';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { formatDateTime } from '../../utils/format';

export default function EventDetails() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, setReview } = useApp();
  const cloudEvents = useCloud().events;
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
        <Card>
          <KeyValue label="Duration" value={formatDuration(event.durationSec)} />
          {event.sensorNote ? (
            <>
              <Divider />
              <Txt v="small">{event.sensorNote}</Txt>
            </>
          ) : null}
        </Card>
        {signals.map((s) => (
          <Card key={s.name}>
            <Txt v="small" style={{ fontWeight: '600' }}>{s.name}</Txt>
            <Waveform values={s.values} color={s.color} />
          </Card>
        ))}
        <Txt v="caption" muted>{ILLUSTRATIVE_LABEL}. No real sensor data is attached.</Txt>
      </Section>

      <Notice>A possible event is not a confirmed seizure or a diagnosis.</Notice>

      {event.uuid && cloudEvents[event.uuid] ? (
        <Section title="LYRA Cloud">
          <Card>
            <KeyValue label="Upload" value={{ pending: 'Waiting to upload (saved on this phone)', synced: 'Uploaded', failed: 'Refused (kept on this phone)' }[cloudEvents[event.uuid].sync]} />
            <Divider />
            <KeyValue label="Care team" value={
              cloudEvents[event.uuid].status === 'resolved' ? 'Resolved'
                : cloudEvents[event.uuid].status === 'acknowledged' ? `Acknowledged${cloudEvents[event.uuid].acknowledgedBy ? ` by ${cloudEvents[event.uuid].acknowledgedBy}` : ''}`
                  : 'Not acknowledged yet'} />
            {cloudEvents[event.uuid].acknowledgedAt ? (
              <>
                <Divider />
                <KeyValue label="Acknowledged" value={formatDateTime(cloudEvents[event.uuid].acknowledgedAt!)} />
              </>
            ) : null}
          </Card>
        </Section>
      ) : null}

      {event.notification ? (
        <Section title="Caregiver message">
          <Card>
            {event.notification.mode === 'demo' ? <Txt v="caption" muted>Simulated. Not sent.</Txt> : null}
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

      <Section title="Clinician-reviewed classification">
        <Card>
          {event.classification ? (
            <>
              <Txt v="small" style={{ fontWeight: '600' }}>{event.classification.label}</Txt>
              <Txt v="caption" muted>Entered {formatDateTime(event.classification.at, true)}</Txt>
            </>
          ) : (
            <Txt muted>Not established. LYRA does not classify events.</Txt>
          )}
        </Card>
      </Section>

      <Section title="Witness or patient notes">
        <Card>
          {o ? (
            <>
              <Txt v="caption" muted>{reporterLabel[o.reporter]} · {observationStateLabel[observationState(o)]}</Txt>
              <ObservationGroups rows={observationRows(o)} />
            </>
          ) : (
            <Txt muted>No observations recorded yet.</Txt>
          )}
          <Txt v="caption" muted>{reportStatusLabel[event.reportStatus]}</Txt>
        </Card>
        <Stack gap={space.sm}>
          <Button kind="secondary" label={!o ? 'Add observations' : o.complete ? 'Edit observations' : 'Continue observations'} onPress={() => router.push(`/observation/${event.id}`)} />
          <Button label="Export summary" onPress={() => router.push(`/summary/${event.id}`)} />
        </Stack>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.xs },
  group: { marginTop: space.sm },
  groupTitle: { fontWeight: '700', letterSpacing: 0.6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.sm },
});

/** Answered questions under their questionnaire section; unanswered ones are counted, not listed. */
function ObservationGroups({ rows }: { rows: ReturnType<typeof observationRows> }) {
  const answered = rows.filter((r) => r.answered);
  const sections = [...new Set(answered.map((r) => r.section))];
  const skipped = rows.length - answered.length;
  return (
    <>
      {sections.map((sec) => (
        <View key={sec} style={styles.group}>
          <Txt v="caption" muted style={styles.groupTitle}>{sec.toUpperCase()}</Txt>
          {answered.filter((r) => r.section === sec).map((r, i) => (
            <React.Fragment key={r.label}>
              {i ? <Divider /> : null}
              <KeyValue label={r.label} value={r.value} />
            </React.Fragment>
          ))}
        </View>
      ))}
      {skipped ? <Txt v="caption" muted>{skipped} {skipped === 1 ? 'question' : 'questions'} not answered.</Txt> : null}
    </>
  );
}
