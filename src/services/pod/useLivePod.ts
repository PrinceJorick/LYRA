import { useSyncExternalStore } from 'react';
import { livePod, type LiveSnapshot } from './blePodLink';

/** The live pod's connection snapshot. Telemetry updates it at most 4x per second. */
export const useLivePod = (): LiveSnapshot => useSyncExternalStore(livePod.subscribe, livePod.get, livePod.get);

export const isLiveConnected = (s: LiveSnapshot) => s.state === 'connected' || s.state === 'streaming';
