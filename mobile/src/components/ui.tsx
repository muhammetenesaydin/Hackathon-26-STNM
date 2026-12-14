import React from "react";
import { Pressable, StyleSheet, Text, View, ViewStyle } from "react-native";
import type { Severity } from "../api/types";

export const colors = {
  bg: "#0b1220",
  card: "#151f33",
  line: "#25324d",
  text: "#f4f6fb",
  muted: "#9aa6bf",
  brand: "#3d7bfd",
  ok: "#22c55e",
  sev: { low: "#4f7cff", medium: "#f5a524", high: "#f97316", critical: "#ef4444" } as Record<Severity, string>,
};

export const SEV_TR: Record<Severity, string> = { low: "Düşük", medium: "Orta", high: "Yüksek", critical: "Kritik" };

/** Büyük, yüksek kontrastlı, ekran okuyucu dostu düğme. */
export function BigButton({
  label, hint, onPress, color = colors.brand, disabled, style, onLongPress,
}: {
  label: string; hint?: string; onPress?: () => void; onLongPress?: () => void;
  color?: string; disabled?: boolean; style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.big, { backgroundColor: color, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style]}
    >
      <Text style={styles.bigText}>{label}</Text>
      {hint ? <Text style={styles.bigHint}>{hint}</Text> : null}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SevPill({ severity }: { severity: Severity }) {
  return (
    <View style={[styles.pill, { backgroundColor: colors.sev[severity] }]}>
      <Text style={styles.pillText}>{SEV_TR[severity]}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  h1: { color: colors.text, fontSize: 24, fontWeight: "800" },
  text: { color: colors.text, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14 },
  big: { borderRadius: 18, paddingVertical: 20, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", minHeight: 72 },
  bigText: { color: "#fff", fontSize: 22, fontWeight: "800", textAlign: "center" },
  bigHint: { color: "#ffffffcc", fontSize: 13, marginTop: 4, textAlign: "center" },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.line, gap: 6 },
  pill: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2, alignSelf: "flex-start" },
  pillText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
});
