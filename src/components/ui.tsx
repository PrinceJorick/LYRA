import { ArrowLeft, Check, ChevronRight, Info, Settings, Sparkles, X } from 'lucide-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useContext, useRef } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type GestureResponderEvent, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle, useWindowDimensions,
} from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressScale } from './motion/PressScale';
import { SetTabBlurTarget } from './motion/TabBar';
import { radius, space, TOUCH, type Palette } from '../theme/colors';
import {
  CARD_PAD, CONTENT_MAX, GROUP_GAP, GUTTER, HEADER_ROW, HEADER_TOP, SECTION_GAP, TAB_BAR_GAP, TAB_BAR_H,
} from '../theme/metrics';
import { useStyles, useTheme } from '../theme/useTheme';
import { SAFETY_LONG } from '../services/safety';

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
  return <Text {...rest} style={[{ color: color ?? (muted ? c.textMuted : c.text) }, sizes[v], style]} />;
}

/* ---------- Top bar ---------- */
/** Circle used for every top-bar control (back, close, settings, theme). Hit area 44 pt. */
export function IconButton({
  label, onPress, children,
}: { label: string; onPress: (e: GestureResponderEvent) => void; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={[styles.iconBtn, { backgroundColor: c.surface, borderColor: c.divider }]}
    >
      {children}
    </PressScale>
  );
}

export function SettingsButton() {
  const c = useTheme();
  return (
    <IconButton label="Settings" onPress={() => router.push('/settings')}>
      <Settings size={20} color={c.text} />
    </IconButton>
  );
}

/** Shortcut to the LYRA AI Assistant, on every tab page next to Settings. */
export function AssistantButton() {
  const c = useTheme();
  return (
    <IconButton label="LYRA AI Assistant" onPress={() => router.push('/assistant')}>
      <Sparkles size={20} color={c.primary} />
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
 * as the top-bar controls. Tab pages set `top` to add the assistant shortcut and Settings; stack pages set `back` or `back="close"`.
 */
export function Screen({
  children, title, leading, back, top, actions, footer, scroll = true, keyboard, contentStyle, scrollRef,
}: {
  children: React.ReactNode;
  title?: string;
  leading?: React.ReactNode;
  /** `true` for pushed pages (arrow), `'close'` for sheets (X). */
  back?: boolean | 'close';
  /** Tab pages: add the assistant shortcut and Settings at the top right. */
  top?: boolean;
  /** Extra top-bar controls, placed before the Settings button. */
  actions?: React.ReactNode;
  keyboard?: boolean;
  footer?: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Lets a page scroll itself, e.g. a chat keeping its newest message in view. */
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const showHeader = !!(title || leading || back || top || actions);
  // Phones: one 560 pt column. Tablets and landscape: a wider centred column, so cards don't stretch edge to edge.
  const { width: winW } = useWindowDimensions();
  const contentMax = winW >= 1100 ? 880 : winW >= 720 ? 720 : CONTENT_MAX;
  // Tab pages are what the floating tab bar blurs (Android needs the blurred content inside a BlurTargetView).
  const blurRef = useRef<React.ComponentRef<typeof View>>(null);
  const setBlurTarget = useContext(SetTabBlurTarget);
  useFocusEffect(
    useCallback(() => {
      if (top) setBlurTarget?.(blurRef);
    }, [top, setBlurTarget]),
  );
  const header = showHeader ? (
    <View style={[styles.header, { paddingTop: insets.top + HEADER_TOP, backgroundColor: c.background }]}>
      <View style={[styles.headerRow, { width: '100%', maxWidth: contentMax, alignSelf: 'center' }]}>
        {back === 'close' ? (
          <IconButton label="Close" onPress={goBack}>
            <X size={20} color={c.text} />
          </IconButton>
        ) : back ? (
          <IconButton label="Back" onPress={goBack}>
            <ArrowLeft size={20} color={c.text} />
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
            {top ? <AssistantButton /> : null}
            {top ? <SettingsButton /> : null}
          </View>
        ) : null}
      </View>
    </View>
  ) : null;

  const inner = (
    <View style={{ width: '100%', maxWidth: contentMax, alignSelf: 'center', gap: SECTION_GAP }}>{children}</View>
  );
  // Tab pages scroll under the floating tab bar, so their last item can still scroll clear of it.
  const bottom = top ? TAB_BAR_H + Math.max(insets.bottom, TAB_BAR_GAP) + SECTION_GAP : space.xxxl;
  const pad: ViewStyle = { paddingHorizontal: GUTTER, paddingTop: GROUP_GAP, paddingBottom: bottom };
  const content = scroll ? (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[pad, contentStyle]}
    >
      {inner}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, pad, contentStyle]}>{inner}</View>
  );

  const page = (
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
  return top ? (
    <BlurTargetView ref={blurRef} style={styles.fill}>
      {page}
    </BlurTargetView>
  ) : (
    page
  );
}

/* ---------- Card ---------- */
const cardStyles = (c: Palette) => ({
  card: {
    backgroundColor: c.surface,
    borderColor: c.divider,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: CARD_PAD,
    gap: GROUP_GAP,
  } as ViewStyle,
});

export function Card({ children, style }: React.ComponentProps<typeof View>) {
  const s = useStyles(cardStyles);
  return <View style={[s.card, style]}>{children}</View>;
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

/** Pill button. Primary: solid violet. Secondary: neutral grey. Danger: soft red. No outlines or shadows. */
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
  const p = {
    primary: { bg: c.primaryFill, fg: c.onPrimary },
    secondary: { bg: c.inset, fg: c.text },
    danger: { bg: c.dangerBg, fg: c.danger },
  }[kind];
  // Layout styles (width, alignSelf, flex) go on the outer wrapper, so the pill really fills its slot.
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      wrapperStyle={style}
      style={[styles.btn, { backgroundColor: p.bg, opacity: disabled ? 0.45 : 1 }]}
    >
      {icon}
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
  const t = {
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
  const bg = tone === 'warning' ? c.warningBg : c.inset;
  const fg = tone === 'warning' ? c.warningText : c.primary;
  return (
    <View accessible style={{ flexDirection: 'row', gap: space.md, backgroundColor: bg, borderRadius: radius.md, padding: space.md }}>
      <Info size={18} color={fg} style={{ marginTop: 2 }} />
      <Txt v="small" style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
}

export const SAFETY_SHORT = 'Experimental research prototype. Not a medical diagnosis.';
export { SAFETY_LONG };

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

/** Label and value on one line; a long value moves under its label, left-aligned, so it reads as a sentence. */
export function KeyValue({ label, value }: { label: string; value: string }) {
  if (value.length > 24)
    return (
      <View style={{ gap: 2, paddingVertical: space.sm }}>
        <Txt v="small" muted>{label}</Txt>
        <Txt v="small" style={{ fontWeight: '600' }}>{value}</Txt>
      </View>
    );
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.lg, paddingVertical: space.sm }}>
      <Txt v="small" muted style={{ flexShrink: 0, maxWidth: '55%' }}>{label}</Txt>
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
  fill: { flex: 1 },
  btn: {
    minHeight: 52, paddingHorizontal: space.xl, borderRadius: radius.pill,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm,
  },
  btnText: { fontSize: 16, fontWeight: '600' },
  footer: { paddingHorizontal: GUTTER, paddingTop: GROUP_GAP },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
});
