import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

// Two stadium links in a 34 x 14 box. Connected, they overlap into one closed chain; disconnected, they sit
// apart, so the state reads from shape as well as colour. Connecting draws the chain on once, then it stays still.
const W = 34;
const H = 14;
const LINK_W = 14;
const LINK_H = 8;
const STROKE = 2;
// Perimeter of a stadium: two straight runs plus two half circles of radius LINK_H / 2.
const PERIM = 2 * (LINK_W - LINK_H) + Math.PI * LINK_H;

export function ConnectionLink({ color, connected }: { color: string; connected: boolean }) {
  const draw = useSharedValue(1);
  const wasConnected = useRef(connected);
  useEffect(() => {
    if (wasConnected.current === connected) return;
    wasConnected.current = connected;
    if (connected) {
      draw.value = 0;
      draw.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
    }
  }, [connected, draw]);
  const drawProps = useAnimatedProps(() => ({ strokeDashoffset: PERIM * (1 - draw.value) }));
  const link = {
    y: (H - LINK_H) / 2,
    width: LINK_W,
    height: LINK_H,
    rx: LINK_H / 2,
    stroke: color,
    strokeWidth: STROKE,
    fill: 'none',
    strokeDasharray: [PERIM, PERIM],
  };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no">
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <AnimatedRect {...link} x={connected ? 5 : 1} animatedProps={drawProps} />
        <AnimatedRect {...link} x={connected ? 13 : 19} animatedProps={drawProps} />
      </Svg>
    </View>
  );
}
