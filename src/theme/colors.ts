// LYRA design tokens. Light: airy white and lavender surfaces. Dark: obsidian and plum surfaces.
// Violet is the brand; emerald, amber and the trace colours keep their meaning in both themes.
// Text-use values are tuned for WCAG AA on the surface they sit on.
import type { ThemeMode } from '../types';

export interface Palette {
  primary: string; // brand violet for icons, links and selected text; text-safe on surface and tint
  primaryDeep: string; // wordmark on light surfaces
  tint: string; // lavender: selected chips, secondary buttons, soft fills
  background: string; // canvas
  surface: string; // cards, inputs, tiles
  inset: string; // tracks and wells inside cards
  text: string;
  textMuted: string;
  divider: string;
  onPrimary: string; // text and icons on the brand and featured gradients
  onPrimaryMuted: string; // secondary text on those gradients
  onPrimaryFill: string; // frosted controls (badges, tracks) on those gradients
  /** Featured-card gradient. White text passes 4.5:1 on every stop. */
  featureStart: string;
  featureMid: string;
  featureEnd: string;
  /** sEMG trace and its readouts. */
  emg: string;
  /** Motion (IMU) trace. Complements emg. */
  motion: string;
  /** Seizure-pattern colour coding. Text-safe on the surface and on the needs-review tint. */
  patternTonicClonic: string;
  patternTonic: string;
  patternClonic: string;
  patternAdl: string;
  success: string;
  successText: string;
  successBg: string;
  /** Status colours that read on the featured gradient. */
  successOnBrand: string;
  warningOnBrand: string;
  warning: string;
  warningText: string;
  warningBg: string;
  danger: string;
  dangerBg: string; // soft fill behind danger text (destructive buttons)
  glass: string; // translucent fill of the floating tab bar and top-bar buttons
  glassBorder: string; // hairline edge of cards and glass
  shadow: string; // ambient shadow
  glow: string; // coloured shadow under brand-gradient controls
  isDark: boolean;
}

export const LIGHT: Palette = {
  primary: '#7138D9',
  primaryDeep: '#51239B',
  tint: '#EDE5FF',
  background: '#F6F5FA',
  surface: '#FFFFFF',
  inset: '#F4F0FC',
  text: '#181524',
  textMuted: '#6E6A7C',
  divider: '#E6E0F0',
  onPrimary: '#FFFFFF',
  onPrimaryMuted: 'rgba(255,255,255,0.88)',
  onPrimaryFill: 'rgba(255,255,255,0.14)',
  featureStart: '#7341D4',
  featureMid: '#5A2BBF',
  featureEnd: '#3F1F8C',
  emg: '#0B7C75',
  motion: '#C2415C',
  patternTonicClonic: '#B42318',
  patternTonic: '#8C5F00',
  patternClonic: '#1D5FBF',
  patternAdl: '#6E6A7C',
  success: '#2E8B6A',
  successText: '#1D6B51',
  successBg: '#E6F3EE',
  successOnBrand: '#6EE7B7',
  warningOnBrand: '#FCD34D',
  warning: '#D9622B',
  warningText: '#9A3B12',
  warningBg: '#FCEBDD',
  danger: '#B42318',
  dangerBg: '#FDECEC',
  glass: 'rgba(255,255,255,0.92)',
  glassBorder: 'rgba(113,56,217,0.12)',
  shadow: 'rgba(46,24,96,0.10)',
  glow: 'rgba(85,36,197,0.30)',
  isDark: false,
};

export const DARK: Palette = {
  primary: '#A78BFA', // #8B5CF6 fails 4.5:1 as text on the plum cards; it lives in the gradients instead
  primaryDeep: '#C4B5FD',
  tint: '#2A2145',
  background: '#0B0912',
  surface: '#181426',
  inset: '#221C35',
  text: '#F6F5FA',
  textMuted: '#A69EC0',
  divider: '#2C2541',
  onPrimary: '#FFFFFF',
  onPrimaryMuted: 'rgba(255,255,255,0.88)',
  onPrimaryFill: 'rgba(255,255,255,0.14)',
  featureStart: '#6B3BCB',
  featureMid: '#4E26A8',
  featureEnd: '#2F1870',
  emg: '#5EEAD4',
  motion: '#FF8FB1',
  patternTonicClonic: '#FF8A80',
  patternTonic: '#F5C866',
  patternClonic: '#8AB8FF',
  patternAdl: '#A69EC0',
  success: '#4ADE80',
  successText: '#99F6E4',
  successBg: 'rgba(94,234,212,0.12)',
  successOnBrand: '#6EE7B7',
  warningOnBrand: '#FCD34D',
  warning: '#FF9F6B',
  warningText: '#FFC7A6',
  warningBg: 'rgba(255,159,107,0.14)',
  danger: '#FCA5A5',
  dangerBg: 'rgba(252,165,165,0.14)',
  glass: 'rgba(34,28,53,0.88)',
  glassBorder: 'rgba(167,139,250,0.16)',
  shadow: 'rgba(0,0,0,0.50)',
  glow: 'rgba(139,92,246,0.32)',
  isDark: true,
};

/**
 * Brand gradient for primary actions and the selected segment, drawn on the diagonal. Text on the
 * centre line sits on the middle of the ramp, where white passes 4.5:1; the light end alone does not.
 */
export const BRAND = ['#9565EA', '#5524C5'] as const;

/** Ambient shadow for cards and floating surfaces (CSS box-shadow: iOS, Android 9+ and web). */
export const lift = (c: Palette, y = 6, blur = 20) => `0px ${y}px ${blur}px ${c.shadow}`;
/** Violet glow under brand-gradient controls and featured cards. */
export const brandGlow = (c: Palette, y = 8, blur = 22) => `0px ${y}px ${blur}px ${c.glow}`;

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
