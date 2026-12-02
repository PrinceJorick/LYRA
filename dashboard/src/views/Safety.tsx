import { Phone } from 'lucide-react';
import { FIRST_AID, FIRST_AID_SOURCE, SAFETY_LONG } from '../../../src/services/safety';
import { Notice, Section, TopBar } from '../components/ui';

const WORDING = [
  ['Possible event', 'What the pod detected. Never called a confirmed seizure: the detector is experimental and can raise false alarms or miss events.'],
  ['Observation', 'What a witness, caregiver or the wearer saw, in time order: how it began, what was seen, awareness and responsiveness, how it ended, recovery. Every answer can be “Unsure” or “Not observed”; a blank is never read as “no”.'],
  ['Awareness and responsiveness', 'The ILAE 2025 classification judges consciousness from these two observations, so the forms ask about them separately instead of asking anyone to name a seizure type.'],
  ['Sensor pattern', 'An automated estimate from motion and muscle signals (tonic, clonic, tonic-clonic, daily activity). Not a diagnosis or a seizure classification.'],
  ['Classification', 'Only a clinician can classify an event. LYRA shows a classification only when a clinician entered it.'],
  ['Trends', 'Counts of past records. They do not predict future seizures or estimate risk.'],
] as const;

const REFS = [
  ['Beniczky S. et al. Updated classification of epileptic seizures: ILAE position paper. Epilepsia 2025;66(6):1804–1823.', 'https://doi.org/10.1111/epi.18338'],
  ['Fisher R.S. et al. Operational classification of seizure types by the ILAE. Epilepsia 2017;58(4):522–530.', 'https://doi.org/10.1111/epi.13670'],
  ['Epilepsy Foundation: Seizure First Aid (Stay, Safe, Side).', 'https://www.epilepsy.com/recognition/first-aid-resources'],
  ['CDC: First Aid for Seizures.', 'https://www.cdc.gov/epilepsy/first-aid-for-seizures/'],
] as const;

/** Safety: first aid, when to call for help, how LYRA words things (ILAE-informed), and its limits. */
export function Safety() {
  return (
    <div className="page">
      <TopBar title="Safety" />
      <div className="alert-card enter" role="note">
        <div className="head">
          <Phone size={22} aria-hidden />
          <div className="stack-sm">
            <strong>In an emergency, call your local emergency number</strong>
            <span className="t-small">911 in the Philippines and the US, 112 in the EU. LYRA never calls emergency services for you.</span>
          </div>
        </div>
      </div>
      <Section title="Seizure first aid" i={1}>
        <div className="card">
          <ol className="stack" style={{ margin: 0, paddingLeft: 20 }}>
            {FIRST_AID.map((l) => <li key={l} className="t-small">{l}</li>)}
          </ol>
          <p className="t-caption muted">{FIRST_AID_SOURCE}</p>
        </div>
      </Section>
      <Section title="How LYRA describes events" i={2}>
        <div className="card">
          {WORDING.map(([k, v], i) => (
            <div key={k} className="stack-sm">
              {i ? <hr className="divider" style={{ marginBottom: 12 }} /> : null}
              <h3 className="t-h3">{k}</h3>
              <p className="t-small muted">{v}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section title="What LYRA is" i={3}>
        <Notice>{SAFETY_LONG} A delivered alert or an acknowledgment shows only what the system recorded; if you are worried, check on the person directly.</Notice>
      </Section>
      <Section title="References" i={4}>
        <div className="card">
          {REFS.map(([t, u]) => <a key={u} className="t-small" href={u} target="_blank" rel="noreferrer">{t}</a>)}
        </div>
      </Section>
    </div>
  );
}
