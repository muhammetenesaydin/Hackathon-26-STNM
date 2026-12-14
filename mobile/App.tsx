import { StatusBar } from "expo-status-bar";
import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, SafeAreaView, StatusBar as RNStatusBar, View } from "react-native";
import { Txt, useTheme } from "./src/components/ui";
import { API_URL } from "./src/config";
import MapScreen from "./src/screens/MapScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import SosScreen from "./src/screens/SosScreen";
import TransitScreen from "./src/screens/TransitScreen";
import VisionScreen from "./src/screens/VisionScreen";
import { haptic } from "./src/services/haptics";
import { announce, MSG } from "./src/services/speech";
import { AppProvider, useApp } from "./src/state/AppContext";
import { SettingsProvider, useSettings } from "./src/state/SettingsContext";
import { space, touch } from "./src/theme/tokens";

/**
 * Bilgi mimarisi:
 *  - Çevre (ana ekran): analiz et, canlı takip, galeriden seç, son sonuç
 *  - Harita: yakındaki riskler (liste varsayılan) + görsel harita
 *  - Ulaşım: hat → inilecek durak → takip
 *  - Ayarlar: ses, titreşim, görünüm, kamera, profil
 *  - SOS: her ekranın üst çubuğunda; tek dokunuşla açılır, açık onayla gönderilir
 */
const TABS = [
  { key: "vision", label: "Çevre", hint: "Çevre analizi ve canlı takip", Screen: VisionScreen },
  { key: "map", label: "Harita", hint: "Yakındaki riskler", Screen: MapScreen },
  { key: "transit", label: "Ulaşım", hint: "Otobüs hattı ve durak takibi", Screen: TransitScreen },
  { key: "settings", label: "Ayarlar", hint: "Ses, titreşim, görünüm ve profil", Screen: SettingsScreen },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const SOURCE_TR = { gps: "GPS", simulation: "simülasyon", demo: "demo konum" } as const;

function Shell() {
  const [tab, setTab] = useState<TabKey>("vision");
  const [sosOpen, setSosOpen] = useState(false);
  const [sosActive, setSosActive] = useState(false);
  const { online, source } = useApp();
  const { p, fs } = useTheme();
  const Active = TABS.find((t) => t.key === tab)!.Screen;

  // Bağlantı değişimini bir kez duyur (her heartbeat'te değil)
  const prevOnline = useRef(online);
  useEffect(() => {
    if (prevOnline.current === online) return;
    prevOnline.current = online;
    announce(online ? MSG.serverBack : MSG.serverLost, { kind: "info", severity: online ? "low" : "medium" });
    if (!online) haptic("error");
  }, [online]);

  const statusText = `${online ? "Bağlı" : "Bağlantı yok"} · ${SOURCE_TR[source]}`;
  const statusA11y = online
    ? `Sunucu bağlı. Konum kaynağı ${SOURCE_TR[source]}.`
    : `Sunucuya ulaşılamıyor, adres ${API_URL}. Konum kaynağı ${SOURCE_TR[source]}.`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg, paddingTop: Platform.OS === "android" ? RNStatusBar.currentHeight : 0 }}>
      <StatusBar style={p.dark ? "light" : "dark"} />

      {/* Üst çubuk: durum + her ekrandan erişilebilen SOS */}
      <View
        style={{
          flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm,
          borderBottomWidth: 1, borderBottomColor: p.border,
        }}
      >
        <View accessible accessibilityLabel={statusA11y} style={{ flex: 1 }}>
          <Txt variant="label">YolGözü</Txt>
          <Txt variant="small" color={online ? p.muted : p.error} numberOfLines={2}>
            {online ? "" : "⚠ "}{statusText}
          </Txt>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sosOpen ? "Acil yardım ekranını kapat" : sosActive ? "SOS. Yardım çağrısı aktif" : "SOS acil yardım"}
          accessibilityHint={sosOpen ? undefined : "Acil yardım ekranını açar. Çağrı onayınızdan sonra gönderilir."}
          accessibilityState={{ expanded: sosOpen }}
          aria-expanded={sosOpen}
          onPress={() => { haptic("tap"); setSosOpen((v) => !v); }}
          hitSlop={8}
          style={({ pressed }) => ({
            minHeight: touch.comfortable, minWidth: 96, paddingHorizontal: space.md, borderRadius: 8,
            backgroundColor: p.dangerBg, alignItems: "center", justifyContent: "center",
            borderWidth: pressed || sosOpen ? 3 : 0, borderColor: p.focus,
          })}
        >
          <Txt variant="label" color={p.dangerText} style={{ fontSize: fs(20) }}>
            {sosOpen ? "Kapat" : sosActive ? "SOS ●" : "SOS"}
          </Txt>
        </Pressable>
      </View>

      {/* İçerik. SOS ekranı açık çağrı durumunu korumak için hep bağlı kalır; kapalıyken erişilebilirlik ağacından çıkar. */}
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: sosOpen ? "flex" : "none" }}>
          <SosScreen visible={sosOpen} onClose={() => setSosOpen(false)} onActiveChange={setSosActive} />
        </View>
        {!sosOpen ? <Active /> : null}
      </View>

      {/* Sekmeler: yalnızca metin, en az 56 dp, seçili sekme kalın kenar + kalın yazı ile */}
      {!sosOpen ? (
        <View accessibilityRole="tablist" style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: p.border }}>
          {TABS.map((t, i) => {
            const on = tab === t.key;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityHint={`${t.hint}. ${TABS.length} sekmeden ${i + 1}.`}
                accessibilityState={{ selected: on }}
                aria-selected={on}
                onPress={() => { if (!on) { haptic("tap"); setTab(t.key); } }}
                style={{
                  flex: 1, minHeight: touch.comfortable + 8, alignItems: "center", justifyContent: "center",
                  borderTopWidth: 4, borderTopColor: on ? p.focus : "transparent", paddingHorizontal: 2,
                }}
              >
                <Txt variant="small" weight={on ? "800" : "400"} color={on ? p.text : p.muted} numberOfLines={1} adjustsFontSizeToFit>
                  {t.label}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <AppProvider>
        <Shell />
      </AppProvider>
    </SettingsProvider>
  );
}
