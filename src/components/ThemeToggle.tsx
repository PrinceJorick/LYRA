import { Moon, Sun } from 'lucide-react-native';
import React from 'react';
import { useThemeTransition } from './common/ThemeTransition';
import { useTheme } from '../theme/useTheme';
import { IconButton } from './ui';

/** Sun/Moon switch on Home. Sets an explicit Light or Dark choice, saved on this phone; the new theme spreads from the button. */
export function ThemeToggle() {
  const c = useTheme();
  const { switchTheme } = useThemeTransition();
  const toLight = c.isDark;
  return (
    <IconButton
      label={toLight ? 'Switch to light theme' : 'Switch to dark theme'}
      onPress={(e) => switchTheme(toLight ? 'light' : 'dark', { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
    >
      {toLight ? <Sun size={20} color={c.text} /> : <Moon size={20} color={c.text} />}
    </IconButton>
  );
}
