import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { api } from "../api/client";
import type { Risk, Severity } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { ago, Button, ListRow, Notice, OptionGroup, ScreenTitle, Section, SeverityTag, Txt, useTheme } from "../components/ui";
import { spokenDistance } from "../services/geo";
import { haptic } from "../services/haptics";
import { announce, MSG } from "../services/speech";
import { useApp } from "../state/AppContext";
import { useSettings } from "../state/SettingsContext";
import { SEVERITY, space, touch } from "../theme/tokens";

const SOURCE_TR = { gps: "GPS", simulation: "simülasyon", demo: "demo konum (Erzincan merkez)" } as const;

/** Elle bildirilebilen kalıcı risk türleri (backend risks/service.py TTL_HOURS ile aynı). */
const REPORT_TYPES = [
  { value: "obstacle", label: "Engel", detail: "Yolu kapatan nesne" },
  { value: "pothole", label: "Çukur" },
  { value: "construction", label: "Yol çalışması" },
  { value: "stairs", label: "Merdiven" },
  { value: "curb", label: "Kaldırım kenarı" },
  { value: "ice", label: "Buzlanma" },
];

function riskSentence(r: Risk) {
  const dist = r.distance_m != null ? `${spokenDistance(r.distance_m)} uzakta` : "";
  const reports = r.report_count > 1 ? `${r.report_count} bildirim` : "1 bildirim";
  const label = r.label && r.label !== r.type_tr ? `${r.type_tr}: ${r.label}` : r.type_tr;
  return { label, dist, reports, updated: `güncelleme ${ago(Date.parse(r.last_seen))}` };
}

