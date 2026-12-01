import { TriangleAlert, X } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { RollingNumber } from '../common/RollingNumber';
import { CountdownRing } from '../graphics';
import { Button, Txt } from '../ui';

const DIAL = 208;

interface Props {
  secondsLeft: number;
  total: number;
  onCancel: () => void;
  footnote: string;
}

/**
 * Centred warning content for a possible event. The ring drains continuously and is empty at 12 o'clock
 * when the number in the centre reaches 0. Simulated: it never contacts anyone.
 */
export function PossibleEventAlertModal({ secondsLeft, total, onCancel, footnote }: Props) {
  const c = useTheme();
  const unit = secondsLeft === 1 ? 'second' : 'seconds';
  return (
    <View style={styles.col} accessibilityRole="alert">
      <View style={[styles.badge, { backgroundColor: c.warningBg }]}>
        <TriangleAlert size={26} color={c.warningText} />
      </View>
      <View style={styles.text}>
        <Txt v="title" style={styles.center} accessibilityRole="header">Possible event detected</Txt>
        <Txt muted style={styles.center}>Are you okay? Cancel if this was a mistake.</Txt>
      </View>
      <View style={styles.dial}>
        <View style={StyleSheet.absoluteFill}>
          <CountdownRing durationMs={total * 1000} size={DIAL} stroke={12} color={c.warning} />
        </View>
        <View style={styles.centre} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${secondsLeft} ${unit} to cancel`}>
          <RollingNumber value={secondsLeft} size={60} width={120} />
          <Txt v="caption" muted>{unit}</Txt>
        </View>
      </View>
      <Button
        label="Cancel alert"
        icon={<X size={20} color={c.onPrimary} />}
        onPress={onCancel}
        accessibilityHint="Stops the countdown. No caregiver message is sent."
        style={styles.action}
      />
      <Txt v="caption" muted style={styles.center}>{footnote}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  col: { width: '100%', maxWidth: 380, alignItems: 'center', alignSelf: 'center', gap: space.xl },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  text: { alignItems: 'center', gap: space.xs, width: '100%' },
  center: { textAlign: 'center' },
  dial: { width: DIAL, height: DIAL, alignItems: 'center', justifyContent: 'center' },
  centre: { alignItems: 'center', gap: 2 },
  action: { width: '100%' },
});
