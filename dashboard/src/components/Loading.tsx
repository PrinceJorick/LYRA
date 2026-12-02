import { useEffect, useMemo, useState } from 'react';
import { seizeitPulse } from '../../../src/services/signal/pulse';

const W = 240, H = 40, AMP = 17;

/**
 * The app's launch loader (src/components/common/LyraLoadingScreen.tsx): the mark settles, a soft halo breathes,
 * the wordmark appears and a stretch of recorded SeizeIT2 motion draws itself underneath. Fades out once `ready`
 * and the sequence has played. Reduced motion skips the drawing (styles.css).
 */
export function Loading({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const pulse = useMemo(() => {
    const v = seizeitPulse(Math.random(), 72);
    const pts = v.map((y, i) => [(i / (v.length - 1)) * W, H / 2 + (0.5 - y) * 2 * AMP] as const);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '), len: Math.ceil(len) };
  }, []);
  const [played, setPlayed] = useState(false);
  const [out, setOut] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setPlayed(true), reduce ? 300 : 2300);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!played || !ready) return;
    setOut(true);
    const t = setTimeout(onDone, 300);
    return () => clearTimeout(t);
  }, [played, ready, onDone]);
  return (
    <div className={`loader ${out ? 'out' : ''}`} role="status" aria-label="Loading LYRA">
      <div className="stack-mark">
        {/* The app's glow: violet at the centre fading to nothing at the edge (no visible rim). */}
        <svg className="halo" viewBox="0 0 220 220" aria-hidden>
          <defs>
            <radialGradient id="lyra-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="var(--c-primary)" stopOpacity={1} />
              <stop offset="0.55" stopColor="var(--c-primary)" stopOpacity={0.35} />
              <stop offset="1" stopColor="var(--c-primary)" stopOpacity={0} />
            </radialGradient>
          </defs>
          <circle cx="110" cy="110" r="110" fill="url(#lyra-halo)" />
        </svg>
        <img className="mark tint-white" src="/lyra-mark.png" alt="" width={130} height={169} />
      </div>
      <div className="word">
        <b>Lyra</b>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden style={{ margin: '10px 0' }}>
          <path d={pulse.d} fill="none" stroke="var(--c-primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ ['--len' as string]: pulse.len }} />
        </svg>
        <small>Care Dashboard</small>
      </div>
    </div>
  );
}
