import React from 'react';
import type { ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

/** Staggered entrance: each item fades up with a 40 ms step and a gentle spring settle. */
export function Enter({ index = 0, children, style }: { index?: number; children: React.ReactNode; style?: ViewStyle }) {
  return (
    <Animated.View entering={FadeInDown.delay(index * 40).duration(420).springify().damping(18)} style={style}>
      {children}
    </Animated.View>
  );
}
