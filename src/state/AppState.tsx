import { uuid } from 'expo';
import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { defaultPrefs, mockCaregivers, mockContextLogs } from '../data/mockCaregivers';
import { KEYS, loadJson, saveJson } from '../services/storage';
import { initialDevice } from '../data/mockDevice';
import { DEFAULT_ACTION_PLAN, sampleCheckIns, sampleEvents } from '../data/sampleData';
import { nextEventId } from '../services/events';
import { cloud } from '../services/cloud';
import { isFinal, notificationService } from '../services/notifications';
import { phoneDetector } from '../services/detector';
import { startBackgroundLink } from '../services/pod/background';
import { blePodLink, decodeDeviceStatus, decodeEventStatus, PayloadError, simulatedPodLink, type PayloadOrigin } from '../services/pod';
import type {
  Caregiver, ContextLog, DeviceStatus, EventOutcome, NotificationPrefs, NotificationResult,
  DailyCheckIn, Observation, PossibleEvent, ReportStatus, ReviewStatus, ThemeMode,
} from '../types';
import { formatDateTime, newId } from '../utils/format';

/** The possible event the pod last reported (POSSIBLE_EVENT entry), shown by the alert screen. */
export interface PodAlert {
  eventId: number;
  origin: PayloadOrigin;
  /** Which link raised it; the phone's cancel goes back over the same link (a BLE pod can send simulated events). */
  link: 'ble' | 'demo';
  receivedAt: number; // phone time; the pod's own clock is uptime, not wall time
  cancelledOnPod: boolean;
  /** pod: the pod's event status; phone: the detector running on this phone (services/detector). */
  source?: 'pod' | 'phone';
}

// Caregivers, preferences, alert-flow events, SMS test results, theme, check-ins and the action plan are stored on the
// phone; everything else resets to the demo data on restart. Alert-flow events, observations and check-ins are also
// queued for LYRA Cloud (services/cloud) when the person signed in; the phone copy is always kept.
interface State {
  podAlert: PodAlert | null;
  device: DeviceStatus;
  events: PossibleEvent[];
  caregivers: Caregiver[];
  prefs: NotificationPrefs;
  contextLogs: ContextLog[];
  themeMode: ThemeMode;
  checkIns: DailyCheckIn[];
  actionPlan: string;
  smsTests: NotificationResult[]; // newest first, last 10
}

type Action =
  | { type: 'device'; device: DeviceStatus }
  | { type: 'podStatus'; batteryPercent: number; at: number }
  | { type: 'podAlert'; alert: PodAlert }
  | { type: 'podCancel'; eventId: number }
  | { type: 'addEvent'; event: PossibleEvent }
  | { type: 'restore'; patch: Partial<State> }
  | { type: 'notification'; eventId: string; notification: NotificationResult }
  | { type: 'smsTest'; result: NotificationResult }
  | { type: 'patchEvent'; id: string; patch: Partial<PossibleEvent> }
  | { type: 'upsertCaregiver'; caregiver: Caregiver }
  | { type: 'removeCaregiver'; id: string }
  | { type: 'prefs'; patch: Partial<NotificationPrefs> }
  | { type: 'addContext'; log: ContextLog }
  | { type: 'theme'; mode: ThemeMode }
  | { type: 'checkIns'; checkIns: DailyCheckIn[] }
  | { type: 'actionPlan'; text: string };

