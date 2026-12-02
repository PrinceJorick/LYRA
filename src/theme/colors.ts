// LYRA design tokens. Neutral greys carry the interface; one violet marks actions and selection.
// Light: white cards on a soft grey canvas. Dark: near-black zinc. Status and trace colours keep their meaning.
// Text-use values are tuned for WCAG AA on the surface they sit on.
import type { ThemeMode } from '../types';

export interface Palette {
  primary: string; // violet for links, icons and selected text; text-safe on surface and tint
  primaryFill: string; // solid violet behind white text: primary buttons, toggles, the selected day
  primaryDeep: string; // wordmark on light surfaces
  tint: string; // faint violet behind selected chips and small badges
  background: string; // canvas
  surface: string; // cards, inputs, tiles
  raised: string; // the selected segment, sitting on its track
  inset: string; // tracks, wells and neutral buttons
  highlight: string; // pressed rows and the active tab
  text: string;
  textMuted: string;
  divider: string;
  onPrimary: string; // text and icons on primaryFill
  /** sEMG trace and its readouts. */
  emg: string;
  /** Motion (IMU) trace. Complements emg. */
  motion: string;
  /** Heart-rate trace (hospital ECG in the replay). Text-safe on the surface. */
  heart: string;
  /** Seizure-pattern colour coding. Text-safe on the surface and on the needs-review tint. */
  patternTonicClonic: string;
  patternTonic: string;
  patternClonic: string;
  patternAdl: string;
  success: string;
  successText: string;
  successBg: string;
  warning: string;
  warningText: string;
  warningBg: string;
  danger: string;
  dangerBg: string; // soft fill behind danger text (destructive buttons)
  glass: string; // tint over the tab bar blur
  glassBorder: string; // edge of the tab bar
  shadow: string; // the few shadows: tab bar, menus, the selected segment
  podPatch: string; // adhesive patch behind the pod drawing
  isDark: boolean;
}

export const LIGHT: Palette = {
  primary: '#6E56CF',
  primaryFill: '#6E56CF',
  primaryDeep: '#4A2F9E',
  tint: '#F3F1FC',
  background: '#F7F7F8',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  inset: '#F1F1F3',
  highlight: 'rgba(24,24,27,0.06)',
  text: '#18181B',
  textMuted: '#63636D',
  divider: '#E4E4E7',
  onPrimary: '#FFFFFF',
  emg: '#0B7C75',
  motion: '#C2415C',
  heart: '#6E56CF',
  patternTonicClonic: '#B42318',
  patternTonic: '#8C5F00',
  patternClonic: '#1D5FBF',
  patternAdl: '#63636D',
  success: '#2E8B6A',
  successText: '#1D6B51',
  successBg: '#E6F3EE',
  warning: '#D9622B',
  warningText: '#9A3B12',
  warningBg: '#FCEBDD',
  danger: '#B42318',
  dangerBg: '#FDECEC',
  glass: 'rgba(255,255,255,0.62)',
  glassBorder: 'rgba(24,24,27,0.08)',
  shadow: 'rgba(16,16,20,0.08)',
  podPatch: '#EFE8DC',
  isDark: false,
};

export const DARK: Palette = {
  primary: '#BAA7FF', // lighter than the fill: #6E56CF is too dark to read as text on these surfaces
  primaryFill: '#6E56CF',
  primaryDeep: '#E2DDFE',
  tint: 'rgba(186,167,255,0.12)',
  background: '#09090B',
  surface: '#131316',
  raised: '#2A2A30',
  inset: '#1C1C20',
  highlight: 'rgba(255,255,255,0.07)',
  text: '#F4F4F5',
  textMuted: '#A1A1AA',
  divider: '#27272A',
  onPrimary: '#FFFFFF',
  emg: '#5EEAD4',
  motion: '#FF8FB1',
  heart: '#BAA7FF',
  patternTonicClonic: '#FF8A80',
  patternTonic: '#F5C866',
  patternClonic: '#8AB8FF',
  patternAdl: '#A1A1AA',
  success: '#4ADE80',
  successText: '#99F6E4',
  successBg: 'rgba(94,234,212,0.12)',
  warning: '#FF9F6B',
  warningText: '#FFC7A6',
  warningBg: 'rgba(255,159,107,0.14)',
  danger: '#FCA5A5',
  dangerBg: 'rgba(252,165,165,0.14)',
  glass: 'rgba(19,19,22,0.62)',
  glassBorder: 'rgba(255,255,255,0.08)',
  shadow: 'rgba(0,0,0,0.45)',
  podPatch: '#2C2A2E',
  isDark: true,
};

/** Soft shadow for floating surfaces (CSS box-shadow: iOS, Android 9+ and web). */
export const lift = (c: Palette, y = 6, blur = 20) => `0px ${y}px ${blur}px ${c.shadow}`;

export type Scheme = 'light' | 'dark' | null | undefined;

/** Palette for the chosen mode. `system` follows the phone's appearance. */
export function resolvePalette(mode: ThemeMode, system: Scheme): Palette {
  const dark = mode === 'dark' || (mode === 'system' && system === 'dark');
  return dark ? DARK : LIGHT;
}

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };
/** Minimum touch target (points). */
export const TOUCH = 44;
