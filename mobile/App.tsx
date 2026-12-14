import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Glyph, GlyphName } from "./src/components/Glyph";
import { Button, T } from "./src/components/ui";
import MapScreen from "./src/screens/MapScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import SosScreen from "./src/screens/SosScreen";
import TransitScreen from "./src/screens/TransitScreen";
import VisionScreen from "./src/screens/VisionScreen";
import { AppProvider, useApp } from "./src/state/AppContext";
import { ThemeProvider, useTheme } from "./src/theme/ThemeContext";
import { SPACE } from "./src/theme/tokens";

const TABS: readonly { key: "vision" | "map" | "transit" | "sos"; label: string; a11y: string; glyph: GlyphName; Screen: React.ComponentType }[] = [
  { key: "vision", label: "Çevre", a11y: "Çevre analizi", glyph: "scan", Screen: VisionScreen },
  { key: "map", label: "Harita", a11y: "Risk haritası", glyph: "map", Screen: MapScreen },
  { key: "transit", label: "Otobüs", a11y: "Otobüs asistanı", glyph: "bus", Screen: TransitScreen },
  { key: "sos", label: "SOS", a11y: "Acil yardım, SOS", glyph: "sos", Screen: SosScreen },
];

const SOURCE_TR = { gps: "GPS", simulation: "Simülasyon", demo: "Demo konum" } as const;

function Shell() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("vision");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { online, source } = useApp();
  const t = useTheme();
  // Android kenardan kenara çizer: durum çubuğu ve hareket çubuğu kadar boşluk bırak
  const insets = useSafeAreaInsets();
  const Active = TABS.find((x) => x.key === tab)!.Screen;
  const statusA11y = `${online ? "Sunucu bağlı" : "Sunucuya ulaşılamıyor"}. Konum: ${SOURCE_TR[source]}.`;

  return (
    <View style={{ flex: 1, backgroundColor: t.c.paper, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <StatusBar style="light" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.md, paddingHorizontal: SPACE.lg, paddingTop: SPACE.md, paddingBottom: SPACE.sm, borderBottomWidth: 1, borderBottomColor: t.c.rule }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ color: t.c.ink, fontSize: t.type.title, fontWeight: t.weight.display, letterSpacing: -0.4 }}>
            YolGözü
          </Text>
          <View accessible accessibilityLabel={statusA11y} accessibilityLiveRegion="polite" style={{ flexDirection: "row", flexWrap: "wrap", columnGap: SPACE.md }}>
            <T v="small" color={online ? t.c.accent : t.c.sev.critical} style={{ fontWeight: t.weight.strong }}>
              {online ? "Bağlı" : "Sunucuya ulaşılamıyor"}
            </T>
            <T v="small">{`Konum: ${SOURCE_TR[source]}`}</T>
          </View>
        </View>
        <Button
          label={settingsOpen ? "Kapat" : "Ayarlar"}
          a11yLabel={settingsOpen ? "Ayarları kapat" : "Erişilebilirlik ayarları"}
          size="min"
          variant="secondary"
          onPress={() => setSettingsOpen((v) => !v)}
        />
      </View>

      <View style={{ flex: 1 }}>
        {settingsOpen ? <SettingsScreen onClose={() => setSettingsOpen(false)} /> : <Active />}
      </View>

      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: SPACE.sm, paddingHorizontal: SPACE.sm, paddingTop: SPACE.sm, paddingBottom: SPACE.sm + insets.bottom, borderTopWidth: 1, borderTopColor: t.c.rule2, backgroundColor: t.c.paper }}>
        {TABS.map((x) => {
          const on = tab === x.key && !settingsOpen;
          const isSos = x.key === "sos";
          const signal = isSos ? t.c.danger : t.c.accent;
          const fg = on ? t.c.ink : isSos ? t.c.danger : t.c.muted;
          return (
            <Pressable
              key={x.key}
              accessible
              accessibilityRole="tab"
              accessibilityLabel={x.a11y}
              accessibilityState={{ selected: on }}
              onPress={() => { setSettingsOpen(false); setTab(x.key); }}
              style={(st: any) => [
                {
                  flex: 1,
                  minHeight: 64,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  paddingVertical: SPACE.sm,
                  borderTopWidth: 3,
                  borderTopColor: on ? signal : "transparent",
                  backgroundColor: st.pressed || on ? t.c.paper3 : "transparent",
                },
                st.focused ? ({ outlineColor: t.c.focus, outlineWidth: 3, outlineStyle: "solid" } as any) : null,
              ]}
            >
              <Glyph name={x.glyph} color={on ? signal : fg} />
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: fg, fontSize: t.type.small, fontWeight: on ? t.weight.strong : t.weight.body }}>
                {x.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppProvider>
          <Shell />
        </AppProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
