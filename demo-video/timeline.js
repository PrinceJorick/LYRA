// LYRA film: one paused master timeline, registered for HyperFrames on window.__timelines["main"].
// Every visual state is a pure function of time: GSAP tweens with absolute positions, plus one linear "clock"
// tween whose onUpdate redraws the time-driven parts (hardware labels, waveforms, countdown) from its own value.
(function () {
  const $ = (s) => document.querySelector(s);
  // 2D transforms only: fewer compositor layers, so fewer places where Chrome's rasterization can vary between renders.
  gsap.config({ force3D: false });
  const tl = gsap.timeline({ paused: true, defaults: { overwrite: false } });
  const E = { scene: 'power3.inOut', text: 'expo.out', card: 'power3.out', ui: 'power2.out', hw: 'power3.inOut' };

  // ---------- helpers ----------
  const masked = (sel) => [...document.querySelector(sel).querySelectorAll('.mask > span')];
  function textIn(sel, at, stagger = 0.12) {
    masked(sel).forEach((el, i) => tl.fromTo(el, { yPercent: 115 }, { yPercent: 0, duration: 0.8, ease: E.text, immediateRender: false }, at + i * stagger));
    tl.set(sel, { autoAlpha: 1 }, at);
  }
  function textOut(sel, at) {
    masked(sel).forEach((el) => tl.to(el, { yPercent: -115, duration: 0.42, ease: 'power3.in' }, at));
    tl.set(sel, { autoAlpha: 0 }, at + 0.45);
  }
  const fadeIn = (sel, at, d = 0.5, from = {}) => tl.fromTo(sel, { autoAlpha: 0, y: 16, ...from }, { autoAlpha: 1, y: 0, x: 0, scale: 1, duration: d, ease: E.card, immediateRender: false }, at);
  const fadeOut = (sel, at, d = 0.4) => tl.to(sel, { autoAlpha: 0, duration: d, ease: 'power2.in' }, at);
  const press = (sel, at) => tl.fromTo(sel, { scale: 1 }, { scale: 0.97, duration: 0.09, ease: E.ui, yoyo: true, repeat: 1, immediateRender: false }, at);
  const screenTo = (from, to, at, d = 0.35) => {
    if (from) tl.to(from, { autoAlpha: 0, y: -14, duration: d, ease: 'power2.in' }, at);
    tl.fromTo(to, { autoAlpha: 0, y: 18, scale: 0.98 }, { autoAlpha: 1, y: 0, scale: 1, duration: d + 0.1, ease: E.card, immediateRender: false }, at + d * 0.6);
  };

  // ---------- initial state (t = 0) ----------
  gsap.set(['#wearStill', '#wearEnd', '#phoneWrap', '#portal', '#report', '#endBrand', '#disclaimer', '#s2Head', '#s3Head', '#s4Head', '#s5Head',
    '#protoTag', '#simTag', '#lapseTag', '#linkChip', '#linkSvg', '#hook1', '#hook2', '#scrInsights', '#scrHome', '#scrAlert', '#scrSent', '#scrHistory',
    '#insightCard', '#ciSaved', '#sigEvent', '#hl1', '#hl2', '#hl3', '#alertCard', '#newRow'], { autoAlpha: 0 });
  gsap.set(['#phoneWrap', '#portal', '#wearStill', '#wearEnd', '#report', '#phone'], { transformOrigin: '50% 50%' });
  gsap.set('.mask > span', { yPercent: 115 });
  const markImg = $('#logoMarkWrap img');
  gsap.set(markImg, { clipPath: 'inset(100% 0% 0% 0%)' });

  // ================= Scene 1 · Hook (0–4 s) =================
  // The repo logo is a PNG (assets/lyra-mark.png); it is revealed bottom-up as a drawn-on stroke would be.
  tl.to(markImg, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.0, ease: 'power2.inOut' }, 0.05);
  tl.fromTo('#logoWord', { yPercent: 115 }, { yPercent: 0, duration: 0.8, ease: E.text, immediateRender: false }, 0.5);
  textIn('#hook1', 0.95);
  textIn('#hook2', 1.6);
  textOut('#hook1', 3.0); textOut('#hook2', 3.0);
  tl.to('#logo', { autoAlpha: 0, y: -40, duration: 0.4, ease: 'power3.in' }, 3.0);
  // Three surfaces as one layered composition, then the camera pushes into the wearable.
  gsap.set('#wearStill', { scale: 0.56, y: 60 });
  gsap.set('#phoneWrap', { x: -880, y: 40, scale: 0.5, rotationY: 0 });
  gsap.set('#portal', { x: 230, y: 60, scale: 0.46 });
  tl.set('#scrHome', { autoAlpha: 1 }, 0);
  tl.fromTo('#wearStill', { autoAlpha: 0, scale: 0.5, y: 90 }, { autoAlpha: 1, scale: 0.56, y: 60, duration: 0.3, ease: E.card, immediateRender: false }, 3.15);
  tl.fromTo('#phoneWrap', { autoAlpha: 0, x: -1040 }, { autoAlpha: 1, x: -880, duration: 0.33, ease: E.card, immediateRender: false }, 3.15);
  tl.fromTo('#portal', { autoAlpha: 0, x: 400 }, { autoAlpha: 1, x: 230, duration: 0.33, ease: E.card, immediateRender: false }, 3.17);
  tl.to('#wearStill', { scale: 1, y: 0, duration: 0.55, ease: E.scene }, 3.45);
  tl.to('#phoneWrap', { x: -1500, scale: 0.62, autoAlpha: 0, duration: 0.5, ease: E.scene }, 3.5);
  tl.to('#portal', { x: 1100, scale: 0.56, autoAlpha: 0, duration: 0.5, ease: E.scene }, 3.5);
  tl.set('#wearStill', { autoAlpha: 0 }, 4.0); // the video's first frame is the same render, same place

  // ================= Scene 2 · Technology (4–12 s) =================
  textIn('#s2Head', 4.2, 0.1);
  textOut('#s2Head', 6.0);
  fadeIn('#protoTag', 5.7);
  fadeOut('#protoTag', 10.6);
  // Labels track the parts: positions come from the same render (assets/wearable/labels.js).
  const LABELS = [
    { id: 'lab-imu', part: 'bmi270', name: 'Bosch BMI270', sub: 'Movement · IMU', color: '#c2415c', band: 'top', x: 430, in: 6.3, out: 8.35 },
    { id: 'lab-esp', part: 'esp32', name: 'ESP32-S3', sub: 'Processing', color: '#6e56cf', band: 'top', x: 1180, in: 6.38, out: 8.35 },
    { id: 'lab-myo', part: 'myoware', name: 'MyoWare 2.0', sub: 'Muscle activity · sEMG', color: '#0b7c75', band: 'bottom', x: 460, in: 6.46, out: 8.35 },
    { id: 'lab-patch', part: 'patch', name: 'Adhesive skin patch', sub: 'With surface electrodes', color: '#8b8b95', band: 'top', x: 250, in: 8.55, out: 10.35 },
    { id: 'lab-pwr', part: 'battery', name: '3.7 V LiPo + power', sub: 'BQ24074 · TPS63031 · MAX17048', color: '#8b8b95', band: 'bottom', x: 1020, in: 8.63, out: 10.35 },
  ];
  const labelsHost = $('#labels'), leaders = $('#leaders');
  const LABEL_W = 480, LABEL_H = 100; // fixed in styles.css (.hw-label), so the per-frame draw never measures the DOM
  for (const L of LABELS) {
    const el = document.createElement('div');
    el.className = 'hw-label'; el.id = L.id;
    el.innerHTML = `<b><i style="background:${L.color}"></i>${L.name}</b><span>${L.sub}</span>`;
    labelsHost.appendChild(el);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('stroke', L.color); path.id = `${L.id}-line`;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '8'); dot.setAttribute('fill', L.color); dot.id = `${L.id}-dot`;
    leaders.append(path, dot);
    gsap.set([el, path, dot], { autoAlpha: 0 });
    tl.fromTo(el, { autoAlpha: 0, y: L.band === 'top' ? -20 : 20 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: E.card, immediateRender: false }, L.in);
    tl.to(el, { autoAlpha: 0, duration: 0.35, ease: 'power2.in' }, L.out);
    // leader draws after the label lands, retracts before it leaves
    tl.fromTo(path, { autoAlpha: 1, strokeDasharray: 1200, strokeDashoffset: 1200 }, { strokeDashoffset: 0, duration: 0.55, ease: E.scene, immediateRender: false }, L.in + 0.2);
    tl.fromTo(dot, { autoAlpha: 0, scale: 0.4, transformOrigin: '50% 50%' }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: E.ui, immediateRender: false }, L.in + 0.6);
    tl.to([path, dot], { autoAlpha: 0, duration: 0.3, ease: 'power2.in' }, L.out);
  }
  tl.set('#wearEnd', { autoAlpha: 1, scale: 1, x: 0, y: 0 }, 11.99);

  // ================= Scene 3 · Before (12–17 s) =================
  tl.to('#wearEnd', { scale: 0.3, x: -760, y: 330, autoAlpha: 0, duration: 0.85, ease: E.scene }, 12.0);
  tl.set('#scrHome', { autoAlpha: 0 }, 12.0);
  tl.set('#scrInsights', { autoAlpha: 1 }, 12.0);
  tl.set('#phoneWrap', { x: 0, y: 0, scale: 1 }, 12.0);
  tl.fromTo('#phoneWrap', { autoAlpha: 0, x: 420 }, { autoAlpha: 1, x: 0, duration: 0.9, ease: E.scene, immediateRender: false }, 12.1);
  tl.fromTo('#phone', { rotationY: -32, rotationX: 6 }, { rotationY: 0, rotationX: 0, duration: 1.0, ease: E.scene, immediateRender: false }, 12.1);
  textIn('#s3Head', 12.45);
  // Check-in: the app's three real fields; each choice gets a tactile press.
  [['#sSleep', 13.45], ['#sMed', 14.0], ['#sStress', 14.55]].forEach(([sel, at]) => {
    press(sel, at);
    tl.set(sel, { attr: { class: 'on' } }, at + 0.09);
  });
  tl.to('#ciChoose', { autoAlpha: 0, duration: 0.2 }, 14.75);
  tl.to('#ciSaved', { autoAlpha: 1, duration: 0.3, ease: E.ui }, 14.85);
  tl.fromTo('#insightCard', { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: E.card, immediateRender: false }, 15.15);
  textOut('#s3Head', 16.55);
  screenTo('#scrInsights', '#scrHome', 16.6);

  // ================= Scene 4 · During (17–30 s) =================
  textIn('#s4Head', 17.15);
  fadeIn('#simTag', 17.7);
  fadeOut('#simTag', 19.95);
  tl.to('#sigNormal', { autoAlpha: 0, duration: 0.25 }, 18.95);
  tl.to('#sigEvent', { autoAlpha: 1, duration: 0.35, ease: E.ui }, 19.05);
  screenTo('#scrHome', '#scrAlert', 20.0);
  fadeIn('#lapseTag', 20.35);
  tl.fromTo('#cancelBtn', { scale: 1 }, { scale: 1.04, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: 1, immediateRender: false }, 21.05);
  screenTo('#scrAlert', '#scrSent', 22.95, 0.3);
  fadeOut('#lapseTag', 23.0);
  textOut('#s4Head', 23.0);
  // Camera trucks right: phone to the left third, the caregiver portal resolves on the right.
  tl.to('#phoneWrap', { x: -1110, duration: 1.2, ease: E.scene }, 23.05);
  tl.set('#portal', { x: 820, y: 0, scale: 0.9 }, 23.0);
  tl.to('#portal', { autoAlpha: 1, x: 75, duration: 1.25, ease: E.scene }, 23.35);
  const linkPath = $('#linkPath');
  const LINK_LEN = 330; // path length precomputed for "M 548 545 C 705 545, 705 470, 865 470" (≈319 px)
  linkPath.setAttribute('d', 'M 548 545 C 705 545, 705 470, 865 470');
  gsap.set(linkPath, { strokeDasharray: LINK_LEN, strokeDashoffset: LINK_LEN });
  tl.set('#linkSvg', { autoAlpha: 1 }, 23.4);
  tl.to(linkPath, { strokeDashoffset: 0, duration: 1.2, ease: E.scene }, 23.45);
  tl.fromTo('#linkChip', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: E.ui, immediateRender: false }, 23.6);
  tl.fromTo('#alertCard', { autoAlpha: 0, scale: 0.96 }, { autoAlpha: 1, scale: 1, duration: 0.55, ease: E.card, immediateRender: false }, 24.6);
  tl.to('#linkChip', { autoAlpha: 0, duration: 0.4 }, 26.2);
  tl.to('#linkSvg', { autoAlpha: 0, duration: 0.5 }, 26.4);
  // Caregiver view: three regions in turn.
  const HL = [['#hl1', 27.0], ['#hl2', 27.9], ['#hl3', 28.8]];
  HL.forEach(([sel, at]) => {
    tl.fromTo(sel, { autoAlpha: 0, scale: 1.03 }, { autoAlpha: 1, scale: 1, duration: 0.35, ease: E.ui, immediateRender: false }, at);
    tl.to(sel, { autoAlpha: 0, duration: 0.3 }, at + 0.85);
  });

  // ================= Scene 5 · After (30–36 s) =================
  textIn('#s5Head', 30.15);
  screenTo('#scrSent', '#scrHistory', 30.0);
  tl.fromTo('#newRow', { autoAlpha: 0, clipPath: 'inset(0% 100% 0% 0%)' }, { autoAlpha: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.7, ease: E.card, immediateRender: false }, 30.75);
  press('#btnObs', 31.55); press('#btnExport', 31.8);
  // The report lifts off the phone and lands in the portal, two kinds of record kept apart.
  tl.set('#report', { x: 0, y: 0, scale: 0.55 }, 32.0);
  tl.fromTo('#report', { autoAlpha: 0, y: 120 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: E.card, immediateRender: false }, 32.1);
  tl.to('#report', { x: 960, y: 70, scale: 1, duration: 1.05, ease: E.scene }, 32.5);
  tl.to('#alertCard', { autoAlpha: 0.25, duration: 0.5 }, 32.6);
  tl.fromTo('#secAuto', { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: E.card, immediateRender: false }, 33.5);
  tl.fromTo('#secWit', { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: E.card, immediateRender: false }, 33.75);
  gsap.set(['#secAuto', '#secWit'], { autoAlpha: 0 });

  // ================= Scene 6 · Ecosystem (36–40 s) =================
  textOut('#s5Head', 36.0);
  tl.to('#report', { autoAlpha: 0, y: 40, duration: 0.4, ease: 'power2.in' }, 36.0);
  tl.to('#alertCard', { autoAlpha: 1, duration: 0.4 }, 36.1);
  tl.to('#phoneWrap', { x: -1015, y: 80, scale: 0.58, duration: 1.4, ease: E.scene }, 36.05);
  tl.to('#portal', { x: 230, y: 40, scale: 0.5, duration: 1.4, ease: E.scene }, 36.05);
  tl.set('#wearEnd', { x: 190, y: 190, scale: 0.4 }, 36.0);
  tl.to('#wearEnd', { autoAlpha: 1, scale: 0.56, y: 150, duration: 1.3, ease: E.scene }, 36.15);
  tl.set('#linkPath', { attr: { d: 'M 548 620 L 830 620 M 1090 620 L 1245 620' } }, 36.0);
  tl.set(linkPath, { strokeDasharray: 'none', strokeDashoffset: 0 }, 36.0);
  tl.fromTo('#linkSvg', { autoAlpha: 0 }, { autoAlpha: 0.35, duration: 0.8, ease: 'sine.inOut', immediateRender: false }, 36.8);
  tl.fromTo('#endBrand', { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: E.card, immediateRender: false }, 37.0);
  tl.fromTo('#tagline', { yPercent: 115 }, { yPercent: 0, duration: 0.8, ease: E.text, immediateRender: false }, 37.2);
  // 15 words need 5 s (words ÷ 3), so it starts at 35.0 s and is fully on screen well before 37.5 s
  tl.fromTo('#disclaimer', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: 'power1.out', immediateRender: false }, 35.0);
  tl.set({}, {}, 40); // hold to the last frame: everything static from 38 s

  // ---------- time-driven drawing (labels, leaders, waveforms, countdown) ----------
  const clock = { t: 0 };
  const W0 = 240, WW = 1440, WH = 1080; // the wearable render's place on screen
  const envLine = $('#envLine'), motLine = $('#motLine'), ringArc = $('#ringArc'), ringNum = $('#ringNum'), chip = $('#linkChip');
  const RING = 804.25;
  const pts = (vals) => vals.map((v, i) => `${(i / (vals.length - 1)) * 380},${(165 - v * 150).toFixed(1)}`).join(' ');
  function bezierAt(t, p) { // cubic point for the link chip
    const u = 1 - t;
    return [u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]];
  }
  const LINK = [548, 545, 705, 545, 705, 470, 865, 470];
  function draw(t) {
    // hardware labels: anchors follow the parts frame by frame
    if (t >= 6 && t < 10.8) {
      const idx = Math.max(0, Math.min(479, Math.round((t - 4) * 60)));
      const A = window.LYRA_LABELS[idx];
      for (const L of LABELS) {
        const el = document.getElementById(L.id);
        const a = A[L.part];
        const ax = W0 + a[0] * WW, ay = a[1] * WH;
        const w = LABEL_W, h = LABEL_H;
        const ly = L.band === 'top' ? 120 : 864;
        el.style.left = `${L.x}px`; el.style.top = `${ly}px`;
        const sx = L.x + w / 2, sy = L.band === 'top' ? ly + h : ly;
        const my = (sy + ay) / 2;
        document.getElementById(`${L.id}-line`).setAttribute('d', `M ${sx} ${sy} C ${sx} ${my}, ${ax} ${my}, ${ax} ${ay}`);
        const dot = document.getElementById(`${L.id}-dot`);
        dot.setAttribute('cx', ax); dot.setAttribute('cy', ay);
      }
    }
    // waveforms (Signal Preview): 4 s window ending now
    if (t >= 3 && t < 21) {
      const w = LYRA.wave.window(Math.max(t, 16.5), 120);
      envLine.setAttribute('points', pts(w.env));
      motLine.setAttribute('points', pts(w.mot));
    }
    // countdown: true 7 s, time-lapsed between 20.4 and 22.9 s; ring and number from one value
    const c = LYRA.countdownAt((t - 20.4) / 2.5);
    ringArc.setAttribute('stroke-dashoffset', (RING * (1 - c.fraction)).toFixed(2));
    ringNum.textContent = String(c.shown);
    // link chip rides the line
    const lp = Math.max(0, Math.min(1, (t - 23.45) / 1.2));
    const e = lp < 0.5 ? 4 * lp * lp * lp : 1 - Math.pow(-2 * lp + 2, 3) / 2;
    const [cx, cy] = bezierAt(e * 0.5, LINK); // rides out to the line's midpoint, in the gap between the devices
    chip.style.left = `${cx - 148}px`; chip.style.top = `${cy - 76}px`;
  }
  tl.fromTo(clock, { t: 0 }, { t: 40, duration: 40, ease: 'none', onUpdate: () => draw(clock.t), immediateRender: false }, 0);
  draw(0);

  // Highlight rings sit over the portal's real regions (portal-local coordinates).
  const card = $('#alertCard');
  // Offsets of the card's children are relative to the .dash panel, which starts below the 58 px browser bar.
  function placeHL() {
    const kids = card.children;
    const box = (el, pad = 10) => ({ left: el.offsetLeft - pad, top: el.offsetTop + 58 - pad, width: el.offsetWidth + pad * 2, height: el.offsetHeight + pad * 2 });
    const set = (id, b) => Object.assign(document.getElementById(id).style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
    set('hl1', box(kids[0])); // alert title
    set('hl2', box(kids[2])); // response instructions
    set('hl3', box(kids[3].children[0], 8)); // Acknowledge
  }
  // Fonts and images must be ready before the runtime starts seeking.
  window.__timelines = window.__timelines || {};
  window.__timelines.main = tl;
  const ready = Promise.all([document.fonts.ready, ...[...document.images].map((img) => (img.decode ? img.decode().catch(() => undefined) : undefined))]);
  ready.then(() => { placeHL(); tl.seek(tl.time(), false); });
  placeHL();
  tl.seek(0);
})();
