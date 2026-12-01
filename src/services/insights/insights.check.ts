// Self-check for the Insights counts on the bundled sample data. Run: bun src/services/insights/insights.check.ts
import { sampleCheckIns, sampleEvents } from '../../data/sampleData';
import { adherence, buildDays, factors, patterns } from './index';

const eq = (a: unknown, b: unknown, what: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
};

const { days, planned } = buildDays(sampleEvents(), sampleCheckIns(), [], '20261202');
eq(days.length, 7, 'past days Nov 26 – Dec 2');
eq(planned, [], 'no planned days before Dec 3 records exist');
const a = adherence(days);
eq(a.rows.map((r) => [r.value, r.days, r.events]), [['taken', 2, 0], ['delayed', 1, 1], ['missed', 2, 2], ['not_recorded', 2, 1]], 'adherence');
eq(patterns(days)[0], '2 of 4 recorded events occurred on days with missed medication.', 'missed sentence');
const f = Object.fromEntries(factors(days).map((x) => [x.id, x.status]));
eq([f.missed, f.delayed, f.sleep, f.illness], ['pattern', 'insufficient', 'insufficient', 'insufficient'], 'factors');
eq(buildDays(sampleEvents(), sampleCheckIns(), [], '20261202', '20261203').planned, ['20261203'], 'Dec 3 planned');
// A future day is planned, never "missing".
eq(buildDays(sampleEvents(), sampleCheckIns(), [], '20261201').planned, ['20261202'], 'future day is planned');
// Too few events: no pattern claimed.
eq(patterns(buildDays(sampleEvents().slice(0, 1), sampleCheckIns(), [], '20261202').days)[0].includes('Not enough data'), true, 'small n');
console.log('insights check ok');
