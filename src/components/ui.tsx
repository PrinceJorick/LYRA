import { ArrowLeft, Check, ChevronRight, Info, Settings, X } from 'lucide-react-native';
import { router } from 'expo-router';
import React, { createContext, useContext } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressScale } from './motion/PressScale';
import { BRAND, brandGlow, lift, radius, space, TOUCH, type Palette } from '../theme/colors';
import {
  CARD_PAD, CONTENT_MAX, GROUP_GAP, GUTTER, HEADER_ROW, HEADER_TOP, SECTION_GAP, TAB_BAR_GAP, TAB_BAR_H,
} from '../theme/metrics';
import { useStyles, useTheme } from '../theme/useTheme';

/* ---------- Surfaces ---------- */
/** True inside a featured (gradient) card: text, badges and buttons switch to their on-gradient colours. */
const OnBrand = createContext(false);
export const useOnBrand = () => useContext(OnBrand);

/** The brand gradient as a background layer. The parent sets the shape and clips it (overflow: hidden). */
export function BrandFill() {
  return <LinearGradient colors={BRAND} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />;
}

/* ---------- Text ---------- */
type Variant = 'title' | 'h2' | 'h3' | 'body' | 'small' | 'caption';
const sizes: Record<Variant, TextStyle> = {
  title: { fontSize: 28, fontWeight: '700', lineHeight: 34, letterSpacing: -0.4 },
  h2: { fontSize: 20, fontWeight: '700', lineHeight: 26 },
  h3: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  caption: { fontSize: 13, lineHeight: 18 },
};

export function Txt({
  v = 'body', muted, color, style, ...rest
}: React.ComponentProps<typeof Text> & { v?: Variant; muted?: boolean; color?: string }) {
  const c = useTheme();
  const onBrand = useOnBrand();
  const base = onBrand ? (muted ? c.onPrimaryMuted : c.onPrimary) : muted ? c.textMuted : c.text;
  return <Text {...rest} style={[{ color: color ?? base }, sizes[v], style]} />;
}

/* ---------- Top bar ---------- */
/** Glass circle used for every top-bar control (back, close, settings, theme). Hit area 44 pt. */
export function IconButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={[styles.iconBtn, { backgroundColor: c.glass, borderColor: c.glassBorder, boxShadow: lift(c, 3, 10) }]}
    >
      {children}
    </PressScale>
  );
}

export function SettingsButton() {
  const c = useTheme();
  return (
    <IconButton label="Settings" onPress={() => router.push('/settings')}>
      <Settings size={20} color={c.primary} />
    </IconButton>
  );
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/* ---------- Screen ---------- */
/**
 * Page frame. The top bar holds the page title (or `leading`, e.g. the logo) on the same centre line
 * as the top-bar controls. Tab pages set `top` to add Settings; stack pages set `back` or `back="close"`.
 */
export function Screen({
  children, title, leading, back, top, actions, footer, scroll = true, keyboard, contentStyle,
}: {
  children: React.ReactNode;
  title?: string;
  leading?: React.ReactNode;
  /** `true` for pushed pages (arrow), `'close'` for sheets (X). */
  back?: boolean | 'close';
  /** Tab pages: add the Settings button at the top right. */
  top?: boolean;
  /** Extra top-bar controls, placed before the Settings button. */
  actions?: React.ReactNode;
  keyboard?: boolean;
  footer?: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const showHeader = !!(title || leading || back || top || actions);
  const header = showHeader ? (
    <View style={[styles.header, { paddingTop: insets.top + HEADER_TOP, backgroundColor: c.background }]}>
      <View style={styles.headerRow}>
        {back === 'close' ? (
          <IconButton label="Close" onPress={goBack}>
            <X size={20} color={c.primary} />
          </IconButton>
        ) : back ? (
          <IconButton label="Back" onPress={goBack}>
            <ArrowLeft size={20} color={c.primary} />
          </IconButton>
        ) : null}
        <View style={styles.titleSlot}>
          {leading ?? (title ? (
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.pageTitle, { color: c.text }]}>{title}</Text>
          ) : null)}
        </View>
        {actions || top ? (
          <View style={styles.actions}>
            {actions}
            {top ? <SettingsButton /> : null}
          </View>
        ) : null}
      </View>
    </View>
  ) : null;

  const inner = (
    <View style={{ width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', gap: SECTION_GAP }}>{children}</View>
  );
  // Tab pages scroll under the floating tab bar, so their last item can still scroll clear of it.
  const bottom = top ? TAB_BAR_H + Math.max(insets.bottom, TAB_BAR_GAP) + SECTION_GAP : space.xxxl;
  const pad: ViewStyle = { paddingHorizontal: GUTTER, paddingTop: GROUP_GAP, paddingBottom: bottom };
  const content = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[pad, contentStyle]}
    >
      {inner}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, pad, contentStyle]}>{inner}</View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      enabled={!!keyboard}
    >
      {header}
      {content}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + GROUP_GAP, backgroundColor: c.background }]}>
          <View style={styles.column}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/* ---------- Card ---------- */
