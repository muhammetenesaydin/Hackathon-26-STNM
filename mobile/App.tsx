import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { colors } from "./src/components/ui";
import MapScreen from "./src/screens/MapScreen";
import SosScreen from "./src/screens/SosScreen";
import TransitScreen from "./src/screens/TransitScreen";
import VisionScreen from "./src/screens/VisionScreen";
import { AppProvider, useApp } from "./src/state/AppContext";

const TABS = [
  { key: "vision", label: "Çevre", icon: "👁", Screen: VisionScreen },
  { key: "map", label: "Harita", icon: "🗺", Screen: MapScreen },
  { key: "transit", label: "Otobüs", icon: "🚌", Screen: TransitScreen },
  { key: "sos", label: "SOS", icon: "🆘", Screen: SosScreen },
] as const;

function Shell() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("vision");
  const { online, source } = useApp();
  const Active = TABS.find((t) => t.key === tab)!.Screen;
  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Text style={s.brand}>YolGözü</Text>
        <Text style={[s.badge, { color: online ? "#86efac" : "#fca5a5" }]}>
          {online ? "● Bağlı" : "● Sunucuya ulaşılamıyor"} · {source === "gps" ? "GPS" : source === "simulation" ? "Simülasyon" : "Demo konum"}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Active />
      </View>
      <View style={s.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => setTab(t.key)}
            style={[s.tab, tab === t.key && s.tabOn, t.key === "sos" && { backgroundColor: tab === "sos" ? "#dc2626" : "#3b0d0d" }]}
          >
            <Text style={s.tabIcon}>{t.icon}</Text>
            <Text style={s.tabText}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 12 },
  brand: { color: colors.text, fontSize: 18, fontWeight: "900", letterSpacing: 0.5 },
  badge: { fontSize: 12 },
  tabs: { flexDirection: "row", gap: 6, padding: 8, borderTopWidth: 1, borderTopColor: colors.line },
  tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 14, backgroundColor: colors.card },
  tabOn: { backgroundColor: colors.brand },
  tabIcon: { fontSize: 22 },
  tabText: { color: colors.text, fontWeight: "700", fontSize: 14 },
});
