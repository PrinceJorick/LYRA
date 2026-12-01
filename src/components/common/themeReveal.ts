import type { RefObject } from 'react';
import { captureRef, releaseCapture } from 'react-native-view-shot';

// Native half of the theme reveal: snapshots of the screen before and after the switch (see ThemeTransition).

/** Web only (View Transitions API); native draws the reveal itself from snapshots. */
export const viewTransition: ((update: () => Promise<void>, x: number, y: number, r: number, ms: number) => void) | null = null;

export const capture: ((target: RefObject<unknown>) => Promise<string>) | null = (target) =>
  captureRef(target as Parameters<typeof captureRef>[0], { format: 'jpg', quality: 0.9, result: 'tmpfile' });

export const release = (uri: string) => releaseCapture(uri);
