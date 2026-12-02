import { uuid } from 'expo';
import { router } from 'expo-router';
import { Bell, Check } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, Platform, StyleSheet, View } from 'react-native';
import { PossibleEventAlertModal } from '../components/alert/PossibleEventAlertModal';
import { NotificationStatus } from '../components/NotificationStatus';
import { Button, Card, Screen, Txt } from '../components/ui';
import { alertHaptics } from '../services/alertHaptics';
import { reviewLabel } from '../services/events';
import { cloud, useCloud } from '../services/cloud';
import { alertText, formatPhone } from '../services/notifications';
import { blePodLink, encodePhoneCommand, simulatedPodLink } from '../services/pod';
import { useApp } from '../state/AppState';
import { useTheme } from '../theme/useTheme';
import { space } from '../theme/colors';
import type { NotificationResult, PossibleEvent } from '../types';
import { formatDateTime } from '../utils/format';

// The count holds on 0 for a moment so it visibly reaches zero before the alert completes.
const ZERO_HOLD_MS = 700;

type Phase =
  | { name: 'countdown' }
  | { name: 'cancelled'; event: PossibleEvent; onPod: boolean }
  | { name: 'notified'; event: PossibleEvent; notification?: NotificationResult };

export default function AlertScreen() {
  const c = useTheme();
  const { prefs, podAlert, recordAlert, completeAlert, caregivers, events } = useApp();
  const cloudSnap = useCloud();
  // Fixed at mount so changing preferences mid-alert can't alter a running countdown.
  const [total] = useState(prefs.countdownSeconds);
  // Fixed at mount too; the start pattern plays once, and any vibration stops when the screen closes.
  const vibrate = useRef(prefs.vibrateOnAlert !== false);
  useEffect(() => {
    if (vibrate.current && podAlert) alertHaptics.start();
    return () => alertHaptics.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [alert] = useState(podAlert); // the pod-reported possible event that opened this screen
  const timestamp = alert?.receivedAt ?? 0;
  const origin = alert?.origin ?? 'simulated';
  const [msLeft, setMsLeft] = useState(total * 1000);
  const [phase, setPhase] = useState<Phase>({ name: 'countdown' });
  const deadline = useRef<number | null>(null); // set when the timer first starts
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settled = useRef(false);
  // Latest callbacks, so the timer effect never needs to restart.
  const api = useRef({ recordAlert, completeAlert });
  useEffect(() => {
    api.current = { recordAlert, completeAlert };
  });

  const finish = useCallback(async () => {
    if (settled.current) return;
    settled.current = true;
    if (vibrate.current) alertHaptics.sent();
    const event = await api.current.completeAlert(timestamp, origin);
    setPhase({ name: 'notified', event, notification: event.notification });
  }, [timestamp, origin]);

  useEffect(() => {
    if (!alert) router.back(); // opened without a pod event (e.g. a stale link): nothing to show
  }, [alert]);

  // The wearer pressed the pod's cancel button during the countdown.
  useEffect(() => {
    if (phase.name !== 'countdown' || settled.current || !podAlert?.cancelledOnPod || podAlert.eventId !== alert?.eventId) return;
    settled.current = true;
    setPhase({ name: 'cancelled', onPod: true, event: api.current.recordAlert('cancelled', timestamp, origin) });
  }, [podAlert, alert, phase.name, timestamp, origin]);

  useEffect(() => {
    if (phase.name !== 'countdown') return;
    deadline.current ??= Date.now() + total * 1000;
    const t = setInterval(() => {
      const left = deadline.current! - Date.now();
      if (left <= 0) {
        clearInterval(t);
        setMsLeft(0);
        holdTimer.current = setTimeout(() => void finish(), ZERO_HOLD_MS);
      } else setMsLeft(left);
    }, 100);
    return () => {
      clearInterval(t);
      if (holdTimer.current) clearTimeout(holdTimer.current);
    };
  }, [phase.name, finish, total]);

  // Android back must not silently dismiss a live alert; use the Cancel Alert button.
  useEffect(() => {
    if (phase.name !== 'countdown') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [phase.name]);

  const cancel = () => {
    if (settled.current) return;
    settled.current = true;
    if (vibrate.current) alertHaptics.cancelled();
    setPhase({ name: 'cancelled', onPod: false, event: api.current.recordAlert('cancelled', timestamp, origin) });
    if (alert && alert.source !== 'phone') // tell the pod, so its confirmation resets too (phone_command)
      (alert.link === 'ble' ? blePodLink : simulatedPodLink)
        .sendCommand(encodePhoneCommand({ origin, command: 'cancel_event', eventId: alert.eventId }))
        .catch((e: unknown) => console.warn('Pod did not accept the cancel command:', e));
  };

  const seconds = Math.ceil(msLeft / 1000);
  // Heavy tick each second (double in the last 3); silent once the countdown has ended (services/alertHaptics).
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (phase.name !== 'countdown' || seconds === lastTick.current) return;
    const first = lastTick.current === null;
    lastTick.current = seconds;
    if (!vibrate.current || first) return; // the start pattern covers the first second
    alertHaptics.tick(seconds);
  }, [seconds, phase.name]);
  if (!alert) return null;

  if (phase.name === 'countdown') {
    return (
      <Screen
        scroll={false}
        contentStyle={styles.fill}
      >
        <PossibleEventAlertModal
          secondsLeft={seconds}
          total={total}
          onCancel={cancel}
          footnote={origin === 'simulated'
            ? `Simulated pod event. ${prefs.notifyOnTimeout ? 'Caregiver message is simulated if not cancelled.' : 'Caregiver messages are off.'}`
            : cloudSnap.patientId ? 'Live pod event. If not cancelled, it goes to your care team on LYRA Cloud.'
              : prefs.simSmsEnabled ? 'Live pod event. Not signed in to LYRA Cloud: your contacts get an SMS from this phone.'
                : 'Live pod event. Not signed in to LYRA Cloud and offline SMS is off: nobody is notified automatically.'}
        />
      </Screen>
    );
  }

  if (phase.name === 'cancelled') {
    return (
      <Screen
        scroll={false}
        contentStyle={styles.fill}
        footer={
          <>
            <Button label="Back to Home" onPress={() => router.dismissAll()} />
            <Button kind="secondary" label="View event" onPress={() => router.replace(`/event/${phase.event.id}`)} />
          </>
        }
      >
        <View style={styles.col}>
          <View style={[styles.badge, { backgroundColor: c.tint }]}>
            <Check size={30} color={c.primary} />
          </View>
          <View style={styles.text}>
            <Txt v="title" style={styles.center} accessibilityRole="header">
              {phase.onPod ? 'Cancelled on the pod' : 'Alert cancelled'}
            </Txt>
            <Txt muted style={styles.center}>No caregiver message was sent. Saved to History.</Txt>
          </View>
          <Txt v="caption" muted>{phase.event.id}</Txt>
        </View>
      </Screen>
    );
  }

  // The event record updates while LYRA Cloud and the SIM report back.
  const event = events.find((e) => e.id === phase.event.id) ?? phase.event;
  const n = event.notification;
  const demo = n?.mode === 'demo';
  const live = n?.mode === 'live';
  const ack = event.uuid ? cloudSnap.events[event.uuid] : undefined;
  const smsTime = formatDateTime(event.timestamp, true);
  const primary = caregivers.find((cg) => cg.primary && !cg.sample);
  const title = !n ? 'Countdown finished'
    : demo ? 'Caregiver notified (simulated)'
      : n.route === 'waiting' ? 'Sending to your care team…'
        : n.route === 'cloud' ? (ack?.status === 'acknowledged' || ack?.status === 'resolved' ? 'Seen by your care team' : 'Sent to your care team')
          : n.route === 'sim_sms' ? 'Caregiver SMS from this phone'
            : 'Caregivers not notified';
  const subtitle = !n ? 'Caregiver messages are off in Care.'
    : demo ? 'Nothing was sent. This is a preview.'
      : ack?.acknowledgedBy ? `${ack.acknowledgedBy} acknowledged it${ack.acknowledgedAt ? ` at ${formatDateTime(ack.acknowledgedAt)}` : ''}.`
        : n.route === 'manual' ? 'Call or text your contact yourself.' : 'The event is saved on this phone.';
  // Manual fallback: opens the messaging app with the text filled in. The person still has to press send.
  const offline = live && (n.route === 'manual' || n.route === 'sim_sms');
  const compose = () => {
    if (!primary) return;
    const sep = Platform.OS === 'ios' ? '&' : '?';
    Linking.openURL(`sms:${primary.phone}${sep}body=${encodeURIComponent(alertText(smsTime))}`)
      .then(() => cloud.logActivity(event.uuid, uuid.v4(), 'sms_composer_opened'))
      .catch(() => undefined);
  };
  return (
    <Screen
      scroll={live}
      contentStyle={live ? undefined : styles.fill}
      footer={
        <>
          <Button label="View event" onPress={() => router.replace(`/event/${event.id}`)} />
          {offline && primary ? <Button kind="secondary" label={`Text ${primary.name} yourself`} onPress={compose} /> : null}
          <Button kind="secondary" label="Back to Home" onPress={() => router.dismissAll()} />
        </>
      }
    >
      <View style={styles.col}>
        <View style={[styles.badge, { backgroundColor: c.warningBg }]}>
          <Bell size={26} color={c.warningText} />
        </View>
        <View style={styles.text}>
          <Txt v="title" style={styles.center} accessibilityRole="header">{title}</Txt>
          <Txt muted style={styles.center} accessibilityLiveRegion="polite">{subtitle}</Txt>
        </View>
        {demo && n.recipients[0] ? (
          <Card style={styles.sms}>
            <Txt v="caption" muted style={{ fontWeight: '600' }}>Simulated SMS preview. Not sent.</Txt>
            <Txt v="caption" muted>To {n.recipients[0].caregiverName} {formatPhone(n.recipients[0].phone)}</Txt>
            <View style={[styles.bubble, { backgroundColor: c.inset }]}>
              <Txt v="small">
                LYRA (demo): possible event detected at {smsTime}. Please check on the wearer. Not a diagnosis.
              </Txt>
            </View>
            <Txt v="caption" muted>Delivery and reply: not simulated.</Txt>
          </Card>
        ) : null}
        {live ? (
          <Card style={styles.sms}>
            <NotificationStatus result={n} />
          </Card>
        ) : null}
        {offline && primary ? (
          <Txt v="caption" muted style={styles.center}>Text yourself opens your messaging app with the alert filled in; you still press send.</Txt>
        ) : null}
        <Txt v="caption" muted>{event.id} · {reviewLabel.needs_review}</Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  col: { width: '100%', maxWidth: 380, alignItems: 'center', alignSelf: 'center', gap: space.lg },
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  text: { alignItems: 'center', gap: space.xs, width: '100%' },
  center: { textAlign: 'center' },
  sms: { width: '100%', gap: space.sm },
  bubble: { borderRadius: 16, padding: space.md },
});