const init = (): State => ({
  podAlert: null,
  device: initialDevice(),
  events: sampleEvents(),
  caregivers: mockCaregivers(),
  prefs: defaultPrefs(),
  contextLogs: mockContextLogs(),
  themeMode: 'system',
  checkIns: sampleCheckIns(),
  actionPlan: DEFAULT_ACTION_PLAN,
  smsTests: [],
});

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'device':
      return { ...s, device: a.device };
    case 'podStatus': // only a paired pod updates the device card
      return s.device.connection === 'connected'
        ? { ...s, device: { ...s.device, batteryPercent: a.batteryPercent, lastSyncAt: a.at } }
        : s;
    case 'podAlert':
      return { ...s, podAlert: a.alert };
    case 'podCancel':
      return s.podAlert?.eventId === a.eventId ? { ...s, podAlert: { ...s.podAlert, cancelledOnPod: true } } : s;
    case 'addEvent':
      return { ...s, events: [a.event, ...s.events] };
    case 'restore':
      return { ...s, ...a.patch };
    case 'notification':
      return { ...s, events: s.events.map((e) => (e.id === a.eventId ? { ...e, notification: a.notification } : e)) };
    case 'smsTest': {
      const rest = s.smsTests.filter((t) => t.recipients[0]?.idempotencyKey !== a.result.recipients[0]?.idempotencyKey);
      return { ...s, smsTests: [a.result, ...rest].slice(0, 10) };
    }
    case 'patchEvent':
      return { ...s, events: s.events.map((e) => (e.id === a.id ? { ...e, ...a.patch } : e)) };
    case 'upsertCaregiver': {
      const exists = s.caregivers.some((c) => c.id === a.caregiver.id);
      const list = exists
        ? s.caregivers.map((c) => (c.id === a.caregiver.id ? a.caregiver : c))
        : [...s.caregivers, a.caregiver];
      return { ...s, caregivers: withOnePrimary(list, a.caregiver.primary ? a.caregiver.id : undefined) };
    }
    case 'removeCaregiver':
      return { ...s, caregivers: withOnePrimary(s.caregivers.filter((c) => c.id !== a.id)) };
    case 'prefs': {
      const next = { ...s.prefs, ...a.patch };
      next.countdownSeconds = Math.min(10, Math.max(7, next.countdownSeconds));
      return { ...s, prefs: next };
    }
    case 'addContext':
      return { ...s, contextLogs: [a.log, ...s.contextLogs] };
    case 'theme':
      return { ...s, themeMode: a.mode };
    case 'checkIns':
      return { ...s, checkIns: a.checkIns };
    case 'actionPlan':
      return { ...s, actionPlan: a.text };
  }
}

/** Exactly one primary contact while any exist: the chosen one, else the current one, else the first. */
function withOnePrimary(list: Caregiver[], chosen?: string): Caregiver[] {
  const id = chosen ?? list.find((c) => c.primary)?.id ?? list[0]?.id;
  return list.map((c) => (c.primary === (c.id === id) ? c : { ...c, primary: c.id === id }));
}

/** A message the app was still working on when it closed: its outcome is unknown, never assumed sent. */
const settleInterrupted = (n: NotificationResult): NotificationResult => ({
  ...n,
  ...(n.route === 'waiting' ? { route: 'manual' as const, skipped: 'The app closed before LYRA Cloud confirmed the alert.' } : {}),
  recipients: n.recipients.map((r) => (isFinal(r.status) ? r : {
    ...r, status: 'unknown', error: 'The app closed before the phone reported whether the SMS left.',
  })),
});

/** Stable id for one delivery record, so a retried upload of the same fact is stored once. */
const uuidFor = (name: string) => uuid.v5(name, uuid.namespace.url);

/** How long a live alert waits for LYRA Cloud before the offline fallback (SIM SMS / manual) starts. */
const CLOUD_WAIT_MS = 20_000;

/** Later entries replace earlier ones for the same day; sorted oldest first. */
const mergeCheckIns = (base: DailyCheckIn[], over: DailyCheckIn[]) => {
  const byDay = new Map(base.map((c) => [c.date, c]));
  for (const c of over) if (c && typeof c.date === 'string') byDay.set(c.date, c);
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
};

const Ctx = createContext<ReturnType<typeof useValue> | null>(null);