export default function MapScreen() {
  const { pos, nearby, profile, source, online } = useApp();
  const { screenReaderActive } = useSettings();
  const { p } = useTheme();
  const [view, setView] = useState<"list" | "map">("list");
  const [reporting, setReporting] = useState(false);
  const [rtype, setRtype] = useState("obstacle");
  const [rsev, setRsev] = useState<Severity>("medium");
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const sorted = [...nearby].sort((a, b) => (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9));

  function readNearby() {
    haptic("tap");
    if (!sorted.length) return announce(MSG.noNearby, { kind: "feedback" });
    const parts = sorted.slice(0, 5).map((r) => {
      const s = riskSentence(r);
      return `${s.dist}, ${s.label}, ${SEVERITY[r.severity].label.toLowerCase()}`;
    });
    announce(`Yakınınızda ${sorted.length} risk var. En yakından başlayarak: ${parts.join(". ")}.`, { kind: "feedback" });
  }

  async function submitReport() {
    if (!profile) return;
    const t = REPORT_TYPES.find((x) => x.value === rtype)!;
    try {
      await api.reportRisk({ user_id: profile.id, type: rtype, label: t.label, severity: rsev, lat: pos.lat, lng: pos.lng });
      haptic("done");
      announce(MSG.reportSent, { kind: "feedback" });
      setMsg({ tone: "ok", text: `${t.label} bildirimi bulunduğunuz konuma eklendi.` });
      setReporting(false);
    } catch (e: any) {
      haptic("error");
      announce("Bildirim gönderilemedi.", { kind: "feedback" });
      setMsg({ tone: "error", text: `Bildirim gönderilemedi: ${e.message}` });
    }
  }

  if (reporting) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
        <Button variant="quiet" label="Vazgeç" a11yLabel="Vazgeç, bildirim gönderme" onPress={() => setReporting(false)} />
        <ScreenTitle sub={`Konum: ${SOURCE_TR[source]}`}>Risk bildir</ScreenTitle>
        <OptionGroup label="Ne var?" options={REPORT_TYPES} value={rtype} onChange={setRtype} />
        <OptionGroup<Severity>
          label="Ne kadar tehlikeli?"
          value={rsev}
          onChange={setRsev}
          options={[
            { value: "medium", label: "Dikkat", detail: "Dikkatli geçilebilir" },
            { value: "high", label: "Yüksek risk", detail: "Düşme veya çarpma tehlikesi var" },
            { value: "critical", label: "Kritik risk", detail: "Kesinlikle kaçınılmalı" },
          ]}
        />
        <Button variant="primary" size="primary" label="Bildirimi gönder" hint="Seçtiğiniz riski bulunduğunuz konuma ekler" onPress={submitReport} />
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingHorizontal: space.md, paddingTop: space.md, gap: space.sm }}>
        <ScreenTitle sub={`Konum: ${SOURCE_TR[source]}. 150 metre içindeki riskler.`}>Yakındaki riskler</ScreenTitle>
        {/* Liste / Harita geçişi. Liste varsayılan: haritanın tüm bilgisi listede de var. */}
        <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: space.sm }}>
          {([["list", "Liste"], ["map", "Harita"]] as const).map(([k, label]) => {
            const on = view === k;
            return (
              <Pressable
                key={k}
                accessibilityRole="tab"
                accessibilityLabel={k === "map" ? "Görsel harita" : "Liste"}
                accessibilityHint={k === "map" ? "Görsel harita. Aynı bilgiler listede de var." : undefined}
                accessibilityState={{ selected: on }}
                aria-selected={on}
                onPress={() => setView(k)}
                style={{
                  flex: 1, minHeight: touch.min, borderRadius: 8, alignItems: "center", justifyContent: "center",
                  borderWidth: on ? 3 : 1, borderColor: on ? p.focus : p.border,
                }}
              >
                <Txt weight={on ? "800" : "400"}>{label}</Txt>
              </Pressable>
            );
          })}
        </View>
      </View>

      {view === "map" ? (
        <View style={{ flex: 1, padding: space.md, gap: space.sm }}>
          {screenReaderActive ? (
            <Notice tone="info">Harita görseldir. Risklerin tamamı Liste sekmesinde sesli okunabilir biçimde yer alır.</Notice>
          ) : null}
          <View
            style={{ flex: 1, minHeight: 240, borderWidth: 1, borderColor: p.border, borderRadius: 8, overflow: "hidden" }}
            accessible
            accessibilityLabel={`Görsel harita. Yakında ${sorted.length} risk var. Ayrıntılar Liste sekmesinde.`}
          >
            <View style={{ flex: 1 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <LeafletMap lat={pos.lat} lng={pos.lng} />
            </View>
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.md, gap: space.sm }}>
          <Button variant="primary" label="Yakındaki riskleri dinle" detail="En yakından başlayarak okur" onPress={readNearby} />
          {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
          {!online ? <Notice tone="error">Sunucuya ulaşılamıyor. Liste güncel olmayabilir.</Notice> : null}

          <Section title={sorted.length ? `${sorted.length} risk, en yakından` : "Risk listesi"}>
            {sorted.length ? (
              sorted.map((r) => {
                const s = riskSentence(r);
                return (
                  <ListRow key={r.id} a11yLabel={`${SEVERITY[r.severity].label}. ${s.label}. ${s.dist}. ${s.reports}, ${s.updated}.`}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" }}>
                      <SeverityTag severity={r.severity} />
                      <Txt weight="700">{r.distance_m != null ? `${r.distance_m} m` : ""}</Txt>
                    </View>
                    <Txt weight="700">{s.label}</Txt>
                    <Txt variant="small" color={p.muted}>{s.reports} · {s.updated}</Txt>
                  </ListRow>
                );
              })
            ) : (
              <Txt>{MSG.noNearby}</Txt>
            )}
          </Section>

          <Section title="Katkı">
            <Button label="Bu konumda risk bildir" detail="Engel, çukur, yol çalışması…" onPress={() => { setMsg(null); setReporting(true); }} />
          </Section>
        </ScrollView>
      )}
    </View>
  );
}
