import type { Caregiver, ContextLog, NotificationPrefs } from '../types';

export const mockCaregivers = (): Caregiver[] => [
  { id: 'cg-sample-1', name: 'Sample Caregiver', relationship: 'Family (sample)', phone: '+630000000000', notify: false, primary: true, sample: true },
];

export const defaultPrefs = (): NotificationPrefs => ({
  notifyOnTimeout: true, countdownSeconds: 7, simSmsEnabled: false, simSmsConsentAt: null, simSubscriptionId: null, vibrateOnAlert: true,
});

export const mockContextLogs = (): ContextLog[] => [
  {
    id: 'ctx-sample-1',
    at: new Date(2026, 10, 28, 9, 0).getTime(),
    triggers: ['Poor sleep'],
    medicationNote: 'Sample entry: morning medication taken as usual.',
    notes: 'Sample note for demonstration only.',
  },
];
