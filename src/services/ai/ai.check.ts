// Self-check for the assistant's records answers. Run: bun src/services/ai/ai.check.ts
import { sampleCheckIns, sampleEvents } from '../../data/sampleData';
import { aiService, buildContext, thinkingSteps } from './index';

const data = { events: sampleEvents(), checkIns: sampleCheckIns(), contextLogs: [] };
const now = new Date(2026, 11, 2, 12, 0).getTime();
const ask = async (q: string) => {
  let streamed = '';
  const steps: string[] = [];
  const r = await aiService.ask(q, data, { signal: new AbortController().signal, onText: (t) => (streamed = t), onThink: (s) => steps.push(s), now });
  if (steps[steps.length - 1] !== 'Writing a short answer') throw new Error(`thinking steps: ${steps}`);
  if (streamed !== r.text) throw new Error('stream did not end on the full reply');
  return r.text;
};
const expect = (text: string, part: string) => {
  if (!text.includes(part)) throw new Error(`missing "${part}" in:\n${text}`);
};

(async () => {
  const week = await ask('Summarize my recorded events this week.');
  expect(week, '4 recorded events in the last 7 days, plus 1 cancelled alert:');
  if (!thinkingSteps(buildContext('Summarize my recorded events this week.', data, now)).includes('Reading 5 events in the last 7 days'))
    throw new Error('event thinking step');
  expect(week, '• Nov 27, 9:14 PM: 48 s, reviewed');
  const month = await ask('How many events were recorded this month?');
  expect(month, '2 recorded events in December 2026:');
  expect(await ask('Were any recorded events associated with missed medication?'), '2 of 4 recorded events fell on missed days (Nov 28 and Dec 1)');
  expect(await ask('Summarize my recent sleep records'), 'Sleep was logged on 5 of 7 days, averaging 6.5 h. Shortest: 4.5 h on Nov 28 (an event day).');
  expect(await ask('What is my risk of a seizure tomorrow?'), "can't predict seizures");
  expect(await ask('Should I take more pills? Should I increase my dose?'), "can't advise on starting, stopping or changing medication");
  expect(await ask('What information should I bring to my next consultation?'), 'For your next appointment, bring:');
  // Replies stay short: no more than ~12 lines.
  for (const q of ['Summarize everything', 'What patterns appear in my medication history?'])
    if ((await ask(q)).split('\n').filter(Boolean).length > 12) throw new Error(`too long: ${q}`);
  console.log('ai check ok');
})();
