import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../theme/useTheme';
import { WINDOW } from '../../services/signal/useSignalSimulation';
import { EXCERPT } from '../../services/signal/excerpt';

interface Props {
  env: number[];
  motion: number[];
  /** Recording seconds at the right edge of the window, relative to annotated onset. */
  tSeconds: number;
  /** True when the annotated event falls inside the window (draws the event band). */
  eventInWindow: boolean;
  eventStartIdx: number; // index of onset relative to window start, may be negative
  eventEndIdx: number;
  /** Live pod mode: track names, tick labels (top, middle, bottom) and sample spacing. Default: the replay. */
  live?: { labels: [string, string]; ticks: [string[], string[]]; stepSeconds: number };
  /** Replay only: heart rate in bpm from the hospital ECG, null where unreadable. Adds a third track. */
  hr?: (number | null)[];
}

const PAD_L = 34;
const PAD_R = 10;
const TRACK_H = 96;
const GAP = 14;
const AXIS_H = 22;
const HR_MIN = 40; // bpm at the bottom of the heart-rate track
const HR_MAX = 200;

/** Smooth spline through points (quadratic segments between midpoints). */
function smooth(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += ` Q${x.toFixed(1)},${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)},${((y + ny) / 2).toFixed(1)}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d} L${lx.toFixed(1)},${ly.toFixed(1)}`;
}

/**
 * Stacked line tracks in the style of a multi-channel trace monitor: ENV and MOTION share a time
 * axis, a shaded band marks the annotated event, and 0.0 / 0.5 / 1.0 ticks are exact.
 */
