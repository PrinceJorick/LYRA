import { bleAvailable, bleDeviceService } from '../pod/ble';
import { mockDeviceService } from './mockDeviceService';

// Development and store builds scan and connect over BLE; Expo Go and web use the mock.
export const deviceService = bleAvailable ? bleDeviceService : mockDeviceService;
export type * from './types';
