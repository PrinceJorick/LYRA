import { Check, Sparkles } from 'lucide-react-native';
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing, FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';

/** A value that pulses 0 → 1 → 0 forever, offset by `delay`. */
function usePulse(delay = 0, ms = 520) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: ms, easing: Easing.inOut(Easing.sin) })), -1));
  }, [v, delay, ms]);
  return v;
}

function Dot({ delay }: { delay: number }) {
  const c = useTheme();
  const p = usePulse(delay);
  const style = useAnimatedStyle(() => ({ opacity: 0.3 + p.value * 0.7, transform: [{ translateY: -3 * p.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: c.primary }, style]} />;
}

/**
 * The assistant's thinking: a breathing sparkle and three dots while working, then each step it took.
 * Done steps get a check; the current one shimmers. Collapses to one line once the answer starts.
 */
export function ThinkingPanel({ steps, done, seconds }: { steps: string[]; done: boolean; seconds?: number }) {
  const c = useTheme();
  const breathe = usePulse(0, 900);
  const icon = useAnimatedStyle(() => ({ transform: [{ scale: done ? 1 : 0.9 + breathe.value * 0.2 }], opacity: done ? 0.7 : 0.7 + breathe.value * 0.3 }));
  const shimmer = usePulse(0, 700);
  const current = useAnimatedStyle(() => ({ opacity: 0.55 + shimmer.value * 0.45 }));

  if (done)
    return (
      <Animated.View entering={FadeIn.duration(200)} style={styles.head}>
        <Sparkles size={13} color={c.textMuted} />
        <Text style={[styles.caption, { color: c.textMuted }]}>
          {seconds === undefined ? 'Stopped while thinking' : `Thought for ${seconds.toFixed(1)} s · ${steps.length} steps`}
        </Text>
      </Animated.View>
    );
  return (
    <Animated.View layout={LinearTransition.duration(220)} style={styles.panel} accessibilityLabel={`Thinking: ${steps[steps.length - 1] ?? ''}`}>
      <View style={styles.head}>
        <Animated.View style={icon}>
          <Sparkles size={16} color={c.primary} />
        </Animated.View>
        <Text style={[styles.thinking, { color: c.primary }]}>Thinking</Text>
        <View style={styles.dots}>
          <Dot delay={0} />
          <Dot delay={160} />
          <Dot delay={320} />
        </View>
      </View>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <Animated.View key={s} entering={FadeInDown.duration(260)} style={styles.step}>
            {last ? <View style={[styles.ring, { borderColor: c.primary }]} /> : <Check size={13} color={c.successText} />}
            <Animated.Text style={[styles.stepText, { color: last ? c.text : c.textMuted }, last && current]}>{s}</Animated.Text>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

/** One word that fades and rises in when it first appears. Memoised so earlier words never re-animate. */
const Word = memo(function Word({ text, color, bold }: { text: string; color: string; bold?: boolean }) {
  // A mount-time timing, not a layout `entering` animation: on web those leave words position:absolute.
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [t]);
  const style = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * 4 }] }));
  return (
    <Animated.View style={[styles.wordBox, style]}>
      <Text style={[styles.word, { color }, bold && styles.bold]}>{text}</Text>
    </Animated.View>
  );
});

/** A soft glowing caret at the end of the stream. */
function Caret() {
  const c = useTheme();
  const p = usePulse(0, 450);
  const style = useAnimatedStyle(() => ({ opacity: 0.25 + p.value * 0.75 }));
  return <Animated.View style={[styles.caret, { backgroundColor: c.primary, boxShadow: `0 0 8px ${c.primary}` }, style]} />;
}

/**
 * Reply text laid out word by word, so each new word can animate in on its own. Blank lines keep paragraph
 * spacing; a line ending in ":" is a lead-in and is set in bold.
 */
export function StreamText({ text, streaming }: { text: string; streaming: boolean }) {
  const c = useTheme();
  const lines = text.split('\n');
  return (
    <View accessible accessibilityLabel={text}>
      {lines.map((line, li) => {
        if (!line.trim()) return <View key={li} style={styles.gap} />;
        const bold = line.trimEnd().endsWith(':');
        const words = line.split(' ').filter(Boolean);
        const end = streaming && li === lines.length - 1;
        return (
          <View key={li} style={styles.line}>
            {words.map((w, wi) => (
              <Word key={wi} text={w} color={c.text} bold={bold} />
            ))}
            {end ? <Caret /> : null}
          </View>
        );
      })}
      {streaming && !lines[lines.length - 1].trim() ? <Caret /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  thinking: { fontSize: 14, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 4, marginLeft: 2, paddingTop: 4 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: 2 },
  ring: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5, marginHorizontal: 1 },
  stepText: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 12 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  wordBox: { marginRight: 4.5 },
  word: { fontSize: 16, lineHeight: 24 },
  bold: { fontWeight: '600' },
  gap: { height: 10 },
  caret: { width: 8, height: 16, borderRadius: 3, marginLeft: 1 },
});
