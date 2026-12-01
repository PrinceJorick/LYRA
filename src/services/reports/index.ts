import type { DeviceStatus, PossibleEvent } from '../../types';
import { formatDateTime } from '../../utils/format';
import { EVENT_LABEL, outcomeLabel, patternLabel, reviewLabel } from '../events';
import { FEATURE_OPTIONS, formatDuration, observationRows, observationState, observationStateLabel, reporterLabel } from '../observation';

export interface SummarySection {
  title: string;
  note?: string;
  rows: { label: string; value: string }[];
}

export interface ClinicianSummary {
  title: string;
  generatedAt: number;
  sections: SummarySection[];
  disclaimer: string;
}

export const SUMMARY_DISCLAIMER =
  'This record is not a clinical diagnosis. It was produced by an experimental research prototype and contains user- or witness-reported information that has not been clinically verified.';

export const reportStatusLabel = {
  not_started: 'Report not started',
  ready: 'Summary ready',
  exported: 'Summary exported',
} as const;

const NONE = 'Not recorded';

export function buildClinicianSummary(e: PossibleEvent, device: DeviceStatus): ClinicianSummary {
  const o = e.observation;
  return {
    title: 'LYRA Event Summary',
    generatedAt: Date.now(),
    disclaimer: SUMMARY_DISCLAIMER,
    sections: [
      {
        title: 'Event',
        rows: [
          { label: 'Label', value: EVENT_LABEL },
          { label: 'Date and time', value: formatDateTime(e.timestamp, true) },
          { label: 'Event ID', value: e.id },
          { label: 'Review status', value: reviewLabel[e.review] },
        ],
      },
      {
        title: 'Device event information',
        note: 'Automatically collected by the app. Demo records carry simulated values, not sensor measurements.',
        rows: [
          { label: 'Pod', value: device.deviceId },
          { label: 'Record type', value: e.origin === 'demo_sample' ? 'Demo sample record' : 'Simulated alert' },
          { label: 'Detection source', value: e.detectionSource === 'mock' ? 'Mock (ML model not integrated)' : 'ML model' },
          { label: 'Alert outcome', value: outcomeLabel[e.outcome] },
          { label: 'Signal pattern', value: patternLabel[e.pattern ?? 'none'] },
          { label: 'Duration', value: formatDuration(e.durationSec) },
          ...(e.sensorNote ? [{ label: 'Sensor observation', value: e.sensorNote }] : []),
        ],
      },
      {
        title: o ? `Observations (${reporterLabel[o.reporter].toLowerCase()})` : 'Observations',
        note: 'Reported by the person, a witness or a caregiver; not measured by LYRA and not a classification.',
        rows: o
          ? [
              { label: 'Status', value: observationStateLabel[observationState(o)] },
              ...observationRows(o),
              {
                label: 'Descriptive terms',
                value: o.features.map((f) => FEATURE_OPTIONS.find((x) => x.id === f)?.term ?? f).join('; ') || NONE,
              },
            ]
          : [{ label: 'Status', value: 'No observations recorded yet' }],
      },
      {
        title: 'Clinician-reviewed classification',
        rows: [{ label: 'Classification', value: e.classification?.label ?? 'Not established' }],
      },
    ],
  };
}

export function summaryToText(s: ClinicianSummary): string {
  const body = s.sections
    .map((sec) => [sec.title.toUpperCase(), ...sec.rows.map((r) => `${r.label}: ${r.value}`)].join('\n'))
    .join('\n\n');
  return `${s.title}\nGenerated ${formatDateTime(s.generatedAt, true)}\n\n${body}\n\n${s.disclaimer}`;
}
