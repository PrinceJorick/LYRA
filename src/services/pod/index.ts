import { bleAvailable, blePodLink } from './ble';
import { simulatedPodLink } from './simulatedPodLink';

// Development and store builds talk to the real pod over BLE; Expo Go and web use the simulator.
export const podLink = bleAvailable ? blePodLink : simulatedPodLink;
export { bleAvailable };
export * from './protocol';
export type * from './types';
