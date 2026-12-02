import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

/**
 * Vibration for a possible-event alert, so it is felt even when the phone is in a pocket or on silent.
 *
 * - Start: three strong 500 ms pulses with 250 ms gaps (~2 s). Long enough to notice through clothing, short enough
 *   not to mask the countdown. iOS cannot set durations; it gets its fixed-length buzzes at the same rhythm.
 * - Countdown: one heavy tap per second; the last 3 seconds get a double tap (urgency rises as time runs out).
 * - Countdown ended (alert sent): one 700 ms buzz plus a warning haptic, distinct from the start.
 * - Cancelled: vibration stops, one light success haptic.
 * Turned off in Care → Alert settings → Vibrate during alerts.
 */
export const START_PATTERN = [0, 500, 250, 500, 250, 500];
const SENT_MS = 700;

const ignore = () => undefined;
const heavy = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(ignore);

export const alertHaptics = {
  start() {
    Vibration.vibrate(Platform.OS === 'android' ? START_PATTERN : [0, 250, 250]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(ignore);
  },
  tick(secondsLeft: number) {
    if (secondsLeft <= 0) return;
    void heavy();
    if (secondsLeft <= 3) setTimeout(() => void heavy(), 140);
  },
  sent() {
    Vibration.vibrate(Platform.OS === 'android' ? SENT_MS : 0);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(ignore);
  },
  cancelled() {
    Vibration.cancel();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(ignore);
  },
  stop: () => Vibration.cancel(),
};
