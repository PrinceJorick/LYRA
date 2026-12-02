import { Stack } from 'expo-router';
import { enableFreeze } from 'react-native-screens';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppBackdrop } from '../components/common/AppBackdrop';
import { LyraLoadingScreen } from '../components/common/LyraLoadingScreen';
import { ThemeTransitionProvider } from '../components/common/ThemeTransition';
import { AppProvider } from '../state/AppState';
import { useTheme } from '../theme/useTheme';

// Pages that are not visible stop re-rendering (theme blend, live data). Must run before any screen mounts.
enableFreeze(true);

// Every page draws its own top bar (see Screen in components/ui.tsx), so the native header is off.
function Navigator() {
  const c = useTheme();
  return (
    <>
      <StatusBar style={c.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          freezeOnBlur: true,
          contentStyle: { backgroundColor: c.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="pairing" />
        <Stack.Screen name="device" />
        <Stack.Screen name="event/[id]" />
        <Stack.Screen name="observation/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="summary/[id]" />
        <Stack.Screen name="context-log" options={{ presentation: 'modal' }} />
        <Stack.Screen name="caregiver" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings" />
        <Stack.Screen name="about" />
        <Stack.Screen name="cloud" />
        <Stack.Screen name="background" />
        {/* No back gesture: the alert is ended with the explicit Cancel Alert button. */}
        <Stack.Screen name="alert" options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  // The loader covers the app until its intro sequence finishes; the app itself mounts underneath.
  const [booted, setBooted] = useState(false);
  const onDone = useCallback(() => setBooted(true), []);
  return (
    <SafeAreaProvider>
      <AppProvider>
        <ThemeTransitionProvider>
          <AppBackdrop />
          <Navigator />
          {!booted && <LyraLoadingScreen onDone={onDone} />}
      </ThemeTransitionProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
