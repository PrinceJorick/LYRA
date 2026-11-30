import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

/** Flat canvas behind every screen. No decorative shapes: glass surfaces need nothing more to blur. */
export function AppBackdrop() {
  const c = useTheme();
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]} pointerEvents="none" />;
}
