import { router } from 'expo-router';
import { Check, ChevronRight, CircleAlert, X } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { EVENT_LABEL, patternLabel, reviewLabel, tableStatus, tableStatusLabel } from '../services/events';
import { space, type Palette } from '../theme/colors';
import { GROUP_GAP } from '../theme/metrics';
import { useTheme } from '../theme/useTheme';
import type { EventPattern, PossibleEvent } from '../types';
import { formatDateTime } from '../utils/format';
import { PressScale } from './motion/PressScale';
import { Badge, Card, Txt } from './ui';

export function ReviewBadge({ event }: { event: PossibleEvent }) {
  const c = useTheme();
  return event.review === 'reviewed' ? (
    <Badge label={reviewLabel.reviewed} tone="success" icon={<Check size={13} color={c.successText} />} />
  ) : (
    <Badge label={reviewLabel.needs_review} tone="warning" icon={<CircleAlert size={13} color={c.warningText} />} />
  );
}

/** Record status as one badge: needs review, reviewed or cancelled. Shared by History and Reports. */
export function StatusBadge({ event }: { event: PossibleEvent }) {
  const c = useTheme();
  if (tableStatus(event) === 'canceled')
    return <Badge label={tableStatusLabel.canceled} tone="neutral" icon={<X size={13} color={c.textMuted} />} />;
  return <ReviewBadge event={event} />;
}

/** Colour for each seizure pattern. The label text always shows too, so colour is never the only cue. */
function patternColor(c: Palette, pattern?: EventPattern) {
  const tone: Record<EventPattern | 'none', string> = {
    tonic_clonic: c.patternTonicClonic,
    tonic: c.patternTonic,
    clonic: c.patternClonic,
    adl: c.patternAdl,
    none: c.textMuted,
  };
  return tone[pattern ?? 'none'];
}

/** Coloured dot and name for the seizure pattern. */
export function PatternTag({ pattern }: { pattern?: EventPattern }) {
  const c = useTheme();
  const tone = patternColor(c, pattern);
  return (
    <View style={styles.pattern}>
      <View style={[styles.dot, { backgroundColor: tone }]} />
      <Text style={[styles.patternText, { color: tone }]}>{patternLabel[pattern ?? 'none']}</Text>
    </View>
  );
}

const ORIGIN_LABEL: Record<PossibleEvent['origin'], string> = { demo_sample: 'Demo data', simulated_alert: 'Simulated', pod_hardware: 'LYRA Pod' };

/**
 * Small tag that makes demo/simulated provenance explicit. On its own (event details) a cancelled alert
 * says so instead; next to a StatusBadge, `provenanceOnly` avoids saying "cancelled" twice.
 */
export function OriginBadge({ event, provenanceOnly }: { event: PossibleEvent; provenanceOnly?: boolean }) {
  const c = useTheme();
  if (event.outcome === 'cancelled' && !provenanceOnly)
    return <Badge label="Cancelled by user" tone="neutral" icon={<X size={13} color={c.textMuted} />} />;
  return <Badge label={ORIGIN_LABEL[event.origin]} tone="neutral" />;
}

/** One record: icon, title, date and provenance. Tapping opens the event details. */
export function EventCard({ event, flat }: { event: PossibleEvent; flat?: boolean }) {
  const c = useTheme();
  const body = (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${EVENT_LABEL}, ${formatDateTime(event.timestamp, true)}, ${tableStatusLabel[tableStatus(event)]}`}
      onPress={() => router.push(`/event/${event.id}`)}
      style={styles.row}
    >
      <View style={[styles.icon, { backgroundColor: c.inset }]}>
        <CircleAlert size={20} color={c.primary} />
      </View>
      <View style={styles.text}>
        <Txt v="h3">{EVENT_LABEL}</Txt>
        <Txt v="caption" muted>{formatDateTime(event.timestamp)}</Txt>
        <View style={styles.badges}>
          <PatternTag pattern={event.pattern} />
          <StatusBadge event={event} />
          <OriginBadge event={event} provenanceOnly />
        </View>
      </View>
      <ChevronRight size={18} color={c.textMuted} />
    </PressScale>
  );
  return flat ? body : <Card>{body}</Card>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP, minHeight: 56 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4, minWidth: 0 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: 2 },
  pattern: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  patternText: { fontSize: 13, fontWeight: '600' },
});