const cardStyles = (c: Palette) => ({
  card: {
    backgroundColor: c.surface,
    borderColor: c.glassBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: CARD_PAD,
    gap: GROUP_GAP,
    boxShadow: lift(c),
  } as ViewStyle,
  featured: { borderRadius: radius.lg, padding: CARD_PAD, gap: GROUP_GAP, boxShadow: brandGlow(c, 12, 28) } as ViewStyle,
  edge: { ...StyleSheet.absoluteFill, borderRadius: radius.lg, borderWidth: 1, borderColor: c.onPrimaryFill } as ViewStyle,
});

/**
 * Content card. `featured` is the one hero card of a page: violet gradient, white text, glowing edge.
 * The gradient sits in its own clipped layer, so the card itself never clips and its shadow shows.
 */
export function Card({ children, style, featured }: React.ComponentProps<typeof View> & { featured?: boolean }) {
  const c = useTheme();
  const s = useStyles(cardStyles);
  if (!featured) return <View style={[s.card, style]}>{children}</View>;
  return (
    <OnBrand.Provider value>
      <View style={[s.featured, style]}>
        <View pointerEvents="none" style={styles.featureClip}>
          <LinearGradient
            colors={[c.featureStart, c.featureMid, c.featureEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View pointerEvents="none" style={s.edge} />
        {children}
      </View>
    </OnBrand.Provider>
  );
}

/** Empty list state: one centred line in a card. Same wherever a list can be empty. */
export function EmptyCard({ children }: { children: string }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: SECTION_GAP }}>
      <Txt muted accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{children}</Txt>
    </Card>
  );
}

/* ---------- Button ---------- */
type BtnKind = 'primary' | 'secondary' | 'danger';

/**
 * Pill button. Primary: brand gradient with a soft violet glow. Secondary: lavender. Danger: soft red.
 * On a featured card, primary and secondary become a white pill so they stand out from the gradient.
 */
export function Button({
  label, onPress, kind = 'primary', icon, disabled, style, accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  kind?: BtnKind;
  icon?: React.ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const c = useTheme();
  const look = useOnBrand() && kind !== 'danger' ? 'inverse' : kind;
  const p = {
    primary: { bg: undefined, fg: c.onPrimary },
    secondary: { bg: c.tint, fg: c.primary },
    danger: { bg: c.dangerBg, fg: c.danger },
    inverse: { bg: c.onPrimary, fg: c.featureEnd },
  }[look];
  // Layout styles (width, alignSelf, flex) go on the outer wrapper, so the pill really fills its slot.
  // The glow sits on that wrapper too: the pill clips its gradient, and a clipping view would hide its own shadow.
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      wrapperStyle={[styles.btnWrap, look === 'primary' && !disabled && { boxShadow: brandGlow(c) }, style]}
      style={[
        styles.btn,
        { backgroundColor: p.bg, opacity: disabled ? 0.45 : 1 },
        look === 'secondary' && { borderWidth: 1, borderColor: c.glassBorder },
      ]}
    >
      {look === 'primary' ? <BrandFill /> : null}
      {/* Wrapped so the icon stacks above the gradient on web, where a bare svg paints under positioned layers. */}
      {icon ? <View>{icon}</View> : null}
      <Text style={[styles.btnText, { color: p.fg }]}>{label}</Text>
    </PressScale>
  );
}

