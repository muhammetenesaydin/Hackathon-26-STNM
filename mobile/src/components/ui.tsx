import React from "react";
import {
  Pressable, ScrollView, StyleProp, Switch, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from "react-native";
import type { Severity } from "../api/types";
import { useTheme } from "../theme/ThemeContext";
import { RADIUS, SEV_RANK, SEV_TR, SPACE, TICK, TOUCH } from "../theme/tokens";

export { SEV_TR };

/* ───────────── Metin ───────────── */

type TextVariant = "display" | "title" | "lead" | "body" | "small" | "muted" | "figure" | "statement";

/** Tek metin bileşeni: tema ölçeğinden boyut, tema paletinden renk. Sistem yazı boyutu her zaman uygulanır. */
export function T({
  v = "body", color, style, children, ...rest
}: { v?: TextVariant; color?: string; style?: StyleProp<TextStyle>; children?: React.ReactNode } & React.ComponentProps<typeof Text>) {
  const t = useTheme();
  const base: Record<TextVariant, TextStyle> = {
    statement: { fontSize: t.type.statement, lineHeight: Math.round(t.type.statement * 1.08), fontWeight: t.weight.display, color: t.c.ink, letterSpacing: -0.8 },
    display: { fontSize: t.type.display, lineHeight: Math.round(t.type.display * 1.12), fontWeight: t.weight.display, color: t.c.ink, letterSpacing: -0.6 },
    title: { fontSize: t.type.title, lineHeight: Math.round(t.type.title * 1.2), fontWeight: t.weight.display, color: t.c.ink, letterSpacing: -0.3 },
    lead: { fontSize: t.type.lead, lineHeight: Math.round(t.type.lead * 1.45), fontWeight: t.weight.body, color: t.c.ink },
    body: { fontSize: t.type.body, lineHeight: Math.round(t.type.body * 1.5), fontWeight: t.weight.body, color: t.c.ink2 },
    small: { fontSize: t.type.small, lineHeight: Math.round(t.type.small * 1.45), fontWeight: t.weight.body, color: t.c.ink2 },
    muted: { fontSize: t.type.small, lineHeight: Math.round(t.type.small * 1.45), fontWeight: t.weight.body, color: t.c.muted },
    figure: { fontSize: t.type.display, lineHeight: Math.round(t.type.display * 1.1), fontWeight: t.weight.body, color: t.c.ink, fontVariant: ["tabular-nums"] },
  };
  return <Text {...rest} style={[base[v], color ? { color } : null, style]}>{children}</Text>;
}

export function Heading({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <T v="display" accessibilityRole="header" style={style}>{children}</T>;
}

/* ───────────── Yerleşim ───────────── */

export function Screen({ children, keyboard }: { children: React.ReactNode; keyboard?: boolean }) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.c.paper }}
      contentContainerStyle={{ flexGrow: 1, padding: SPACE.lg, paddingBottom: SPACE.xxl, gap: SPACE.lg }}
      keyboardShouldPersistTaps={keyboard ? "handled" : undefined}
    >
      {children}
    </ScrollView>
  );
}

/** İnce yatay çizgi. Bölümleri kart yerine çizgiyle ayırır. */
export function Rule({ strong }: { strong?: boolean }) {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: strong ? t.c.rule2 : t.c.rule }} />;
}

/** Vantage çerçevesi: yalnızca köşelerde işaret; ölçülen bir şeyin (kamera, sonuç, durum) etrafında. */
export function TickFrame({
  children, style, color,
}: { children: React.ReactNode; style?: StyleProp<ViewStyle>; color?: string }) {
  const t = useTheme();
  const c = color ?? t.c.rule2;
  const w = t.highContrast ? 2 : 1.5;
  const corner = (pos: ViewStyle): ViewStyle => ({ position: "absolute", width: TICK, height: TICK, borderColor: c, ...pos });
  return (
    <View style={[{ padding: SPACE.md, position: "relative" }, style]}>
      {children}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <View style={corner({ top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w })} />
        <View style={corner({ top: 0, right: 0, borderTopWidth: w, borderRightWidth: w })} />
        <View style={corner({ bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w })} />
        <View style={corner({ bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w })} />
      </View>
    </View>
  );
}

