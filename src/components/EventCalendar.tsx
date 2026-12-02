import { ChevronDown, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { EVENT_LABEL, tableStatus, tableStatusLabel, type TableStatus } from '../services/events';
import { radius, space, TOUCH, type Palette } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import type { PossibleEvent } from '../types';
import { addDays, dayKey, formatDate, formatTime, LONG_MONTHS, MONTHS } from '../utils/format';
import { Segmented } from './common/Segmented';
import { Sheet } from './common/Sheet';
import { Card } from './ui';

export type CalendarView = 'month' | 'week' | 'day';
const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER: TableStatus[] = ['needs_review', 'reviewed', 'canceled'];
const DAY_MIN = 24 * 60;

const tone = (c: Palette, s: TableStatus) =>
  ({
    needs_review: { mark: c.warning, bg: c.warningBg, fg: c.warningText },
    reviewed: { mark: c.success, bg: c.successBg, fg: c.successText },
    canceled: { mark: c.textMuted, bg: c.inset, fg: c.textMuted },
  })[s];

export const startOfDay = (ts: number) => addDays(ts, 0);

/** "2:18a" for the narrow week columns. */
const shortTime = (ts: number) => {
  const d = new Date(ts);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`;
};
const SHORT_STATUS: Record<TableStatus, string> = { needs_review: 'Review', reviewed: 'Reviewed', canceled: 'Cancelled' };
/** Sunday that starts the week holding `ts`. */
const weekStart = (ts: number) => addDays(ts, -new Date(ts).getDay());
const minuteOfDay = (ts: number) => {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
};
const hourLabel = (h: number, short = false) => `${h % 12 === 0 ? 12 : h % 12}${short ? (h < 12 ? 'a' : 'p') : h < 12 ? ' AM' : ' PM'}`;

/** The span a view shows around `at`, with its title. */
export function periodOf(view: CalendarView, at: number) {
  const d = new Date(at);
  if (view === 'month') {
    const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    return { start, end: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), title: `${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  }
  if (view === 'week') {
    const start = weekStart(at);
    const a = new Date(start);
    const b = new Date(addDays(start, 6));
    const to = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS[b.getMonth()]} ${b.getDate()}`;
    const title = a.getFullYear() === b.getFullYear()
      ? `${MONTHS[a.getMonth()]} ${a.getDate()} – ${to}, ${b.getFullYear()}`
      : `${formatDate(start)} – ${formatDate(b.getTime())}`;
    return { start, end: addDays(start, 7), title };
  }
  const start = startOfDay(at);
  return { start, end: addDays(start, 1), title: `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` };
}

/** Moves `at` one period back (-1) or forward (+1). */
export function stepPeriod(view: CalendarView, at: number, dir: number) {
  const d = new Date(at);
  if (view === 'month') return new Date(d.getFullYear(), d.getMonth() + dir, 1).getTime();
  return addDays(at, view === 'week' ? 7 * dir : dir);
}

/**
 * Month, week or day view of the records, like a phone calendar kept simple. Month tints each date with a
 * record (purple) and adds one dot for its most pressing status; Week places each record at its time of day
 * across seven columns; Day lays the day out by hour with a block per record. Tapping a date selects it, and
 * History lists that date's records. History owns the view, the date shown and the selection.
 */
export function EventCalendar({
  events, view, onView, at, onAt, now, onOpen, selected, onSelect,
}: {
  events: PossibleEvent[];
  view: CalendarView;
  onView: (v: CalendarView) => void;
  at: number; // any time inside the period shown
  onAt: (ts: number) => void;
  now: number;
  onOpen: (id: string) => void;
  selected: number | null; // start of the selected day
  onSelect: (ts: number | null) => void;
}) {
  const c = useTheme();
  const period = periodOf(view, at);
  const inPeriod = useMemo(
    () => events.filter((e) => e.timestamp >= period.start && e.timestamp < period.end),
    [events, period.start, period.end],
  );
  const openDay = (ts: number) => onSelect(selected === ts ? null : ts);
  const [picking, setPicking] = useState(false);

  return (
    <Card style={styles.card}>
      <Segmented options={VIEWS} value={view} onChange={onView} accessibilityLabel="Calendar view" compact />

      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${period.title}. Choose month and year`} onPress={() => setPicking(true)} style={styles.titleHit} hitSlop={6}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]} numberOfLines={1}>{period.title}</Text>
          <ChevronDown size={16} color={c.textMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Today" onPress={() => onAt(startOfDay(now))} style={styles.todayHit}>
          <View style={[styles.today, { backgroundColor: c.inset }]}>
            <Text style={[styles.todayText, { color: c.text }]}>Today</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${view}`} onPress={() => onAt(stepPeriod(view, at, -1))} style={styles.nav}>
          <ChevronLeft size={20} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Next ${view}`} onPress={() => onAt(stepPeriod(view, at, 1))} style={styles.nav}>
          <ChevronRight size={20} color={c.text} />
        </Pressable>
      </View>

      {view === 'month' ? (
        <MonthGrid start={period.start} events={inPeriod} now={now} onDay={openDay} selected={selected} />
      ) : view === 'week' ? (
        <WeekGrid start={period.start} events={inPeriod} now={now} onDay={openDay} selected={selected} onOpen={onOpen} />
      ) : (
        <DayGrid start={period.start} events={inPeriod} now={now} onOpen={onOpen} />
      )}

      <MonthPicker visible={picking} at={at} onClose={() => setPicking(false)} onPick={(ts) => { setPicking(false); onSelect(null); onView('month'); onAt(ts); }} />

      <View style={styles.legend} importantForAccessibility="no-hide-descendants">
        <View style={styles.key}>
          <View style={[styles.dot, { backgroundColor: c.primaryFill }]} />
          <Text style={[styles.keyText, { color: c.textMuted }]}>Recorded</Text>
        </View>
        {ORDER.map((s) => (
          <View key={s} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: tone(c, s).mark }]} />
            <Text style={[styles.keyText, { color: c.textMuted }]}>{tableStatusLabel[s]}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Dates of the month: a record tints the date, one dot shows its most pressing status; today is filled. */