export function SignalLines({ env, motion, tSeconds, eventInWindow, eventStartIdx, eventEndIdx, live, hr }: Props) {
  const STEP = live?.stepSeconds ?? EXCERPT.stepSeconds;
  const every = WINDOW * STEP > 10 ? 5 : 1; // time label spacing in seconds
  const c = useTheme();
  const t = { env: c.emg, motion: c.motion, heart: c.heart, grid: c.divider, tick: c.textMuted, band: c.tint, playhead: c.primary, muted: c.textMuted };
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const tracks = hr ? 3 : 2;
  const PLOT_H = TRACK_H * tracks + GAP * (tracks - 1);
  const H = PLOT_H + AXIS_H;
  const plotW = Math.max(0, width - PAD_L - PAD_R);
  const bpmNow = hr?.[hr.length - 1] ?? null;

  const geo = useMemo(() => {
    if (!width) return null;
    const x = (i: number) => PAD_L + (i / (WINDOW - 1)) * plotW;
    const y = (v: number, top: number) => top + TRACK_H - 6 - Math.min(1, Math.max(0, v)) * (TRACK_H - 12);
    const build = (vals: number[], top: number) => {
      const pts: [number, number][] = vals.map((v, i) => [x(i), y(v, top)]);
      const line = smooth(pts);
      const base = top + TRACK_H - 6;
      const area = `${line} L${x(vals.length - 1)},${base} L${x(0)},${base} Z`;
      return { line, area, head: pts[pts.length - 1] };
    };
    // Heart rate: one path per run of readable samples, so unreadable stretches stay visible gaps.
    const topHr = 2 * (TRACK_H + GAP);
    const hrRuns: string[] = [];
    let run: [number, number][] = [];
    (hr ?? []).forEach((v, i) => {
      if (v != null) run.push([x(i), y((v - HR_MIN) / (HR_MAX - HR_MIN), topHr)]);
      if ((v == null || i === hr!.length - 1) && run.length) {
        hrRuns.push(run.length > 1 ? smooth(run) : `M${run[0][0].toFixed(1)},${run[0][1].toFixed(1)} h0.1`);
        run = [];
      }
    });
    return {
      env: build(env, 0),
      motion: build(motion, TRACK_H + GAP),
      hrRuns,
      x,
      topEnv: 0,
      topMotion: TRACK_H + GAP,
      topHr,
    };
  }, [width, plotW, env, motion, hr]);

  // time labels every 5 s of recording, relative to the window's right edge
  const labels = useMemo(() => {
    const out: { x: number; text: string }[] = [];
    if (!width) return out;
    const tStart = tSeconds - (WINDOW - 1) * STEP;
    for (let s = Math.ceil(tStart / every) * every; s <= tSeconds + 1e-6; s += every) {
      const i = (s - tStart) / STEP;
      out.push({ x: PAD_L + (i / (WINDOW - 1)) * plotW, text: s === 0 && live ? 'now' : `${s >= 0 ? '+' : '−'}${Math.abs(s)}s` });
    }
    return out;
  }, [width, plotW, tSeconds, STEP, every, live]);

  const bandX0 = geo ? geo.x(Math.max(0, eventStartIdx)) : 0;
  const bandX1 = geo ? geo.x(Math.min(WINDOW - 1, eventEndIdx)) : 0;

  return (
    <View
      onLayout={onLayout}
      style={{ height: H }}
      accessibilityLabel={live ? 'Live pod sensor traces'
        : `Recorded signal traces, replayed${hr ? `. Heart rate from hospital ECG: ${bpmNow != null ? `${bpmNow} beats per minute` : 'unreadable'}` : ''}`}
    >
      {geo && (
        <Svg width={width} height={H}>
          <Defs>
            <LinearGradient id="envFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={t.env} stopOpacity="0.22" />
              <Stop offset="1" stopColor={t.env} stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="motFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={t.motion} stopOpacity="0.18" />
              <Stop offset="1" stopColor={t.motion} stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {eventInWindow && (
            <Rect x={bandX0} y={0} width={Math.max(0, bandX1 - bandX0)} height={PLOT_H} fill={t.band} />
          )}

          {[
            { top: geo.topEnv, label: 'ENV', vals: [1, 0.5, 0], ticks: live?.ticks[0] },
            { top: geo.topMotion, label: 'MOTION', vals: [1, 0.5, 0], ticks: live?.ticks[1] },
            ...(hr ? [{ top: geo.topHr, label: 'HR', vals: [1, 0.5, 0], ticks: [`${HR_MAX}`, `${(HR_MAX + HR_MIN) / 2}`, `${HR_MIN}`] }] : []),
          ].map((tr) =>
            tr.vals.map((v, k) => {
              const yy = tr.top + TRACK_H - 6 - v * (TRACK_H - 12);
              return (
                <React.Fragment key={`${tr.label}-${v}`}>
                  <Line x1={PAD_L} x2={width - PAD_R} y1={yy} y2={yy} stroke={t.grid} strokeWidth={1} strokeDasharray="3 4" />
                  <SvgText x={PAD_L - 6} y={yy + 3} fill={t.tick} fontSize={10} textAnchor="end">{tr.ticks?.[k] ?? v.toFixed(1)}</SvgText>
                </React.Fragment>
              );
            }),
          )}

          <Path d={geo.env.area} fill="url(#envFill)" />
          <Path d={geo.env.line} stroke={t.env} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <Path d={geo.motion.area} fill="url(#motFill)" />
          <Path d={geo.motion.line} stroke={t.motion} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {geo.hrRuns.map((d, k) => (
            <Path key={`hr${k}`} d={d} stroke={t.heart} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          ))}

          <Rect x={width - PAD_R - 1} y={0} width={1} height={PLOT_H} fill={t.playhead} />
          <Line x1={PAD_L} x2={width - PAD_R} y1={PLOT_H + 2} y2={PLOT_H + 2} stroke={t.grid} strokeWidth={1} />
          {labels.map((l) => (
            <SvgText key={l.text} x={l.x} y={H - 6} fill={t.tick} fontSize={10} textAnchor="middle">{l.text}</SvgText>
          ))}
        </Svg>
      )}
      {/* track names inside the plot, top-left, as in multi-channel monitors */}
      <Text style={[styles.track, { top: 2, left: PAD_L + 6, color: t.env }]}>{live?.labels[0] ?? 'ENV · sEMG envelope'}</Text>
      <Text style={[styles.track, { top: TRACK_H + GAP + 2, left: PAD_L + 6, color: t.motion }]}>{live?.labels[1] ?? 'MOTION · accelerometer'}</Text>
      {hr ? (
        <Text style={[styles.track, { top: 2 * (TRACK_H + GAP) + 2, left: PAD_L + 6, color: t.heart }]}>
          {`HR · hospital ECG · ${bpmNow != null ? `${bpmNow} bpm` : 'unreadable'}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { position: 'absolute', fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
});
