/**
 * Ortak erişilebilir bileşenler. Ekranlar doğrudan Pressable/Text yerine bunları kullanır;
 * böylece rol, etiket, durum, dokunma alanı ve kontrast her yerde aynı kurala uyar.
 */
import React, { useEffect, useRef } from "react";
import {
  AccessibilityInfo, AccessibilityRole, AccessibilityState, Platform, Pressable,
  StyleProp, Text, TextProps, TextStyle, View, ViewStyle,
} from "react-native";
import type { Severity } from "../api/types";
import { useSettings } from "../state/SettingsContext";
import { radius, SEVERITY, space, touch, type } from "../theme/tokens";

export function useTheme() {
  const { palette, fontScale } = useSettings();
  const fs = (n: number) => Math.round(n * fontScale);
  return { p: palette, fs };
}

/** Ekran okuyucu odağını verilen öğeye taşır (ekran / adım değişince). */
export function moveFocus(ref: React.RefObject<any>) {
  const node = ref.current;
  if (!node) return;
  if (Platform.OS === "web") {
    node.focus?.();
    return;
  }
  try {
    AccessibilityInfo.sendAccessibilityEvent(node, "focus");
  } catch {
    /* eski platform */
  }
}

/** Bileşen göründüğünde (ve `key` değiştiğinde) ekran okuyucu odağını bu öğeye alır. */
export function useAutoFocus<T>(key?: unknown) {
  const ref = useRef<T>(null);
  const { screenReaderActive } = useSettings();
  useEffect(() => {
    if (!screenReaderActive && Platform.OS !== "web") return;
    const t = setTimeout(() => moveFocus(ref), 400);
    return () => clearTimeout(t);
  }, [key, screenReaderActive]);
  return ref;
}

