// Two links, never mixed: the simulated pod (demo, origin 'simulated') and the real pod over BLE (origin 'hardware').
export { simulatedPodLink } from './simulatedPodLink';
export { blePodLink, livePod, type FoundPod, type LinkState, type LiveSnapshot } from './blePodLink';
export { useLivePod, isLiveConnected } from './useLivePod';
export { POD_HOST, wifiOnly } from './wifi';
export * from './protocol';
export type * from './types';
