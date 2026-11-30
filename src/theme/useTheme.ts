import { createContext, useContext, useMemo } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import type { Palette } from './colors';

/** Current palette. Provided by ThemeTransitionProvider, which blends it while the theme changes. */
export const PaletteContext = createContext<Palette | null>(null);

export function useTheme(): Palette {
  const v = useContext(PaletteContext);
  if (!v) throw new Error('useTheme must be used inside ThemeTransitionProvider');
  return v;
}

/** Memoised themed stylesheet: `const s = useStyles((c) => ({ box: { backgroundColor: c.surface } }))`. */
export function useStyles<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(factory: (c: Palette) => T): T {
  const c = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- factory is a stable module-level function
  return useMemo(() => StyleSheet.create(factory(c)), [c]);
}
