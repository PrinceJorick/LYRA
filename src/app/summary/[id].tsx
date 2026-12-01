import { router, useLocalSearchParams } from 'expo-router';
import { Share2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { Button, Card, DemoBadge, Divider, KeyValue, Notice, Screen, Section, Stack, Txt } from '../../components/ui';
import { buildClinicianSummary, reportStatusLabel, summaryToText } from '../../services/reports';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { formatDateTime } from '../../utils/format';

/** Web without a share sheet (most desktop browsers): save the summary as a text file instead. */
function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
    const text = summaryToText(summary);
    if (Platform.OS === 'web' && !navigator.share) {
      downloadText(`${event.id}-summary.txt`, text);
      setReportStatus(event.id, 'exported');
      setMessage('Saved as a text file.');
      return;
    }
    try {
      const r = await Share.share({ title: summary.title, message: text });
      // The browser share sheet resolves with no result; iOS also reports a dismissed sheet.
      if (!r || r.action === Share.sharedAction) {
        setReportStatus(event.id, 'exported');
        setMessage('Summary shared.');
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return; // the person closed the share sheet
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
