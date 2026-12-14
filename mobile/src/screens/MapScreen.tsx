import React from "react";
import { ScrollView, Text, View } from "react-native";
import { api } from "../api/client";
import LeafletMap from "../components/LeafletMap";
import { BigButton, Card, colors, SevPill, styles } from "../components/ui";
import { vibrate } from "../services/haptics";
import { spokenDistance } from "../services/geo";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

export default function MapScreen() {
  const { pos, nearby, profile, source } = useApp();

  const readNearby = () => {
    if (!nearby.length) return say("Yakınınızda bildirilmiş risk yok.", "low", { dedupeMs: 0 });
    const text = nearby.slice(0, 3).map((r) => `${spokenDistance(r.distance_m ?? 0)} uzakta ${r.label.toLowerCase()}`).join(". ");
    say(`Yakınınızda ${nearby.length} risk var. ${text}.`, "medium", { dedupeMs: 0 });
  };

  const reportHere = async () => {
    if (!profile) return;
    await api.reportRisk({ user_id: profile.id, type: "obstacle", label: "Kullanıcı bildirimi: engel", severity: "medium", lat: pos.lat, lng: pos.lng });
    vibrate("medium");
    say("Bulunduğunuz yere engel bildirimi eklendi. Teşekkürler.", "low", { dedupeMs: 0 });
  };

  return (
    <View style={[styles.screen, { paddingBottom: 0 }]}>
      <Text style={styles.h1} accessibilityRole="header">Ortak Risk Haritası</Text>
      <Text style={styles.muted}>
        Tüm kullanıcıların tespitleri canlı olarak burada · Konum: {source === "gps" ? "GPS" : source === "simulation" ? "simülasyon" : "demo (Erzincan merkez)"}
      </Text>
      <View style={{ flex: 1, minHeight: 260 }}>
        <LeafletMap lat={pos.lat} lng={pos.lng} />
      </View>
      <View style={styles.row}>
        <BigButton style={{ flex: 1 }} label="Yakındakileri oku" onPress={readNearby} />
        <BigButton style={{ flex: 1 }} color="#b45309" label="Burada engel var" hint="Elle bildir" onPress={reportHere} />
      </View>
      <ScrollView style={{ maxHeight: 150 }} contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        {nearby.map((r) => (
          <Card key={r.id} style={{ paddingVertical: 8 }}>
            <View style={styles.row}>
              <SevPill severity={r.severity} />
              <Text style={[styles.text, { flex: 1 }]}>{r.label}</Text>
              <Text style={{ color: colors.muted }}>{r.distance_m} m · {r.report_count}×</Text>
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
