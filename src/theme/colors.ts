// LYRA design tokens. Light: soft violet on a neutral canvas. Dark: true black with a lighter violet
// and a sky-blue accent. Text-use variants are tuned for WCAG AA on their own surface.
import type { ThemeMode } from '../types';

export interface Palette {
  primary: string;
  primaryDeep: string;
  secondary: string;
  tint: string; // selected chips, soft fills
  background: string; // canvas
  surface: string; // solid surface (inputs, tiles)
  inset: string; // tracks and wells inside cards
  text: string;
  textMuted: string;
  divider: string;
  onPrimary: string; // text and icons placed on `primary`
  /** sEMG trace and its readouts. */
  emg: string;
  /** Motion (IMU) trace. Complements emg. */
  motion: string;
  /** Secondary buttons and soft actions. Complements the violet primary. */
  accent: string;
  accentText: string; // text on `accent`
  accentTint: string; // soft fill behind accent-ink text
  accentInk: string; // accent-coloured text on light backgrounds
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
  glass: string; // translucent card fill
  glassBorder: string;
  glassLuminous: string; // brighter glass border for elevated surfaces
  purpleGradStart: string; // featured card gradient start
  purpleGradMid: string; // featured card gradient middle
  purpleGradEnd: string; // featured card gradient end
  lavenderSurface: string; // soft secondary card background
  isDark: boolean;
}

export const LIGHT: Palette = {
  primary: '#5F3DC4',
  primaryDeep: '#4A2F9E',
  secondary: '#2B7AB0',
  tint: '#EFEBF9',
  background: '#F6F7F9',
  surface: '#FFFFFF',
  inset: '#EEF0F4',
  text: '#1A1D24',
  textMuted: '#5F6673',
  divider: '#E3E6EC',
  onPrimary: '#FFFFFF',
  emg: '#0B7C75',
  motion: '#C2415C',
  accent: '#F2C14E',
  accentText: '#3B2A00',
  accentTint: '#FBF1D6',
  accentInk: '#7A5600',
  patternTonicClonic: '#B42318',
  patternTonic: '#8C5F00',
  patternClonic: '#1D5FBF',
  patternAdl: '#5F6673',
  success: '#2E8B6A',
  successText: '#1D6B51',
  successBg: '#E6F3EE',
  warning: '#D9622B',
  warningText: '#9A3B12',
  warningBg: '#FCEBDD',
  danger: '#B42318',
  dangerBg: '#FDECEC',
  glass: 'rgba(255,255,255,0.82)',
  glassBorder: 'rgba(26,29,36,0.08)',
  glassLuminous: 'rgba(26,29,36,0.12)',
  purpleGradStart: '#B69AEF',
  purpleGradMid: '#8754DE',
  purpleGradEnd: '#6734C5',
  lavenderSurface: '#F4F0FC',
  isDark: false,
};

export const DARK: Palette = {
  primary: '#B9A6FF', // lighter violet
  primaryDeep: '#DCD2FF',
  secondary: '#7DD3FC', // sky blue
  tint: 'rgba(185,166,255,0.14)',
  background: '#000000',
  surface: '#111015',
  inset: '#1A1820',
  text: '#F4F3F8',
  textMuted: '#A7A3B5',
  divider: '#26242E',
  onPrimary: '#0B0A10',
  emg: '#5EEAD4',
  motion: '#FF8FB1',
  accent: '#F5C866',
  accentText: '#1C1400',
  accentTint: 'rgba(245,200,102,0.14)',
  accentInk: '#F5C866',
  patternTonicClonic: '#FF8A80',
  patternTonic: '#F5C866',
  patternClonic: '#8AB8FF',
  patternAdl: '#A7A3B5',
  success: '#4ADE80',
  successText: '#99F6E4',
  successBg: 'rgba(94,234,212,0.12)',
  warning: '#FF9F6B',
  warningText: '#FFC7A6',
  warningBg: 'rgba(255,159,107,0.14)',
  danger: '#FCA5A5',
  dangerBg: 'rgba(252,165,165,0.14)',
  glass: 'rgba(255,255,255,0.06)',
  glassBorder: 'rgba(255,255,255,0.09)',
  glassLuminous: 'rgba(255,255,255,0.14)',
  purpleGradStart: '#8B5CF6',
  purpleGradMid: '#A78BFA',
  purpleGradEnd: '#7C3AED',
  lavenderSurface: '#2A2145',
  isDark: true,
};

export type Scheme = 'light' | 'dark' | null | undefined;

/** Palette for the chosen mode. `system` follows the phone's appearance. */
export function resolvePalette(mode: ThemeMode, system: Scheme): Palette {
  const dark = mode === 'dark' || (mode === 'system' && system === 'dark');
  return dark ? DARK : LIGHT;
}

type RGBA = [number, number, number, number];

function parse(color: string): RGBA | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(color);
  if (rgba) {
    const p = rgba[1].split(',').map((s) => parseFloat(s));
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  return null;
}

/** Linear blend of two colours (hex or rgba). Unparseable values switch at the midpoint. */
export function mixColor(a: string, b: string, t: number): string {
  const A = parse(a);
  const B = parse(b);
  if (!A || !B) return t < 0.5 ? a : b;
  const [r, g, bl, al] = A.map((v, i) => v + (B[i] - v) * t);
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(bl)},${al.toFixed(3)})`;
}

/** Blend two palettes key by key. Used for the light/dark colour transition. */
export function mixPalette(from: Palette, to: Palette, t: number): Palette {
  const out = { ...from } as Record<string, string | boolean>;
  for (const key of Object.keys(from) as (keyof Palette)[]) {
    const a = from[key];
    const b = to[key];
    out[key] = typeof a === 'string' && typeof b === 'string' ? mixColor(a, b, t) : t < 0.5 ? a : b;
  }
  return out as unknown as Palette;
}

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };
/** Minimum touch target (points). */
export const TOUCH = 44;

/** Shadow utilities for elevated components. */
export const shadowSoft = {
  light: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  dark: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
};

export const shadowMedium = {
  light: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  dark: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
};

/** Purple gradient for featured cards. Returns colors array for LinearGradient. */
export function getPurpleGradient(c: Palette): string[] {
  return [c.purpleGradStart, c.purpleGradMid, c.purpleGradEnd];
}

/** Get shadow props for a surface based on theme. */
export function getShadowSoft(c: Palette) {
  return c.isDark ? shadowSoft.dark : shadowSoft.light;
}

/** Get shadow props for elevated components. */
export function getShadowMedium(c: Palette) {
  return c.isDark ? shadowMedium.dark : shadowMedium.light;
}