/* ───────────── Düğmeler ───────────── */

type ButtonVariant = "primary" | "secondary" | "danger" | "dangerLine" | "quiet";

/**
 * Tek düğme bileşeni. En az 48 dp; birincil eylemler 64 dp ve tam genişlik.
 * Ekran okuyucuya rol, etiket, ipucu ve durum (devre dışı, meşgul, seçili, açık) iletilir.
 */
export function Button({
  label, hint, onPress, onLongPress, variant = "secondary", size = "action", disabled, busy, selected, checked,
  role = "button", a11yLabel, style, children, sub,
}: {
  label: string;
  hint?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  variant?: ButtonVariant;
  size?: "primary" | "action" | "min";
  disabled?: boolean;
  busy?: boolean;
  selected?: boolean;
  checked?: boolean;
  role?: "button" | "switch" | "radio" | "tab" | "link";
  a11yLabel?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  /** Görünür açıklama satırı (az gören kullanıcı için); ekran okuyucuya ipucu olarak zaten verilir. */
  sub?: string;
}) {
  const t = useTheme();
  const palette: Record<ButtonVariant, { bg: string; fg: string; line?: string; pressed: string }> = {
    primary: { bg: t.c.accent, fg: t.c.accentInk, pressed: t.c.accentHi },
    secondary: { bg: "transparent", fg: t.c.ink, line: t.c.rule2, pressed: t.c.paper3 },
    danger: { bg: t.c.danger, fg: t.c.sevInk, pressed: t.c.sev.high },
    dangerLine: { bg: t.c.dangerDeep, fg: t.c.ink, line: t.c.danger, pressed: t.c.paper3 },
    quiet: { bg: t.c.paper2, fg: t.c.ink, line: t.c.rule, pressed: t.c.paper3 },
  };
  const p = palette[variant];
  const minHeight = size === "primary" ? TOUCH.primary : size === "action" ? TOUCH.action : TOUCH.min;
  const state: Record<string, boolean> = {};
  if (disabled) state.disabled = true;
  if (busy) state.busy = true;
  if (selected !== undefined) state.selected = selected;
  if (checked !== undefined) state.checked = checked;
  return (
    <Pressable
      accessible
      accessibilityRole={role}
      accessibilityLabel={a11yLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={state}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={(st: any) => [
        {
          minHeight,
          minWidth: TOUCH.min,
          paddingHorizontal: SPACE.xl,
          paddingVertical: SPACE.sm,
          borderRadius: RADIUS.pill,
          backgroundColor: st.pressed ? p.pressed : p.bg,
          borderWidth: p.line ? (t.highContrast ? 2 : 1) : 0,
          borderColor: p.line,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: SPACE.sm,
          opacity: disabled ? 0.5 : 1,
        },
        st.focused ? { outlineColor: t.c.focus, outlineWidth: 3, outlineStyle: "solid", outlineOffset: 2 } as any : null,
        style,
      ]}
    >
      {children}
      <View style={{ flexShrink: 1, alignItems: "center", gap: 2 }}>
      <Text
        style={{
          color: p.fg,
          fontSize: size === "primary" ? t.type.lead : t.type.body,
          fontWeight: size === "primary" ? t.weight.strong : t.weight.body === "500" ? "600" : "500",
          textAlign: "center",
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
      {sub ? (
        <Text style={{ color: p.fg, fontSize: t.type.small, lineHeight: Math.round(t.type.small * 1.35), fontWeight: t.weight.body, textAlign: "center" }}>
          {sub}
        </Text>
      ) : null}
      </View>
    </Pressable>
  );
}

/** Birden fazla düğmeyi yan yana dizer; büyük yazıda alt satıra kayar. */
export function ButtonRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.md }}>{children}</View>;
}
export const grow: ViewStyle = { flexGrow: 1, flexBasis: 150 };

