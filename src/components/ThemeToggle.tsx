import { Moon, Sun } from 'lucide-react-native';
import React from 'react';
import { useThemeTransition } from './common/ThemeTransition';
import { useTheme } from '../theme/useTheme';
import { IconButton } from './ui';

/** Sun/Moon switch on Home. Sets an explicit Light or Dark choice, saved on this phone. */
export function ThemeToggle() {
  const c = useTheme();
  const { switchTheme } = useThemeTransition();
  const toLight = c.isDark;
  return (
    <IconButton
      label={toLight ? 'Switch to light theme' : 'Switch to dark theme'}
      onPress={() => switchTheme(toLight ? 'light' : 'dark')}
    >
      {toLight ? <Sun size={20} color={c.primary} /> : <Moon size={20} color={c.primary} />}
    </IconButton>
  );
}
