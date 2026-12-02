import type { CheckInRow, EventRow, ObservationRow } from './types';

/**
 * Rule-based ("simulated") summary of the last 30 days. Counts and recorded facts only, worded to avoid diagnosis,
 * prediction or advice. The same seam can later take an on-device model's text, saved with source 'local_model'.
 */
export function simulatedSummary(name: string, events: EventRow[], obs: ObservationRow[], checkIns: CheckInRow[], now: number) {
  const fromMs = now - 30 * 86_400_000;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const inWin = events.filter((e) => Date.parse(e.occurred_at) >= fromMs && e.origin === 'pod_hardware');
  const kept = inWin.filter((e) => e.outcome !== 'cancelled');
  const cancelled = inWin.length - kept.length;
  const acked = kept.filter((e) => e.acknowledged_at).length;
  const withObs = kept.filter((e) => obs.some((o) => o.event_id === e.id && o.complete)).length;
  const ci = checkIns.filter((c) => c.day >= day(fromMs));
  const missed = ci.filter((c) => c.data.medication === 'missed').length;
  const lines = [
    `${name}: ${kept.length} possible event${kept.length === 1 ? '' : 's'} recorded by the pod in the last 30 days` +
      (cancelled ? `, plus ${cancelled} alert${cancelled === 1 ? '' : 's'} the wearer cancelled.` : '.'),
    kept.length ? `${acked} of ${kept.length} were acknowledged by the care team; ${withObs} have a completed observation.` : '',
    ci.length ? `${ci.length} daily check-ins were recorded; medication was recorded as missed on ${missed} day${missed === 1 ? '' : 's'}.` : 'No daily check-ins were recorded.',
    'Events without an observation have no description of what was seen. Recorded counts can include false alarms from the experimental detector.',
    'This summary describes records only. It is not a diagnosis and does not predict future events. Discuss any changes with the treating clinician.',
  ].filter(Boolean);
  return { body: lines.join('\n\n'), from: day(fromMs), to: day(now) };
}