/* ───────────── Tehlike ───────────── */

/** Tehlike seviyesi: renk + 1–4 çubuk + yazı. Renk tek başına anlam taşımaz. */
export function SeverityMark({ severity, size = "md", showText = true }: { severity: Severity; size?: "md" | "lg"; showText?: boolean }) {
  const t = useTheme();
  const color = t.c.sev[severity];
  const n = SEV_RANK[severity];
  const h = size === "lg" ? 28 : 16;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
      <View
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 3 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {[1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={{
              width: size === "lg" ? 6 : 4,
              height: Math.round((h * (i + 1)) / 5),
              backgroundColor: i <= n ? color : "transparent",
              borderWidth: 1,
              borderColor: i <= n ? color : t.c.rule2,
            }}
          />
        ))}
      </View>
      {showText ? (
        <T v={size === "lg" ? "title" : "small"} color={color} style={{ fontWeight: t.weight.strong }}>
          {SEV_TR[severity]}
        </T>
      ) : null}
    </View>
  );
}

/**
 * Tam genişlik uyarı bandı (yaklaşıyor, geldi, kritik). Dolu zemin, koyu metin, cümle düzeninde.
 * `tone` lime = olumlu/bulundu, tehlike seviyeleri = uyarı.
 */
export function Banner({ tone, title, detail, live }: { tone: Severity | "found"; title: string; detail?: string; live?: boolean }) {
  const t = useTheme();
  const bg = tone === "found" ? t.c.accent : t.c.sev[tone];
  const fg = tone === "found" ? t.c.accentInk : t.c.sevInk;
  return (
    <View
      accessible
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      accessibilityLiveRegion={live ? "assertive" : undefined}
      style={{ backgroundColor: bg, borderRadius: RADIUS.frame, paddingVertical: SPACE.md, paddingHorizontal: SPACE.lg, gap: 2 }}
    >
      <Text style={{ color: fg, fontSize: t.type.title, lineHeight: Math.round(t.type.title * 1.2), fontWeight: t.weight.strong }}>{title}</Text>
      {detail ? <Text style={{ color: fg, fontSize: t.type.body, lineHeight: Math.round(t.type.body * 1.4), fontWeight: t.weight.body }}>{detail}</Text> : null}
    </View>
  );
}

/* ───────────── Ölçüm ───────────── */

