import type { Answer, Observation, Pace, Reporter } from '../../types';

/*
 * Plain-language questionnaire options informed by ILAE seizure terminology:
 * - Beniczky et al., "Updated classification of epileptic seizures", Epilepsia 2025;66(6):1804–1823
 *   (consciousness judged from awareness and responsiveness; seizures with or without observable
 *   manifestations; semiology described in time order).
 * - Fisher et al., ILAE 2017 operational classification (tonic, clonic, myoclonic, atonic, automatisms,
 *   behavioural arrest, sensory, emotional, autonomic manifestations).
 * Not an ILAE-approved or validated instrument. It records what was seen and never derives a seizure type.
 */

export const REPORTER_OPTIONS: { value: Reporter; label: string }[] = [
  { value: 'witness', label: 'Witness' },
  { value: 'caregiver', label: 'Caregiver' },
  { value: 'self', label: 'Myself' },
];
export const reporterLabel: Record<Reporter, string> = {
  witness: 'Witness-reported',
  caregiver: 'Caregiver-reported',
  self: 'Patient-reported',
};

export const ANSWERS: { value: Answer; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'Unsure' },
  { value: 'not_observed', label: 'Not seen' },
];
export const answerLabel: Record<Answer, string> = { yes: 'Yes', no: 'No', unknown: 'Unsure', not_observed: 'Not observed' };

export const PACE_OPTIONS: { value: Pace; label: string }[] = [
  { value: 'sudden', label: 'Sudden' },
  { value: 'gradual', label: 'Gradual' },
  { value: 'unknown', label: 'Unsure' },
];

export const WITNESSED_OPTIONS = [
  { value: 'yes', label: 'Yes, all of it' },
  { value: 'partly', label: 'Part of it' },
  { value: 'no', label: 'No' },
] as const;

export const MEASURED_OPTIONS = [
  { value: 'measured', label: 'Timed' },
  { value: 'estimated', label: 'Estimated' },
  { value: 'unknown', label: 'Unsure' },
] as const;

/** Observable manifestations, in everyday words. The ILAE term is kept for the clinician summary. */
export const FEATURE_OPTIONS: { id: string; label: string; term: string }[] = [
  { id: 'awareness_change', label: 'Sudden change in awareness or staring', term: 'impaired consciousness / behavioural arrest' },
  { id: 'stiffening', label: 'Stiffening or muscle tension', term: 'tonic' },
  { id: 'rhythmic', label: 'Repeated rhythmic jerking', term: 'clonic' },
  { id: 'brief_jerks', label: 'Single quick jerks', term: 'myoclonic' },
  { id: 'limp', label: 'Went limp or dropped', term: 'atonic' },
  { id: 'one_side', label: 'Movement on one side or one body part', term: 'focal motor' },
  { id: 'automatisms', label: 'Repeated chewing, lip-smacking or fumbling', term: 'automatisms' },
  { id: 'speech', label: 'Speech stopped or changed', term: 'speech arrest / dysphasia' },
  { id: 'sensation', label: 'Reported an unusual feeling or sensation', term: 'sensory / emotional' },
  { id: 'body', label: 'Colour change, drooling or breathing change', term: 'autonomic' },
  { id: 'no_movement', label: 'No noticeable movement', term: 'without observable motor manifestations' },
  { id: 'other', label: 'Something else (add in notes)', term: 'other' },
];
export const featureLabel = (id: string) => FEATURE_OPTIONS.find((f) => f.id === id)?.label ?? id;

export const emptyObservation = (reporter: Reporter = 'witness'): Observation => ({
  reporter, complete: false, recordedAt: 0, startNote: '', durationApprox: '', activityBefore: '', firstChange: '',
  features: [], phases: '', recoveryTime: '', recovery: '', notes: '',
});

export type ObservationState = 'none' | 'draft' | 'complete';
export const observationState = (o?: Observation): ObservationState => (!o ? 'none' : o.complete ? 'complete' : 'draft');
export const observationStateLabel: Record<ObservationState, string> = {
  none: 'No observation',
  draft: 'Observation incomplete',
  complete: 'Observation complete',
};

export const formatDuration = (sec?: number) =>
  sec === undefined ? 'Not recorded' : sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${sec % 60 ? `${sec % 60} s` : ''}`.trim();

/** Rows for display and the clinician summary, grouped by questionnaire section. Unanswered questions read "Not answered". */
export function observationRows(o: Observation): { label: string; value: string; section: string; answered: boolean }[] {
  const NA = 'Not answered';
  const t = (s: string) => s.trim() || NA;
  const a = (v?: Answer) => (v ? answerLabel[v] : NA);
  const p = (v?: Pace) => (v ? (PACE_OPTIONS.find((x) => x.value === v)?.label ?? v) : NA);
  const rows: [string, string, string][] = [
    ['Event', 'Directly witnessed', o.witnessed ? WITNESSED_OPTIONS.find((x) => x.value === o.witnessed)!.label : NA],
    ['Event', 'Began', t(o.startNote)],
    ['Event', 'Duration', o.durationApprox.trim() ? `${o.durationApprox.trim()}${o.durationMeasured ? ` (${MEASURED_OPTIONS.find((x) => x.value === o.durationMeasured)!.label.toLowerCase()})` : ''}` : NA],
    ['Beginning', 'Doing before', t(o.activityBefore)],
    ['Beginning', 'Start', p(o.onset)],
    ['Beginning', 'First change', t(o.firstChange)],
    ['What was seen', 'Observed', o.features.length ? o.features.map(featureLabel).join('; ') : NA],
    ['Awareness and response', 'Responded to voice', a(o.respondedToVoice)],
    ['Awareness and response', 'Followed instructions', a(o.followedInstructions)],
    ['Awareness and response', 'Seemed aware', a(o.aware)],
    ['Awareness and response', 'Remembers it', a(o.remembers)],
    ['How it changed', 'Changed during it', a(o.changedDuring)],
    ['How it changed', 'Phases', t(o.phases)],
    ['How it changed', 'Ending', p(o.ending)],
    ['Afterwards', 'Back to usual after', t(o.recoveryTime)],
    ['Afterwards', 'Tired or confused', a(o.tiredOrConfused)],
    ['Afterwards', 'Trouble speaking', a(o.speechDifficulty)],
    ['Afterwards', 'Needed help', a(o.assistanceNeeded)],
    ['Afterwards', 'Other changes', t(o.recovery)],
    ['Notes', 'Notes', t(o.notes)],
  ];
  return rows.map(([section, label, value]) => ({ section, label, value, answered: value !== NA }));
}
