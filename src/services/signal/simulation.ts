// Replay of the recorded SeizeIT2 excerpt (rescaled for display). Four segments of the same recording.
// The names say where a segment sits in the recording. They are not clinical categories.
import { EXCERPT_LENGTH, OFFSET_INDEX, ONSET_INDEX } from './excerpt';

export type ScenarioId = 'pre' | 'onset' | 'motion' | 'full';

export interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  short: string;
  start: number; // sample index into the excerpt (4 Hz)
  end: number; // exclusive
}

const MOTION_START = ONSET_INDEX + 40 * 4; // +40 s after annotated onset
const MOTION_END = ONSET_INDEX + 100 * 4;

export const SCENARIOS: readonly ScenarioMeta[] = [
  { id: 'pre', label: 'Pre-event', short: 'Pre', start: 0, end: ONSET_INDEX },
  { id: 'onset', label: 'Onset', short: 'Onset', start: ONSET_INDEX, end: ONSET_INDEX + 160 },
  { id: 'motion', label: 'Motion burst', short: 'Motion', start: MOTION_START, end: MOTION_END },
  { id: 'full', label: 'Full record', short: 'Full', start: 0, end: EXCERPT_LENGTH },
];

export interface PipelineState {
  activity: string;
  coherence: 'LOW' | 'MODERATE' | 'HIGH';
  persistence: string;
  classifier: string;
  result: string;
  /** True once replay reaches the annotated onset. Launches the alert flow once per run. */
  eventEligible: boolean;
}

/** Labels for the recording position at sample `index`. No classifier runs on this replay. */
export function pipelineFor(index: number): PipelineState {
  const inEvent = index >= ONSET_INDEX && index < OFFSET_INDEX;
  const afterOnset = index >= ONSET_INDEX;
  const common = {
    persistence: 'Not computed in replay',
    classifier: 'No classifier output in replay',
    eventEligible: afterOnset,
  };
  if (!afterOnset) {
    return {
      ...common,
      activity: 'BASELINE',
      coherence: 'LOW',
      result: 'Pre-event segment of the recording',
    };
  }
  return {
    ...common,
    activity: inEvent ? 'ANNOTATED EVENT' : 'POST-EVENT',
    coherence: inEvent ? 'HIGH' : 'MODERATE',
    result: 'Annotation: focal-to-bilateral (dataset label)',
  };
}
