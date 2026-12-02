// Illustrative, simulated sEMG envelope (ENV) and motion (|acc|) traces for the Signal Preview.
// Precomputed once from a fixed seed; reading them is a pure function of film time.
(function () {
  const RATE = 60; // samples per second of film time
  const SPAN = 14; // seconds covered (16.5 → 30.5)
  const T0 = 16.5;
  const N = SPAN * RATE;
  const rnd = LYRA.mulberry32(20261202);
  const noise = new Float32Array(N + 2), noise2 = new Float32Array(N + 2);
  for (let i = 0; i < N + 2; i++) { noise[i] = rnd() - 0.5; noise2[i] = rnd() - 0.5; }
  const smooth = (arr, i) => (arr[Math.max(0, i - 1)] + 2 * arr[i] + arr[i + 1]) / 4;
  // Event envelope: ordinary activity until 18.6 s, then a sustained rhythmic, higher-amplitude pattern.
  const ramp = (t) => Math.min(1, Math.max(0, (t - 18.6) / 0.9));
  const env = new Float32Array(N), mot = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = T0 + i / RATE;
    const k = ramp(t);
    const rest = 0.18 + 0.06 * Math.sin(t * 1.7) + 0.08 * smooth(noise, i);
    const rhythm = 0.5 + 0.5 * Math.sin(2 * Math.PI * 3.2 * t); // ~3 Hz rhythmic bursts (illustrative)
    env[i] = rest * (1 - k) + k * (0.42 + 0.42 * rhythm + 0.07 * smooth(noise, i));
    const mrest = 0.22 + 0.05 * Math.sin(t * 0.9 + 1) + 0.09 * smooth(noise2, i);
    const mr = 0.5 + 0.5 * Math.sin(2 * Math.PI * 3.2 * t + 0.6);
    mot[i] = mrest * (1 - k) + k * (0.38 + 0.46 * mr + 0.08 * smooth(noise2, i));
  }
  LYRA.wave = {
    RATE, T0, N,
    /** values for the window ending at film time t, `count` samples, oldest first */
    window(t, count) {
      const end = Math.min(N - 1, Math.max(0, Math.round((t - T0) * RATE)));
      const e = [], m = [];
      for (let j = count - 1; j >= 0; j--) { const i = Math.max(0, end - j); e.push(env[i]); m.push(mot[i]); }
      return { env: e, mot: m };
    },
  };
})();