function MonthGrid({
  start, events, now, onDay, selected,
}: { start: number; events: PossibleEvent[]; now: number; onDay: (ts: number) => void; selected: number | null }) {
  const c = useTheme();
  const counts = useMemo(() => {
    const m = new Map<string, Record<TableStatus, number>>();
    for (const e of events) {
      const k = dayKey(e.timestamp);
      const day = m.get(k) ?? { needs_review: 0, reviewed: 0, canceled: 0 };
      day[tableStatus(e)] += 1;
      m.set(k, day);
    }
    return m;
  }, [events]);
  const d0 = new Date(start);
  const [y, mo] = [d0.getFullYear(), d0.getMonth()];
  const cells: (number | null)[] = [
    ...Array<null>(d0.getDay()).fill(null),
    ...Array.from({ length: new Date(y, mo + 1, 0).getDate() }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const today = dayKey(now);

  return (
    <View>
      <View style={styles.row}>
        {LETTERS.map((w, i) => (
          <Text key={i} style={[styles.letter, { color: c.textMuted }]} importantForAccessibility="no">{w}</Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.row}>
          {week.map((d, i) => {
            if (d === null) return <View key={i} style={styles.cell} />;
            const ts = new Date(y, mo, d).getTime();
            const day = counts.get(dayKey(ts));
            const isToday = dayKey(ts) === today;
            const isSel = selected === ts;
            const top = day ? ORDER.find((s) => day[s]) : undefined; // ORDER runs most to least pressing
            const what = day ? ORDER.filter((s) => day[s]).map((s) => `${day[s]} ${tableStatusLabel[s].toLowerCase()}`).join(', ') : 'no records';
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`${LONG_MONTHS[mo]} ${d}${isToday ? ', today' : ''}, ${what}`}
                accessibilityState={{ selected: isSel }}
                onPress={() => onDay(ts)}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.num,
                    day && { backgroundColor: c.tint },
                    isToday && { backgroundColor: c.primaryFill },
                    isSel && { borderWidth: 2, borderColor: c.primary },
                  ]}
                >
                  <Text style={[styles.numText, { color: isToday ? c.onPrimary : day ? c.text : c.textMuted, fontWeight: day || isToday ? '700' : '500' }]}>
                    {d}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {top ? <View style={[styles.dot, { backgroundColor: tone(c, top).mark }]} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const WEEK_AXIS = 24;
const ZOOM = { min: 10, max: 48, step: 8 }; // points per hour in the week view

/** Pinch on the week grid: hour height follows the change in distance between two fingers. */
/** Pinch on the week grid: hour height follows the change in distance between two fingers. `set` is a state setter. */
function usePinch(set: React.Dispatch<React.SetStateAction<number>>) {
  const [handlers] = useState(() => {
    const base = { dist: 0, value: 0 };
    const dist = (t: readonly { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
    return PanResponder.create({
      onStartShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
      onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
      onPanResponderMove: (e) => {
        const t = e.nativeEvent.touches;
        if (t.length !== 2) return;
        const d = dist(t);
        set((v) => {
          if (!base.dist) Object.assign(base, { dist: d, value: v });
          return Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, base.value * (d / base.dist))));
        });
      },
      onPanResponderRelease: () => {
        base.dist = 0;
      },
      onPanResponderTerminate: () => {
        base.dist = 0;
      },
    }).panHandlers;
  });
  return handlers;
}

/** Seven columns on a 24-hour axis; each record is a tappable mark at its time of day. Pinch or −/+ to zoom. */
function WeekGrid({
  start, events, now, onDay, selected, onOpen,
}: { start: number; events: PossibleEvent[]; now: number; onDay: (ts: number) => void; selected: number | null; onOpen: (id: string) => void }) {
  const c = useTheme();
  const [WEEK_HOUR, setHour] = useState(20);
  const pinch = usePinch(setHour);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const today = dayKey(now);
  const said = events
    .map((e) => `${WEEKDAYS[new Date(e.timestamp).getDay()]} ${formatTime(e.timestamp)}, ${tableStatusLabel[tableStatus(e)].toLowerCase()}`)
    .join('; ');

  return (
    <View>
      <View style={styles.row}>
        <View style={{ width: WEEK_AXIS }} />
        {days.map((ts) => {
          const d = new Date(ts);
          const isToday = dayKey(ts) === today;
          return (
            <Pressable
              key={ts}
              accessibilityRole="button"
              accessibilityLabel={`${LONG_WEEKDAYS[d.getDay()]}, ${LONG_MONTHS[d.getMonth()]} ${d.getDate()}`}
              accessibilityState={{ selected: selected === ts }}
              onPress={() => onDay(ts)}
              style={styles.weekHead}
            >
              <Text style={[styles.letter, { color: c.textMuted }]}>{LETTERS[d.getDay()]}</Text>
              <View style={[styles.num, isToday && { backgroundColor: c.primaryFill }, selected === ts && { borderWidth: 2, borderColor: c.primary }]}>
                <Text style={[styles.numText, { color: isToday ? c.onPrimary : c.text, fontWeight: '700' }]}>{d.getDate()}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.zoomRow}>
        <Text style={[styles.keyText, { color: c.textMuted, flex: 1 }]} accessibilityLabel={said ? `Records this week: ${said}` : 'No records this week'}>
          Tap an event to open it. Pinch to zoom.
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={WEEK_HOUR <= ZOOM.min} onPress={() => setHour(Math.max(ZOOM.min, WEEK_HOUR - ZOOM.step))} style={[styles.zoomBtn, { backgroundColor: c.inset, opacity: WEEK_HOUR <= ZOOM.min ? 0.4 : 1 }]}>
          <Minus size={16} color={c.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={WEEK_HOUR >= ZOOM.max} onPress={() => setHour(Math.min(ZOOM.max, WEEK_HOUR + ZOOM.step))} style={[styles.zoomBtn, { backgroundColor: c.inset, opacity: WEEK_HOUR >= ZOOM.max ? 0.4 : 1 }]}>
          <Plus size={16} color={c.text} />
        </Pressable>
      </View>
      <View {...pinch} style={[styles.row, { height: 24 * WEEK_HOUR }]}>
        <View style={{ width: WEEK_AXIS }}>
          {(WEEK_HOUR >= 28 ? [0, 3, 6, 9, 12, 15, 18, 21] : [0, 6, 12, 18]).map((h) => (
            <Text key={h} style={[styles.axis, { top: h * WEEK_HOUR - 6, color: c.textMuted }]}>{hourLabel(h, true)}</Text>
          ))}
        </View>
        <View style={[styles.grid, { borderColor: c.divider }]}>
          {(WEEK_HOUR >= 28 ? [3, 6, 9, 12, 15, 18, 21] : [6, 12, 18]).map((h) => (
            <View key={h} style={[styles.line, { top: h * WEEK_HOUR, backgroundColor: c.divider }]} />
          ))}
          {days.map((ts, i) => (
            <View key={ts} style={[styles.column, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.divider }]}>
              {events
                .filter((e) => e.timestamp >= ts && e.timestamp < addDays(ts, 1))
                .map((e) => {
                  // A block like the day view's: time and status on the event's colour, the whole block opens it.
                  const blockH = WEEK_HOUR >= 28 ? 40 : 30;
                  const top = Math.min(Math.max((minuteOfDay(e.timestamp) / DAY_MIN) * 24 * WEEK_HOUR, 0), 24 * WEEK_HOUR - blockH);
                  const st = tableStatus(e);
                  const t = tone(c, st);
                  return (
                    <Pressable
                      key={e.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${EVENT_LABEL}, ${WEEKDAYS[new Date(e.timestamp).getDay()]} ${formatTime(e.timestamp)}, ${tableStatusLabel[st]}`}
                      onPress={() => onOpen(e.id)}
                      style={({ pressed }) => [styles.weekBlock, { top, height: blockH, backgroundColor: t.bg, borderLeftColor: t.mark, opacity: pressed ? 0.7 : 1 }]}
                    >
                      <Text style={[styles.weekBlockTime, { color: c.text }]} numberOfLines={1}>{shortTime(e.timestamp)}</Text>
                      {WEEK_HOUR >= 28 ? <Text style={[styles.weekBlockStatus, { color: t.fg }]} numberOfLines={1}>{SHORT_STATUS[st]}</Text> : null}
                    </Pressable>
                  );
                })}
              {dayKey(ts) === today ? <NowLine top={(minuteOfDay(now) / DAY_MIN) * 24 * WEEK_HOUR} /> : null}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const DAY_HOUR = 20; // points per hour in the day view
const DAY_AXIS = 44;
const BLOCK_H = TOUCH;

/** The day by hour, with a block per record that opens it. Records close in time sit side by side. */
function DayGrid({ start, events, now, onOpen }: { start: number; events: PossibleEvent[]; now: number; onOpen: (id: string) => void }) {
  const c = useTheme();
  const height = 24 * DAY_HOUR;
  // Greedy lanes: a block takes the first lane whose last block has ended.
  const placed = useMemo(() => {
    const ends: number[] = [];
    return [...events]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((e) => {
        const top = Math.min((minuteOfDay(e.timestamp) / DAY_MIN) * height, height - BLOCK_H);
        let lane = ends.findIndex((end) => end <= top);
        if (lane < 0) lane = ends.length;
        ends[lane] = top + BLOCK_H;
        return { e, top, lane };
      });
  }, [events, height]);
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));

  return (
    <View style={[styles.row, { height, marginTop: space.sm }]}>
      <View style={{ width: DAY_AXIS }}>
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
          <Text key={h} style={[styles.axis, { top: h * DAY_HOUR - 6, color: c.textMuted }]}>{hourLabel(h)}</Text>
        ))}
      </View>
      <View style={[styles.grid, { borderColor: c.divider }]}>
        {[3, 6, 9, 12, 15, 18, 21].map((h) => (
          <View key={h} style={[styles.line, { top: h * DAY_HOUR, backgroundColor: c.divider }]} />
        ))}
        {placed.map(({ e, top, lane }) => {
          const s = tableStatus(e);
          const t = tone(c, s);
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={`${EVENT_LABEL}, ${formatTime(e.timestamp)}, ${tableStatusLabel[s]}`}
              onPress={() => onOpen(e.id)}
              style={[
                styles.block,
                { top, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%`, backgroundColor: t.bg },
              ]}
            >
              <Text style={[styles.blockText, { color: c.text }]} numberOfLines={1}>
                {formatTime(e.timestamp)} · {EVENT_LABEL}
              </Text>
              {lanes === 1 ? <Text style={[styles.blockStatus, { color: t.fg }]}>{tableStatusLabel[s]}</Text> : null}
            </Pressable>
          );
        })}
        {startOfDay(now) === start ? <NowLine top={(minuteOfDay(now) / DAY_MIN) * height} /> : null}
      </View>
    </View>
  );
}

/** Current time, across today's column. */
function NowLine({ top }: { top: number }) {
  const c = useTheme();
  return <View style={[styles.now, { top, backgroundColor: c.primaryFill }]} />;
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: space.sm, gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs, paddingLeft: space.sm },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  titleHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: TOUCH },
  zoomRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginVertical: space.xs },
  zoomBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pickYear: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg },
  pickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pickMonth: { width: '31%', flexGrow: 1, minHeight: TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  todayHit: { height: TOUCH, justifyContent: 'center' },
  today: { height: 32, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  todayText: { fontSize: 13, fontWeight: '600' },
  nav: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingVertical: space.xs },
  cell: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  num: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  weekHead: { flex: 1, alignItems: 'center', minHeight: TOUCH, paddingBottom: space.xs },
  axis: { position: 'absolute', right: 6, fontSize: 10, fontVariant: ['tabular-nums'] },
  grid: { flex: 1, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  column: { flex: 1 },
  mark: { position: 'absolute', left: 3, right: 3, height: 10, borderRadius: 5 },
  weekBlock: { position: 'absolute', left: 2, right: 2, borderRadius: 6, borderLeftWidth: 3, paddingHorizontal: 3, justifyContent: 'center' },
  weekBlockTime: { fontSize: 10, fontWeight: '700' },
  weekBlockStatus: { fontSize: 9, fontWeight: '600' },
  block: {
    position: 'absolute', height: BLOCK_H, borderRadius: radius.sm, paddingHorizontal: space.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm,
  },
  blockText: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  blockStatus: { fontSize: 12, fontWeight: '700' },
  now: { position: 'absolute', left: 0, right: 0, height: 2, pointerEvents: 'none' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md, paddingTop: space.sm, paddingBottom: space.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  keyText: { fontSize: 12 },
});

/** Jump to any month and year without stepping with the arrows. */
function MonthPicker({ visible, at, onClose, onPick }: { visible: boolean; at: number; onClose: () => void; onPick: (ts: number) => void }) {
  const c = useTheme();
  const d = new Date(at);
  const [year, setYear] = useState(d.getFullYear());
  const [shownFor, setShownFor] = useState(visible);
  if (visible !== shownFor) {
    setShownFor(visible);
    if (visible) setYear(d.getFullYear());
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Go to month">
      <View style={styles.pickYear}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous year" onPress={() => setYear(year - 1)} style={[styles.zoomBtn, { backgroundColor: c.inset, width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2 }]}>
          <ChevronLeft size={20} color={c.text} />
        </Pressable>
        <Text style={[styles.title, { color: c.text, fontSize: 22 }]} accessibilityRole="header">{year}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next year" onPress={() => setYear(year + 1)} style={[styles.zoomBtn, { backgroundColor: c.inset, width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2 }]}>
          <ChevronRight size={20} color={c.text} />
        </Pressable>
      </View>
      <View style={styles.pickGrid}>
        {MONTHS.map((m, i) => {
          const current = year === d.getFullYear() && i === d.getMonth();
          return (
            <Pressable key={m} accessibilityRole="button" accessibilityLabel={`${LONG_MONTHS[i]} ${year}`} accessibilityState={{ selected: current }}
              onPress={() => onPick(new Date(year, i, 1).getTime())}
              style={({ pressed }) => [styles.pickMonth, { backgroundColor: current ? c.primaryFill : pressed ? c.highlight : c.inset }]}>
              <Text style={{ color: current ? c.onPrimary : c.text, fontWeight: '600', fontSize: 15 }}>{m}</Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
