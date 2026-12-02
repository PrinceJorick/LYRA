// Seeks every frame of the countdown (20.3–23.0 s) and checks the ring and the number agree:
// number === ceil(7 × ring fraction), never increases, starts at 7, ends at 0.
//   node scripts/check-countdown.mjs
import puppeteer from 'puppeteer-core';

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new', args: ['--allow-file-access-from-files'] });
const p = await b.newPage();
await p.setViewport({ width: 1920, height: 1080 });
await p.goto(`file://${new URL('../index.html', import.meta.url).pathname}`);
const rows = await p.evaluate(() => {
  const tl = window.__timelines.main, out = [];
  for (let f = Math.round(20.3 * 60); f <= Math.round(23.0 * 60); f++) {
    tl.seek(f / 60, false);
    const off = +document.getElementById('ringArc').getAttribute('stroke-dashoffset');
    out.push({ f, shown: +document.getElementById('ringNum').textContent, fraction: 1 - off / 804.25 });
  }
  return out;
});
await b.close();
let bad = 0, prev = Infinity;
for (const r of rows) {
  const expect = Math.ceil(7 * r.fraction - 1e-6);
  if (r.shown !== expect || r.shown > prev) { bad++; console.log('mismatch', r); }
  prev = r.shown;
}
const first = rows[0].shown, last = rows.at(-1).shown;
console.log(JSON.stringify({ framesChecked: rows.length, mismatches: bad, first, last, pass: bad === 0 && first === 7 && last === 0 }));
process.exit(bad === 0 && first === 7 && last === 0 ? 0 : 1);
