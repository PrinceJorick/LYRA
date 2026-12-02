export interface DiscoveredPod {
  id: string;
  name: string;
}

export interface PodReading {
  batteryPercent: number;
  /** Whether the pod measured this or simulated it; show simulated values as simulated. */
  origin: 'hardware' | 'simulated';
  syncedAt: number;
}

/**
 * Contract for talking to the LYRA Pod: bleDeviceService (../pod/ble) in native builds,
 * mockDeviceService in Expo Go and web. The UI only depends on this interface.
 */
export interface DeviceService {
  scan(): Promise<DiscoveredPod[]>;
  pair(podId: string, onProgress: (percent: number) => void): Promise<PodReading>;
  disconnect(podId: string): Promise<void>;
  /** Battery (MAX17048) and sync info. */
  read(podId: string): Promise<PodReading>;
  /** Called when a paired pod drops the link (out of range, powered off). Returns the unsubscribe function. */
  onDisconnected(listener: () => void): () => void;
}
