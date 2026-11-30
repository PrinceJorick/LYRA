import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Style for the animated wrapper (e.g. flex: 1 when the button sits in a row). */
  wrapperStyle?: StyleProp<ViewStyle>;
  haptic?: boolean;
};

/** Pressable with the spec press feedback: scale to 0.975 on press-in, light haptic, spring back. */
export function PressScale({ style, wrapperStyle, haptic = true, onPressIn, onPressOut, ...rest }: Props) {
  const [pressed, setPressed] = useState(false);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(pressed ? 0.975 : 1, { duration: pressed ? 90 : 160 }) }],
  }));
  return (
    <Animated.View style={[anim, wrapperStyle]}>
      <Pressable
        {...rest}
        style={style}
        onPressIn={(e) => {
          setPressed(true);
          if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          setPressed(false);
          onPressOut?.(e);
        }}
      />
    </Animated.View>
  );
}
