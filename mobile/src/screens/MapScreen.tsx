import React from "react";
import { View } from "react-native";
import { api } from "../api/client";
import type { Risk } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { Button, Heading, ListRow, Screen, SeverityMark, T, TickFrame } from "../components/ui";
import { vibrate } from "../services/haptics";
import { bearing, clockDirection, spokenDistance } from "../services/geo";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";
import { useTheme } from "../theme/ThemeContext";
import { SEV_TR, SPACE } from "../theme/tokens";

export default function MapScreen() {
  const { pos, nearby, profile, source, heading } = useApp();
  const t = useTheme();

  // Pusula varsa riskin yönü saat kadranıyla söylenir ("saat 2 yönünde"); yoksa yalnızca mesafe.
  const clockOf = (r: Risk) =>
    heading != null ? clockDirection(heading, bearing(pos.lat, pos.lng, r.lat, r.lng)) : null;
  const describe = (r: Risk) => {
    const c = clockOf(r);
    return `${r.label}. ${SEV_TR[r.severity]} seviye. ${spokenDistance(r.distance_m ?? 0)} uzakta${c ? `, saat ${c} yönünde` : ""}. ${r.report_count} bildirim.`;
  };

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

  const sourceText = source === "gps" ? "GPS" : source === "simulation" ? "simülasyon" : "demo konum, Erzincan merkez";

  return (
    <Screen>
      <Heading>Risk haritası</Heading>
      <T v="body">{`Tüm kullanıcıların bildirdiği engeller. Konumunuz: ${sourceText}.`}</T>

      <Button
        label="Yakındakileri oku"
        hint="En yakın üç riski mesafesiyle sesli okur"
        variant="primary"
        size="primary"
        onPress={readNearby}
      />
      <Button
        label="Burada engel var"
        hint="Bulunduğunuz yere ortak haritada engel bildirimi ekler"
        variant="secondary"
        onPress={reportHere}
      />

      {/* Harita görseldir; aynı bilgi aşağıdaki listede metin olarak var */}
      <TickFrame style={{ padding: 6 }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: 260 }}
        >
          <LeafletMap lat={pos.lat} lng={pos.lng} />
        </View>
      </TickFrame>

      <View>
        <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>
          {nearby.length ? `Yakındaki riskler (${nearby.length})` : "Yakındaki riskler"}
        </T>
        {!nearby.length ? (
          <T v="body">Yakınınızda bildirilmiş risk yok. Bir engel görürseniz yukarıdan bildirebilirsiniz.</T>
        ) : (
          nearby.map((r, i) => {
            const c = clockOf(r);
            return (
              <ListRow
                key={r.id}
                last={i === nearby.length - 1}
                a11yLabel={describe(r)}
                hint="Bu riski sesli okur"
                onPress={() => say(describe(r), "low", { dedupeMs: 0 })}
              >
                <View style={{ flex: 1, gap: SPACE.xs }}>
                  <T v="lead" color={t.c.ink}>{r.label}</T>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: SPACE.lg, rowGap: SPACE.xs }}>
                    <SeverityMark severity={r.severity} />
                    <T v="body" color={t.c.ink} style={{ fontVariant: ["tabular-nums"] }}>
                      {`${r.distance_m ?? 0}`}<T v="muted">{" m"}</T>
                    </T>
                    {c ? <T v="body" color={t.c.ink}>{`saat ${c} yönü`}</T> : null}
                    <T v="muted" style={{ fontVariant: ["tabular-nums"] }}>{`${r.report_count} bildirim`}</T>
                  </View>
                </View>
              </ListRow>
            );
          })
        )}
      </View>
    </Screen>
  );
}
