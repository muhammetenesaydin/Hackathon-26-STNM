import React from "react";
import { View, ViewStyle } from "react-native";

/**
 * Sekme ikonları, yalnızca View ile çizilir (yeni bağımlılık yok). Her zaman yazıyla birlikte kullanılır
 * ve ekran okuyucudan gizlidir; anlamı sekmenin etiketi taşır.
 */
export type GlyphName = "scan" | "map" | "bus" | "sos";

export function Glyph({ name, color, size = 26 }: { name: GlyphName; color: string; size?: number }) {
  const w = 2;
  const box: ViewStyle = { width: size, height: size, alignItems: "center", justifyContent: "center" };
  let body: React.ReactNode = null;

  if (name === "scan") {
    // Vizör: dört köşe işareti ve merkez noktası
    const k = Math.round(size * 0.32);
    const c = (s: ViewStyle): ViewStyle => ({ position: "absolute", width: k, height: k, borderColor: color, ...s });
    body = (
      <>
        <View style={c({ top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w })} />
        <View style={c({ top: 0, right: 0, borderTopWidth: w, borderRightWidth: w })} />
        <View style={c({ bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w })} />
        <View style={c({ bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w })} />
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      </>
    );
  } else if (name === "map") {
    // Konum iğnesi
    const p = Math.round(size * 0.62);
    body = (
      <View
        style={{
          width: p, height: p, marginTop: -Math.round(size * 0.12), borderWidth: w, borderColor: color,
          borderTopLeftRadius: p / 2, borderTopRightRadius: p / 2, borderBottomLeftRadius: p / 2, borderBottomRightRadius: 0,
          transform: [{ rotate: "45deg" }], alignItems: "center", justifyContent: "center",
        }}
      >
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      </View>
    );
  } else if (name === "bus") {
    // Otobüs önden: gövde, cam çizgisi, iki teker
    const bw = Math.round(size * 0.72);
    body = (
      <View style={{ alignItems: "center" }}>
        <View style={{ width: bw, height: Math.round(size * 0.66), borderWidth: w, borderColor: color, borderRadius: 3, justifyContent: "flex-start", paddingTop: 3, paddingHorizontal: 3 }}>
          <View style={{ height: Math.round(size * 0.22), borderWidth: w, borderColor: color, borderRadius: 1 }} />
        </View>
        <View style={{ width: bw, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 }}>
          <View style={{ width: 5, height: 4, backgroundColor: color }} />
          <View style={{ width: 5, height: 4, backgroundColor: color }} />
        </View>
      </View>
    );
  } else {
    // Yardım: dolu artı
    const bar = Math.round(size * 0.3);
    const len = Math.round(size * 0.86);
    body = (
      <>
        <View style={{ position: "absolute", width: len, height: bar, backgroundColor: color }} />
        <View style={{ position: "absolute", width: bar, height: len, backgroundColor: color }} />
      </>
    );
  }

  return (
    <View style={box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      {body}
    </View>
  );
}
