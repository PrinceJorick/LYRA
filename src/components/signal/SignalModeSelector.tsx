import React from 'react';
import { Segmented } from '../common/Segmented';
import type { ScenarioId } from '../../services/signal/simulation';

const OPTIONS = [
  { value: 'pre' as const, label: 'Pre' },
  { value: 'onset' as const, label: 'Onset' },
  { value: 'motion' as const, label: 'Motion' },
  { value: 'full' as const, label: 'Full' },
];

/** Pre / Onset / Motion / Full: each selects a segment of the recording. */
export function SignalModeSelector({ value, onChange }: { value: ScenarioId; onChange: (id: ScenarioId) => void }) {
  return (
    <Segmented options={OPTIONS} value={value} onChange={onChange} accessibilityLabel="Recording segment" compact />
  );
}