type Variant = "body" | "small" | "label" | "title" | "h1";
export function Txt({ variant = "body", color, weight, style, ref, ...rest }: TextProps & {
  variant?: Variant; color?: string; weight?: "400" | "600" | "700" | "800"; style?: StyleProp<TextStyle>;
  ref?: React.Ref<React.ComponentRef<typeof Text>>;
}) {
  const { p, fs } = useTheme();
  const size = type[variant];
  return (
    <Text
      ref={ref}
      maxFontSizeMultiplier={2.2}
      style={[
        {
          color: color ?? p.text,
          fontSize: fs(size),
          lineHeight: Math.round(fs(size) * 1.35),
          fontWeight: weight ?? (variant === "h1" || variant === "title" ? "800" : variant === "label" ? "700" : "400"),
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** Ekran başlığı. Ekran açılınca ekran okuyucu odağı buraya gelir. */
export function ScreenTitle({ children, focusKey, sub }: { children: string; focusKey?: unknown; sub?: string }) {
  const ref = useAutoFocus<React.ComponentRef<typeof Text>>(focusKey ?? children);
  const { p } = useTheme();
  return (
    <View style={{ gap: space.xs, marginBottom: space.sm }}>
      <Txt ref={ref} variant="h1" accessibilityRole="header" {...(Platform.OS === "web" ? ({ focusable: true } as object) : {})}>
        {children}
      </Txt>
      {sub ? <Txt variant="small" color={p.muted}>{sub}</Txt> : null}
    </View>
  );
}

/** Bölüm: başlık + içerik. Başlık ekran okuyucuda "başlık" olarak gezinilebilir. */
export function Section({ title, children, style, right }: {
  title?: string; children: React.ReactNode; style?: StyleProp<ViewStyle>; right?: React.ReactNode;
}) {
  const { p } = useTheme();
  return (
    <View style={[{ gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderTopColor: p.border }, style]}>
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" }}>
          <Txt variant="title" accessibilityRole="header">{title}</Txt>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

type BtnVariant = "primary" | "secondary" | "danger" | "quiet";
export interface ButtonProps {
  label: string;
  /** Düğmenin altında görünen ikinci satır; ekran okuyucuda etiketin parçası olarak okunur. */
  detail?: string;
  /** Ekran okuyucunun işlemden sonra ne olacağını anlatan ipucu. */
  hint?: string;
  onPress?: () => void;
  variant?: BtnVariant;
  size?: "primary" | "normal";
  disabled?: boolean;
  busy?: boolean;
  role?: AccessibilityRole;
  state?: AccessibilityState;
  style?: StyleProp<ViewStyle>;
  /** Etiketin ekran okuyucu için farklı söylenmesi gerektiğinde. */
  a11yLabel?: string;
}

export function Button({
  label, detail, hint, onPress, variant = "secondary", size = "normal", disabled, busy, role = "button", state, style, a11yLabel,
}: ButtonProps) {
  const { p } = useTheme();
  const colors = {
    primary: { bg: p.primaryBg, fg: p.primaryText, border: p.primaryBg },
    secondary: { bg: p.secondaryBg, fg: p.secondaryText, border: p.border },
    danger: { bg: p.dangerBg, fg: p.dangerText, border: p.dangerBg },
    quiet: { bg: "transparent", fg: p.text, border: p.border },
  }[variant];
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={a11yLabel ?? (detail ? `${label}. ${detail}` : label)}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, busy: !!busy, ...state }}
      aria-disabled={!!disabled}
      aria-busy={!!busy}
      aria-checked={state?.checked as boolean | undefined}
      aria-selected={state?.selected}
      disabled={inactive}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        {
          minHeight: size === "primary" ? touch.primary : touch.comfortable,
          paddingVertical: space.sm + 4,
          paddingHorizontal: space.md,
          borderRadius: radius,
          borderWidth: 2,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          justifyContent: "center",
          // Pasif düğme soluklaştırılmaz (kontrast düşer); kesikli kenarla ve metinle belirtilir
          borderStyle: disabled ? "dashed" : "solid",
        },
        pressed && { borderColor: p.focus, borderWidth: 3 },
        style,
      ]}
    >
      <Txt variant={size === "primary" ? "title" : "label"} color={colors.fg} style={{ textAlign: "center" }}>
        {label}
      </Txt>
      {detail ? (
        <Txt variant="small" color={colors.fg} style={{ textAlign: "center" }}>
          {detail}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** Açık/kapalı bir durumu değiştiren düğme (TalkBack: "anahtar, açık"). */
export function ToggleButton({ on, labelOn, labelOff, detail, hint, onPress, disabled, onVariant = "primary" }: {
  on: boolean; labelOn: string; labelOff: string; detail?: string; hint?: string; onPress: () => void; disabled?: boolean;
  /** Açıkken görünüm. Ayarlar için "primary"; açıkken durdurulması gereken işlem (canlı takip) için "danger". */
  onVariant?: BtnVariant;
}) {
  return (
    <Button
      label={on ? labelOn : labelOff}
      detail={detail}
      hint={hint}
      onPress={onPress}
      disabled={disabled}
      variant={on ? onVariant : "secondary"}
      role="switch"
      state={{ checked: on }}
    />
  );
}

/** Tek seçimli seçenek grubu (radyo düğmeleri). Her seçenek 48 dp üstünde ve tamamen dokunulabilir. */
export function OptionGroup<T extends string | number | boolean>({ label, options, value, onChange, help }: {
  label: string;
  options: { value: T; label: string; detail?: string }[];
  value: T;
  onChange: (v: T) => void;
  help?: string;
}) {
  const { p } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: space.xs }}>
      <Txt variant="label">{label}</Txt>
      {help ? <Txt variant="small" color={p.muted}>{help}</Txt> : null}
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            accessibilityLabel={`${o.label}${o.detail ? `. ${o.detail}` : ""}`}
            accessibilityHint={`${options.length} seçenekten ${i + 1}.`}
            onPress={() => onChange(o.value)}
            style={{
              minHeight: touch.min + 4,
              flexDirection: "row",
              alignItems: "center",
              gap: space.md,
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radius,
              borderWidth: selected ? 3 : 1,
              borderColor: selected ? p.focus : p.border,
            }}
          >
            <View
              style={{
                width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: p.text,
                alignItems: "center", justifyContent: "center",
              }}
            >
              {selected ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.text }} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Txt weight={selected ? "700" : "400"}>{o.label}</Txt>
              {o.detail ? <Txt variant="small" color={p.muted}>{o.detail}</Txt> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Seviye etiketi: şekil + metin + renk (renk tek başına anlam taşımaz). */
export function SeverityTag({ severity }: { severity: Severity }) {
  const { p } = useTheme();
  const s = SEVERITY[severity];
  return (
    <Txt variant="label" color={p.sev[severity]} accessibilityElementsHidden importantForAccessibility="no">
      {s.mark} {s.label}
    </Txt>
  );
}

/** Bilgi / hata / başarı kutusu. Sol kalın kenar + metin ön eki ile tür belirtilir. */
export function Notice({ tone, title, children, actions }: {
  tone: "error" | "info" | "ok" | "warn"; title?: string; children?: React.ReactNode; actions?: React.ReactNode;
}) {
  const { p } = useTheme();
  const color = { error: p.error, info: p.text, ok: p.ok, warn: p.sev.medium }[tone];
  return (
    <View
      style={{
        borderLeftWidth: 6, borderLeftColor: color, borderWidth: 1, borderColor: p.border, borderRadius: radius,
        padding: space.md, gap: space.sm, backgroundColor: p.surface,
      }}
    >
      {title ? <Txt variant="label" color={color}>{title}</Txt> : null}
      {typeof children === "string" ? <Txt>{children}</Txt> : children}
      {actions}
    </View>
  );
}

/**
 * Liste satırı. Satırın tüm içeriği ekran okuyucuda tek öğe olarak, verilen `a11yLabel` ile okunur
 * (parça parça gezinme gerektirmez). onPress verilirse düğme gibi davranır.
 */
export function ListRow({ a11yLabel, hint, onPress, selected, children, role }: {
  a11yLabel: string; hint?: string; onPress?: () => void; selected?: boolean; children: React.ReactNode; role?: AccessibilityRole;
}) {
  const { p } = useTheme();
  const style: ViewStyle = {
    minHeight: touch.comfortable,
    paddingVertical: space.sm + 4,
    paddingHorizontal: space.md,
    borderRadius: radius,
    borderWidth: selected ? 3 : 1,
    borderColor: selected ? p.focus : p.border,
    gap: space.xs,
    justifyContent: "center",
  };
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={a11yLabel} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={role ?? "button"}
      accessibilityLabel={a11yLabel}
      accessibilityHint={hint}
      accessibilityState={selected !== undefined ? (role === "radio" ? { checked: selected } : { selected }) : undefined}
      aria-checked={role === "radio" ? selected : undefined}
      aria-selected={role === "radio" ? undefined : selected}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { borderColor: p.focus, borderWidth: 3 }]}
    >
      {children}
    </Pressable>
  );
}

/** "12 sn önce", "5 dk önce" biçimi (ekranda ve ekran okuyucuda aynı). */
export function ago(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s} saniye önce`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dakika önce`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} saat önce`;
  return `${Math.round(h / 24)} gün önce`;
}
