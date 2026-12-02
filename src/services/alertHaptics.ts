import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';
import { LyraNative } from '../../modules/lyra-native';

/**
 * Vibration for a possible-event alert, so it is felt even when the phone is in a pocket, on silent or in Do Not
 * Disturb.
 *
 * - Start: three strong 500 ms pulses with 250 ms gaps (~2 s).
 * - Countdown: one 80 ms pulse per second; the last 3 seconds get a double pulse (urgency rises as time runs out).
 * - Countdown ended (alert sent): one 700 ms buzz.
 * - Cancelled: vibration stops; one short confirmation pulse.
 *
 * Android: vibrated by LyraNative as an *alarm* vibration (full strength). App vibrations without that flag are
 * dropped on Android 13+ / HyperOS when the phone is silent, in Do Not Disturb or has touch haptics off, which is why
 * plain Vibration/expo-haptics did nothing on the test phone. iOS: the system sets vibration length; same rhythm.
 * Turned off in Care → Alert settings → Vibrate during alerts.
 */
export const START_PATTERN = [0, 500, 250, 500, 250, 500];
const TICK = [0, 80];
const DOUBLE = [0, 80, 120, 80];
const SENT = [0, 700];
const CONFIRM = [0, 40];

const ignore = () => undefined;

function buzz(pattern: number[]) {
  if (Platform.OS === 'android') {
    if (LyraNative?.vibrateAlarm(pattern)) return;
    Vibration.vibrate(pattern); // fallback: a build without the native module
    return;
  }
  Vibration.vibrate(pattern.length > 2 ? [0, 250, 250] : 0);
}

export const alertHaptics = {
  start() {
    buzz(START_PATTERN);
    if (Platform.OS === 'ios') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(ignore);
  },
  tick(secondsLeft: number) {
    if (secondsLeft <= 0) return;
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(ignore);
      if (secondsLeft <= 3) setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(ignore), 140);
      return;
    }
    buzz(secondsLeft <= 3 ? DOUBLE : TICK);
  },
  sent() {
    buzz(SENT);
    if (Platform.OS === 'ios') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(ignore);
  },
  cancelled() {
    alertHaptics.stop();
    if (Platform.OS === 'ios') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(ignore);
    else buzz(CONFIRM);
  },
  stop() {
    LyraNative?.cancelVibration();
    Vibration.cancel();
  },
};
