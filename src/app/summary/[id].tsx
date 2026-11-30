import { router, useLocalSearchParams } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { Button, Card, DemoBadge, Divider, KeyValue, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { buildClinicianSummary, reportStatusLabel, summaryToText } from '../../services/reports';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { formatDateTime } from '../../utils/format';

export default function SummaryPreview() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, device, setReportStatus } = useApp();
  const event = events.find((e) => e.id === id);
  const [message, setMessage] = useState('');
  const summary = useMemo(() => (event ? buildClinicianSummary(event, device) : null), [event, device]);

  if (!event || !summary)
    return <Screen back title="Summary"><Txt muted>This event could not be found.</Txt></Screen>;

  const share = async () => {
    try {
      const r = await Share.share({ title: summary.title, message: summaryToText(summary) });
      if (r.action === Share.sharedAction) {
        setReportStatus(event.id, 'exported');
        setMessage('Summary shared.');
      }
    } catch {
      // e.g. web browsers without the Web Share API
      setMessage('Sharing is not available on this device. You can still review the summary below.');
    }
  };

  return (
    <Screen
      back
      title="Clinician summary"
      footer={
        <>
          <Button label="Share summary" icon={<Share2 size={18} color={c.onPrimary} />} onPress={share} />
          {message ? <Txt v="small" muted style={styles.center} accessibilityLiveRegion="polite">{message}</Txt> : null}
        </>
      }
    >
      <View style={styles.meta}>
        {event.origin === 'demo_sample' ? <DemoBadge label="Demo data" /> : null}
        <Txt v="caption" muted>{reportStatusLabel[event.reportStatus]} · generated {formatDateTime(summary.generatedAt, true)}</Txt>
      </View>

      {summary.sections.map((s) => (
        <Section key={s.title} title={s.title}>
          <Card>
            {s.note ? <Txt v="caption" muted>{s.note}</Txt> : null}
            {s.rows.map((r, i) => (
              <View key={r.label}>
                {i > 0 ? <Divider /> : null}
                <KeyValue label={r.label} value={r.value} />
              </View>
            ))}
          </Card>
        </Section>
      ))}

      <Notice tone="warning">{summary.disclaimer}</Notice>

      {!event.observation ? (
        <Stack gap={space.sm}>
          <Button kind="secondary" label="Add observations" onPress={() => router.push(`/observation/${event.id}`)} />
        </Stack>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { gap: space.sm, alignItems: 'flex-start' },
  center: { textAlign: 'center' },
});