/* ---------- Chip (filter / multi-select) ---------- */
export function Chip({
  label, selected, onPress, role = 'button',
}: { label: string; selected: boolean; onPress: () => void; role?: 'button' | 'radio' | 'checkbox' }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'button' ? { selected } : { checked: selected }}
      onPress={onPress}
      style={{
        minHeight: TOUCH, paddingHorizontal: space.lg, borderRadius: radius.pill,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        backgroundColor: selected ? c.tint : c.surface,
        borderWidth: 1, borderColor: selected ? c.primary : c.divider,
      }}
    >
      {selected && role !== 'button' ? <Check size={16} color={c.primary} /> : null}
      <Text style={{ color: selected ? c.primary : c.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Badge: always icon/text, never colour alone ---------- */
export type Tone = 'purple' | 'success' | 'warning' | 'neutral';

export function Badge({ label, tone = 'purple', icon }: { label: string; tone?: Tone; icon?: React.ReactNode }) {
  const c = useTheme();
  const t = useOnBrand()
    ? { bg: c.onPrimaryFill, fg: c.onPrimary }
    : {
        purple: { bg: c.tint, fg: c.primary },
        success: { bg: c.successBg, fg: c.successText },
        warning: { bg: c.warningBg, fg: c.warningText },
        neutral: { bg: c.inset, fg: c.textMuted },
      }[tone];
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
        backgroundColor: t.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4,
      }}
    >
      {icon}
      <Text style={{ color: t.fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export const DemoBadge = ({ label = 'Demo' }: { label?: string }) => <Badge label={label} tone="warning" />;

/* ---------- Sections ---------- */
/** Heading line for a section. The Section wrapper supplies the space above and below it. */
export function SectionHeader({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  const c = useTheme();
  return (
    <View style={styles.sectionHead}>
      <Txt v="h2" accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="link"
          hitSlop={8}
          style={{ minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center', alignItems: 'flex-end', paddingLeft: space.md }}
        >
          <Txt v="small" color={c.primary} style={{ fontWeight: '600' }}>{action.label}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Heading plus its items. Space above comes from the page gap (SECTION_GAP); below is GROUP_GAP. */
export function Section({
  title, action, children, style,
}: { title: string; action?: { label: string; onPress: () => void }; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: GROUP_GAP }, style]}>
      <SectionHeader title={title} action={action} />
      {children}
    </View>
  );
}

/** Vertical group with a fixed rhythm, for forms and detail pages. */
export function Stack({ children, gap = space.xl, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

/** Small label above a control (chips, segments, fields). Same style everywhere. */
export function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Txt v="small" style={{ fontWeight: '600' }}>{label}</Txt>
      {children}
    </View>
  );
}

/* ---------- Pressable row with chevron ---------- */
export function NavRow({
  title, subtitle, onPress, left,
}: { title: string; subtitle?: string; onPress: () => void; left?: React.ReactNode }) {
  const c = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs }}
    >
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="h3">{title}</Txt>
        {subtitle ? <Txt v="small" muted>{subtitle}</Txt> : null}
      </View>
      <ChevronRight size={20} color={c.textMuted} />
    </PressScale>
  );
}

export function Divider() {
  const c = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.divider }} />;
}

/* ---------- Notices ---------- */
export function Notice({ children, tone = 'purple' }: { children: React.ReactNode; tone?: 'purple' | 'warning' }) {
  const c = useTheme();
  const bg = tone === 'warning' ? c.warningBg : c.tint;
  const fg = tone === 'warning' ? c.warningText : c.primary;
  return (
    <View accessible style={{ flexDirection: 'row', gap: space.md, backgroundColor: bg, borderRadius: radius.md, padding: space.md }}>
      <Info size={18} color={fg} style={{ marginTop: 2 }} />
      <Txt v="small" style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
}

export const SAFETY_SHORT = 'Experimental research prototype. Not a medical diagnosis.';
export const SAFETY_LONG =
  'Experimental research prototype. Not a diagnostic or treatment device. Not clinically validated; does not replace medical care or emergency services.';

export const SafetyNotice = ({ long }: { long?: boolean }) => <Notice>{long ? SAFETY_LONG : SAFETY_SHORT}</Notice>;

/* ---------- Form field ---------- */
export function Field({
  label, hint, error, ...input
}: TextInputProps & { label: string; hint?: string; error?: string }) {
  const c = useTheme();
  return (
    <Labelled label={label}>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={c.textMuted}
        {...input}
        style={[
          {
            minHeight: 52, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.md,
            paddingVertical: space.md, fontSize: 16, color: c.text, backgroundColor: c.surface,
            borderColor: error ? c.danger : c.divider,
          },
          input.multiline ? { minHeight: 96, textAlignVertical: 'top' } : null,
          input.style,
        ]}
      />
      {error ? <Txt v="caption" color={c.danger} accessibilityLiveRegion="polite">{error}</Txt> : null}
    </Labelled>
  );
}

export function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.lg, paddingVertical: space.sm }}>
      <Txt v="small" muted style={{ flexShrink: 0, maxWidth: '45%' }}>{label}</Txt>
      <Txt v="small" style={{ flex: 1, textAlign: 'right', fontWeight: '600' }}>{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: GUTTER, paddingBottom: space.xs },
  // Header, content and footer share one centred column, so wide screens keep them aligned.
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: HEADER_ROW, width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' },
  column: { width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', gap: space.sm },
  titleSlot: { flex: 1, minWidth: 0, justifyContent: 'center' },
  pageTitle: { fontSize: 22, fontWeight: '700', lineHeight: 28, letterSpacing: -0.2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconBtn: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  featureClip: { ...StyleSheet.absoluteFill, borderRadius: radius.lg, overflow: 'hidden' },
  btnWrap: { borderRadius: radius.pill },
  btn: {
    minHeight: 52, paddingHorizontal: space.xl, borderRadius: radius.pill, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm,
  },
  btnText: { fontSize: 16, fontWeight: '600' },
  footer: { paddingHorizontal: GUTTER, paddingTop: GROUP_GAP },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
});