/** Ölçülen bir değer: rakam tabular, birim bir kademe küçük ve sönük. */
export function Readout({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ""}`} style={{ gap: 2 }}>
      <T v="muted">{label}</T>
      <Text style={{ fontVariant: ["tabular-nums"], color: color ?? t.c.ink, fontSize: t.type.statement, lineHeight: Math.round(t.type.statement * 1.08), fontWeight: t.weight.body, letterSpacing: -0.5 }}>
        {value}
        {unit ? <Text style={{ fontSize: t.type.lead, color: t.c.muted }}>{` ${unit}`}</Text> : null}
      </Text>
    </View>
  );
}

/* ───────────── Listeler ───────────── */

/** Çizgili liste satırı. `onPress` verilirse en az 56 dp dokunma alanı olan bir düğmedir. */
export function ListRow({
  children, onPress, a11yLabel, hint, selected, last,
}: { children: React.ReactNode; onPress?: () => void; a11yLabel?: string; hint?: string; selected?: boolean; last?: boolean }) {
  const t = useTheme();
  const body = (st?: any): ViewStyle[] => [
    {
      minHeight: TOUCH.action,
      paddingVertical: SPACE.md,
      paddingHorizontal: SPACE.sm,
      borderTopWidth: 1,
      borderTopColor: t.c.rule,
      borderBottomWidth: last ? 1 : 0,
      borderBottomColor: t.c.rule,
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.md,
      backgroundColor: st?.pressed ? t.c.paper3 : selected ? t.c.paper2 : "transparent",
      borderLeftWidth: selected ? 4 : 0,
      borderLeftColor: t.c.accent,
    },
    st?.focused ? ({ outlineColor: t.c.focus, outlineWidth: 3, outlineStyle: "solid" } as any) : null,
  ];
  if (!onPress) return <View style={body()}>{children}</View>;
  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={hint}
      accessibilityState={selected !== undefined ? { selected } : undefined}
      onPress={onPress}
      style={(st: any) => body(st)}
    >
      {children}
    </Pressable>
  );
}

/* ───────────── Form ───────────── */

/** Görünür etiketli giriş alanı; etiket ekran okuyucuya da verilir. Yer tutucu tek başına etiket değildir. */
export function Field({ label, style, inline, ...input }: { label: string; inline?: boolean } & TextInputProps) {
  const t = useTheme();
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={[{ gap: SPACE.xs }, inline ? { flexGrow: 1, flexBasis: 160 } : null]}>
      <T v="small" style={{ color: t.c.ink, fontWeight: t.weight.strong }} importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.c.muted}
        selectionColor={t.c.accent}
        cursorColor={t.c.accent}
        onFocus={(e) => { setFocused(true); input.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); input.onBlur?.(e); }}
        {...input}
        style={[
          {
            minHeight: TOUCH.action,
            backgroundColor: t.c.paper2,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? t.c.focus : t.c.rule2,
            borderRadius: RADIUS.frame,
            paddingHorizontal: SPACE.md,
            paddingVertical: SPACE.sm,
            color: t.c.ink,
            fontSize: t.type.body,
          },
          style,
        ]}
      />
    </View>
  );
}

/** Etiketli anahtar satırı: tüm satır dokunulabilir, rolü "switch", durumu okunur. */
export function SwitchRow({
  label, note, value, onValueChange, last,
}: { label: string; note?: string; value: boolean; onValueChange: (v: boolean) => void; last?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      accessible
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={note}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={(st: any) => [
        {
          minHeight: TOUCH.action,
          paddingVertical: SPACE.md,
          borderTopWidth: 1,
          borderTopColor: t.c.rule,
          borderBottomWidth: last ? 1 : 0,
          borderBottomColor: t.c.rule,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE.md,
          backgroundColor: st.pressed ? t.c.paper3 : "transparent",
        },
        st.focused ? ({ outlineColor: t.c.focus, outlineWidth: 3, outlineStyle: "solid" } as any) : null,
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" color={t.c.ink}>{label}</T>
        {note ? <T v="muted">{note}</T> : null}
      </View>
      <T v="small" color={value ? t.c.accent : t.c.muted} style={{ fontWeight: t.weight.strong }}>{value ? "Açık" : "Kapalı"}</T>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none">
        <Switch
          value={value}
          trackColor={{ true: t.c.accent, false: t.c.rule2 }}
          thumbColor={value ? t.c.accentInk : t.c.ink}
          {...({ activeThumbColor: t.c.accentInk } as any)}
        />
      </View>
    </Pressable>
  );
}

/** Ekran okuyucu ve görsel için tek satırlık durum metni (bağlantı, analiz, hata). */
export function StatusLine({ text, tone = "muted", live = true }: { text: string; tone?: "muted" | "live" | "error" | "warn"; live?: boolean }) {
  const t = useTheme();
  const color = tone === "live" ? t.c.accent : tone === "error" ? t.c.sev.critical : tone === "warn" ? t.c.sev.medium : t.c.ink2;
  return (
    <T v="body" color={color} accessibilityLiveRegion={live ? "polite" : undefined} style={{ fontWeight: t.weight.strong === "700" ? "600" : "500" }}>
      {text}
    </T>
  );
}
