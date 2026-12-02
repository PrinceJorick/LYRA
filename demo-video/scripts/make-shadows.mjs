// Pre-renders the soft drop shadows as 9-slice PNGs (assets/shadows/*.png). Live CSS blur shadows on the moving, scaled
// cards were one source of 1-level pixel differences between renders (VERIFICATION.md); a fixed image avoids that.
//   node scripts/make-shadows.mjs
import puppeteer from 'puppeteer-core';

const OUT = new URL('../assets/shadows/', import.meta.url).pathname;
const BOX = 240, PAD = 180; // image = BOX + 2·PAD = 600; slice 290 (styles.css) leaves a 20 px middle to stretch
const SHADOWS = {
  phone: { r: 64, s: '0 40px 90px rgba(40,28,80,0.18), 0 8px 24px rgba(40,28,80,0.10)' },
  browser: { r: 26, s: '0 40px 90px rgba(40,28,80,0.16), 0 8px 24px rgba(40,28,80,0.08)' },
  report: { r: 26, s: '0 30px 70px rgba(40,28,80,0.16)' },
};
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new' });
const p = await b.newPage();
await p.setViewport({ width: BOX + 2 * PAD, height: BOX + 2 * PAD });
for (const [name, { r, s }] of Object.entries(SHADOWS)) {
  // the box itself is transparent, so only the outer shadow is captured (CSS never paints a shadow under its box)
  await p.setContent(`<html><body style="margin:0;background:transparent"><div style="position:absolute;left:${PAD}px;top:${PAD}px;width:${BOX}px;height:${BOX}px;border-radius:${r}px;box-shadow:${s}"></div></body></html>`);
  await p.screenshot({ path: `${OUT}${name}.png`, omitBackground: true });
}
await b.close();
console.log('shadows written');