function useValue() {
  const [state, dispatch] = useReducer(reducer, undefined, init);
  // Latest state for callbacks that must not change identity (saveCheckIn reads the current list).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  // Restore saved preferences once at launch. Missing or unreadable values keep the defaults.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [theme, checkIns, plan, caregivers, prefs, events, smsTests] = await Promise.all([
        loadJson<ThemeMode>(KEYS.theme),
        loadJson<DailyCheckIn[]>(KEYS.checkIns),
        loadJson<string>(KEYS.actionPlan),
        loadJson<Caregiver[]>(KEYS.caregivers),
        loadJson<Partial<NotificationPrefs>>(KEYS.prefs),
        loadJson<PossibleEvent[]>(KEYS.events),
        loadJson<NotificationResult[]>(KEYS.smsTests),
      ]);
      if (!alive) return;
      const patch: Partial<State> = {};
      // Stored contacts are never replaced by the sample contact; an empty stored list stays empty.
      // The bundled sample contact always shows the current placeholder number.
      if (Array.isArray(caregivers)) patch.caregivers = caregivers.filter((c) => c && typeof c.phone === 'string')
        .map((c) => (c.sample ? { ...c, phone: mockCaregivers()[0].phone } : c));
      if (prefs && typeof prefs === 'object') patch.prefs = { ...stateRef.current.prefs, ...prefs };
      if (Array.isArray(events)) {
        const own = events.filter((e) => e && e.origin !== 'demo_sample')
          .map((e) => (e.notification ? { ...e, notification: settleInterrupted(e.notification) } : e));
        patch.events = [...own, ...stateRef.current.events.filter((e) => !own.some((o) => o.id === e.id))];
      }
      if (Array.isArray(smsTests)) patch.smsTests = smsTests.map(settleInterrupted);
      dispatch({ type: 'restore', patch });
      restored.current = true;
      void cloud.load();
      if (theme === 'light' || theme === 'dark' || theme === 'system') dispatch({ type: 'theme', mode: theme });
      // Only the person's own check-ins are stored; they sit over the bundled samples for the same day.
      if (Array.isArray(checkIns)) dispatch({ type: 'checkIns', checkIns: mergeCheckIns(sampleCheckIns(), checkIns) });
      if (typeof plan === 'string') dispatch({ type: 'actionPlan', text: plan });
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Persist what the person entered and what really happened (alert-flow events, SMS statuses).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) void saveJson(KEYS.caregivers, state.caregivers);
  }, [state.caregivers]);
  useEffect(() => {
    if (restored.current) void saveJson(KEYS.prefs, state.prefs);
  }, [state.prefs]);
  useEffect(() => {
    if (restored.current) void saveJson(KEYS.events, state.events.filter((e) => e.origin !== 'demo_sample'));
  }, [state.events]);
  useEffect(() => {
    if (restored.current) void saveJson(KEYS.smsTests, state.smsTests);
  }, [state.smsTests]);

  // Pod notifications: decoded and validated here; malformed payloads are dropped, never guessed.
  // The demo pod (simulated) and the real pod (BLE) both raise alerts; the payload origin keeps them apart.
  useEffect(() => {
    const onEvent = (link: PodAlert['link']) => (bytes: Uint8Array) => {
      try {
        const ev = decodeEventStatus(bytes);
        if (ev.state === 'possible_event' && ev.cancellation === 'none') {
          dispatch({ type: 'podAlert', alert: { eventId: ev.eventId, origin: ev.origin, link, receivedAt: Date.now(), cancelledOnPod: false } });
          router.push('/alert');
          // App in the background (pod link kept by the foreground service): tell the wearer they can still cancel.
          if (AppState.currentState !== 'active')
            notificationService.local(ev.eventId, 'Possible event', 'Open LYRA now to cancel the alert before the countdown ends.');
        } else if (ev.cancellation === 'cancelled_on_pod') {
          dispatch({ type: 'podCancel', eventId: ev.eventId });
        }
      } catch (e) {
        if (!(e instanceof PayloadError)) throw e;
        console.warn('Dropped pod event payload:', e.message);
      }
    };
    const offDemo = simulatedPodLink.subscribe((bytes) => {
      try {
        dispatch({ type: 'podStatus', batteryPercent: decodeDeviceStatus(bytes).batteryPercent, at: Date.now() });
      } catch (e) {
        if (!(e instanceof PayloadError)) throw e;
        console.warn('Dropped pod status payload:', e.message);
      }
    }, onEvent('demo'));
    const offLive = blePodLink.subscribe(() => undefined, onEvent('ble')); // live status lives in the BLE link snapshot
    const offBackground = startBackgroundLink();
    // The detector runs on the phone (the ML model does not run on the pod): its alerts start the same countdown.
    phoneDetector.start();
    let phoneEventId = 0x8000;
    const offDetector = phoneDetector.onAlert((at) => {
      const eventId = phoneEventId++;
      // link: the live pod link feeds the detector; a phone-raised alert is never cancelled on the pod (alert.tsx)
      dispatch({ type: 'podAlert', alert: { eventId, origin: 'hardware', link: 'ble', receivedAt: at, cancelledOnPod: false, source: 'phone' } });
      router.push('/alert');
      if (AppState.currentState !== 'active')
        notificationService.local(eventId, 'Possible event', 'Open LYRA now to cancel the alert before the countdown ends.');
    });
    return () => {
      offDetector();
      offDemo();
      offLive();
      offBackground();
    };
  }, []);

  const actions = useMemo(
    () => ({
      setDevice: (device: DeviceStatus) => dispatch({ type: 'device', device }),
      setReview: (id: string, review: ReviewStatus) => {
        dispatch({ type: 'patchEvent', id, patch: { review } });
        const e = stateRef.current.events.find((x) => x.id === id);
        if (e) cloud.queueEvent({ ...e, review });
      },
      setReportStatus: (id: string, reportStatus: ReportStatus) =>
        dispatch({ type: 'patchEvent', id, patch: { reportStatus } }),
      /** A draft is kept on the event but does not make the summary ready. */
      saveObservation: (id: string, observation: Observation) => {
        dispatch({ type: 'patchEvent', id, patch: observation.complete ? { observation, reportStatus: 'ready' } : { observation } });
        const e = stateRef.current.events.find((x) => x.id === id);
        if (e) cloud.queueObservation(e, observation);
      },
      upsertCaregiver: (caregiver: Caregiver) => dispatch({ type: 'upsertCaregiver', caregiver }),
      removeCaregiver: (id: string) => dispatch({ type: 'removeCaregiver', id }),
      setPrefs: (patch: Partial<NotificationPrefs>) => dispatch({ type: 'prefs', patch }),
      /** Sends a labelled test SMS from this phone's SIM to one contact (only on the person's request). */
      sendTestSms: (c: Caregiver) => {
        const first = notificationService.test(c, stateRef.current.prefs, (result) => dispatch({ type: 'smsTest', result }));
        dispatch({ type: 'smsTest', result: first });
      },
      addContextLog: (log: Omit<ContextLog, 'id' | 'at'>) =>
        dispatch({ type: 'addContext', log: { ...log, id: newId('ctx'), at: Date.now() } }),
      setThemeMode: (mode: ThemeMode) => {
        dispatch({ type: 'theme', mode });
        void saveJson(KEYS.theme, mode);
      },
      /** Adds or replaces the check-in for the same day. */
      saveCheckIn: (entry: DailyCheckIn) => {
        const next = mergeCheckIns(stateRef.current.checkIns, [entry]);
        dispatch({ type: 'checkIns', checkIns: next });
        void saveJson(KEYS.checkIns, next.filter((x) => !x.sample));
        cloud.queueCheckIn(entry);
      },
      /** Demo only: back to the fixed sample history (Nov 26 – Dec 3, 2026). Contacts and settings are kept. */
      resetDemo: () => {
        dispatch({ type: 'restore', patch: { events: sampleEvents(), checkIns: sampleCheckIns(), contextLogs: mockContextLogs(), actionPlan: DEFAULT_ACTION_PLAN, podAlert: null } });
        void saveJson(KEYS.events, []);
        void saveJson(KEYS.checkIns, []);
        void saveJson(KEYS.actionPlan, DEFAULT_ACTION_PLAN);
      },
      setActionPlan: (text: string) => {
        dispatch({ type: 'actionPlan', text });
        void saveJson(KEYS.actionPlan, text);
      },
    }),
    [],
  );

  /** Records an alert outcome (cancel / timeout) in History and returns the new event. */
  const recordAlert = useCallback(
    (outcome: Exclude<EventOutcome, 'sample_record'>, timestamp: number, origin: PayloadOrigin,
      notification?: NotificationResult) => {
      const event: PossibleEvent = {
        id: nextEventId(state.events, timestamp),
        uuid: uuid.v4(),
        timestamp,
        origin: origin === 'hardware' ? 'pod_hardware' : 'simulated_alert',
        outcome,
        review: 'needs_review',
        reportStatus: 'not_started',
        detectionSource: origin === 'hardware' ? 'ml_model' : 'mock',
        notification,
        signalSeed: timestamp % 97,
      };
      dispatch({ type: 'addEvent', event });
      cloud.queueEvent(event);
      return event;
    },
    [state.events],
  );

  /**
   * The countdown ended. Demo pod: a simulated message at most. Real pod: the event is recorded here first, then
   * uploaded to LYRA Cloud, where caregivers' dashboards show it (no SMS). If it has not reached LYRA Cloud within
   * CLOUD_WAIT_MS, the offline fallback runs: SIM SMS on Android when turned on, else a local notification and the
   * manual SMS composer. Recorded locally is never shown as "caregiver notified".
   */
  const completeAlert = useCallback(
    async (timestamp: number, origin: PayloadOrigin) => {
      const id = nextEventId(state.events, timestamp);
      if (origin === 'simulated')
        return recordAlert('notification_simulated', timestamp, origin,
          state.prefs.notifyOnTimeout ? notificationService.demo(state.caregivers, id) : undefined);
      const waiting: NotificationResult = { mode: 'live', at: Date.now(), eventId: id, route: 'waiting', recipients: [] };
      const event = recordAlert('caregiver_alert', timestamp, origin, waiting);
      const { caregivers, prefs } = state;
      void (async () => {
        if (event.uuid && (await cloud.waitForSync(event.uuid, CLOUD_WAIT_MS))) {
          dispatch({ type: 'notification', eventId: id, notification: { ...waiting, at: Date.now(), route: 'cloud' } });
          return;
        }
        const onChange = (n: NotificationResult) => {
          dispatch({ type: 'notification', eventId: id, notification: n });
          for (const r of n.recipients)
            if (r.status === 'sent' || r.status === 'failed' || r.status === 'delivered')
              cloud.logActivity(event.uuid, uuidFor(`${r.idempotencyKey}:${r.status}`), `sim_sms_${r.status}`, { contact: r.caregiverName });
        };
        const first = notificationService.offlineAlert(id, timestamp, formatDateTime(timestamp, true), caregivers, prefs, onChange);
        onChange(first);
        if (first.route === 'manual') {
          const shown = notificationService.local(Number(String(timestamp).slice(-6)), 'Caregivers not notified',
            'LYRA could not reach LYRA Cloud. Open LYRA to text your contact, or call them.');
          if (shown) cloud.logActivity(event.uuid, uuidFor(`${id}:local`), 'local_notification_shown');
        }
      })();
      return event;
    },
    [recordAlert, state],
  );

  return { ...state, ...actions, recordAlert, completeAlert };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const value = useValue();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}
