// Renders the LYRA pod from the 3D product demo (web-app/index.html, window.__pod3d) as a transparent PNG
// sequence: an orbit of the assembled pod, the real explode (part offsets from the demo), and the reassembly.
// Also writes the projected screen position of each labelled part per frame (labels.json) so the film's labels
// track the parts exactly. Deterministic: every frame is a pure function of its index.
//   (serve web-app/ on :4180)  node scripts/capture-wearable.mjs [--test]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const OUT = new URL('../assets/wearable/frames/', import.meta.url).pathname;
const W = 1600, H = 1200;
const FPS = 60, START = 4.0, END = 12.0; // film time covered: scene 2
const N = Math.round((END - START) * FPS); // 480 frames
const TEST = process.argv.includes('--test');
const LABELS = ['esp32', 'myoware', 'bmi270', 'battery', 'patch', 'max17048'];

// Film timeline for scene 2 (seconds, film time): orbit/push 4.0–5.5, explode 5.5–7.0, hold 7.0–10.5, reassemble 10.5–12.0
const ease3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // power3.inOut
const clamp = (v) => Math.min(1, Math.max(0, v));
function stateAt(t) {
  const explode = t < 5.5 ? 0 : t < 7.0 ? ease3(clamp((t - 5.5) / 1.5)) : t < 10.5 ? 1 : ease3(1 - clamp((t - 10.5) / 1.5));
  const az = -26 + 34 * clamp((t - 4.0) / 8.0); // slow, continuous orbit across the whole scene (degrees)
  const zoom = 0.5 - 0.08 * ease3(clamp((t - 4.0) / 1.5)) + 0.26 * explode; // push in, then make room for the explode
  return { explode, az, zoom };
}

fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`] });
const p = await b.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await p.goto('http://127.0.0.1:4180/index.html#hardware-3d', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__pod3d, { timeout: 120000 });
await p.addStyleTag({ content: `html,body,#hwView,.hw-view{background:transparent!important}
  body *{visibility:hidden!important} #hwView canvas{visibility:visible!important}
  #hwView *:not(canvas){visibility:hidden!important} #hwView canvas{visibility:visible!important}
  .topbar,.boot{display:none!important}` });
await p.evaluate(() => {
  const a = window.__pod3d;
  a.setToggle('labels', false);
  a.controls.enableDamping = false; a.controls.autoRotate = false;
  let root = a.byId[a.parts[0]].group; while (root.parent) root = root.parent;
  root.background = null;
  root.traverse((o) => { if (o.isMesh && !o.parent?.isGroup && o !== root && o.parent === root) o.visible = false; }); // body + ground
  window.__root = root;
  const e1 = a.pose('exploded');
  window.__base = { target: e1.target.clone(), dist: e1.pos.distanceTo(e1.target), dir: e1.pos.clone().sub(e1.target).normalize() };
});

const frames = TEST ? [0, 60, 150, 300, 420, 479] : [...Array(N).keys()];
await new Promise((r) => setTimeout(r, 4000)); // let the viewer's own intro camera move finish before frame 0
let warmed = false; // the first screenshot of a run comes out before the camera applies, so it is taken twice
const labels = {};
for (const i of frames) {
  const t = START + i / FPS;
  const s = stateAt(t);
  const anchors = await p.evaluate(({ s }) => {
    const a = window.__pod3d, THREE_V = a.camera.position.constructor;
    a.state.e = s.explode; a.apply();
    const { target, dist, dir } = window.__base;
    const d = dir.clone().applyAxisAngle(new THREE_V(a.camera.up.x, a.camera.up.y, a.camera.up.z).normalize(), (s.az * Math.PI) / 180);
    a.camera.position.copy(target).addScaledVector(d, dist * s.zoom); a.controls.target.copy(target); a.camera.lookAt(target); a.camera.updateMatrixWorld();
    const out = {};
    for (const id of ['esp32', 'myoware', 'bmi270', 'battery', 'patch', 'max17048']) {
      const c = new THREE_V(); const g = a.byId[id].group; g.updateWorldMatrix(true, true);
      // centre of the part's world bounding box
      const mn = new THREE_V(Infinity, Infinity, Infinity), mx = new THREE_V(-Infinity, -Infinity, -Infinity);
      g.traverse((o) => { if (!o.isMesh) return; o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); mn.min(bb.min); mx.max(bb.max); });
      c.copy(mn).add(mx).multiplyScalar(0.5).project(a.camera);
      out[id] = [((c.x + 1) / 2), ((1 - c.y) / 2)];
    }
    return out;
  }, { s });
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const file = `${OUT}${String(i).padStart(4, '0')}.png`;
  if (TEST || !fs.existsSync(file)) { // resumable: frames already on disk are kept, only their anchors are recomputed
    const canvas = await p.$('#hwView canvas');
    if (!warmed) { await canvas.screenshot({ path: file, omitBackground: true }); warmed = true; }
    await canvas.screenshot({ path: file, omitBackground: true });
  }
  labels[i] = anchors;
  if (i % 40 === 0) console.log(`frame ${i}/${N}`, JSON.stringify(s));
}
fs.writeFileSync(new URL('../assets/wearable/labels.json', import.meta.url), JSON.stringify(labels));
await b.close();
