import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { api } from "../api/client";
import type { Line, LineSummary, Progress, Stop } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { BigButton, Card, colors, styles } from "../components/ui";
import { pointAlong, spokenDistance } from "../services/geo";
import { vibrate } from "../services/haptics";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

const SIM_STEP_M = 40;   // simülasyonda saniyede ilerlenen mesafe (gerçek otobüsün ~3 katı, demo için)
const TRACK_MS = 2000;

export default function TransitScreen() {
  const { pos, source, setSimulated, setMode } = useApp();
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [line, setLine] = useState<Line | null>(null);
  const [target, setTarget] = useState<Stop | null>(null);
  const [tracking, setTracking] = useState(false);
  const [sim, setSim] = useState(false);
  const [prog, setProg] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const said = useRef(new Set<string>());
  const lastNext = useRef<string | null>(null);
  const position = useRef({ pos, source });
  position.current = { pos, source };

  useEffect(() => { api.lines().then(setLines).catch((e) => setError(e.message)); }, []);

  async function chooseLine(id: string) {
    setError("");
    try {
      const selected = await api.line(id);
      setLine(selected);
      setTarget(null);
      setProg(null);
      const detail = selected.stops.length
        ? `${selected.stops.length} durak var. İneceğiniz durağı seçin.`
        : "Güzergâh planı açıldı. Bu hat için GPS takibi henüz kullanılamıyor.";
      say(`${selected.ref} hattı seçildi. ${detail}`, "low", { dedupeMs: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hat açılamadı.");
    }
  }

  async function openSource(url?: string) {
    if (!url) return;
    setError("");
    try {
      await Linking.openURL(url);
    } catch {
      setError("Kaynak bağlantısı açılamadı.");
    }
  }

  function announce(key: string, text: string, kind: "low" | "medium" | "high" | "stop") {
    if (said.current.has(key)) return;
    said.current.add(key);
    say(text, kind === "stop" ? "high" : kind, { dedupeMs: 0 });
    vibrate(kind);
  }

  // Durak bildirim kuralları
  function handle(p: Progress) {
    setProg(p);
    const t = p.target;
    // Varış her şeyden önce gelir; vardıktan sonra başka duyuru yapılmaz
    if (t && p.on_route && p.arrived) {
      announce(`arr-${t.id}`, `${t.name} durağına geldiniz.`, "stop");
      stop(true);
      return true;
    }
    if (!p.on_route) {
      announce(`off-${Math.floor(p.along_m / 200)}`, `Güzergâhtan ${p.off_route_m} metre uzaktasınız.`, "medium");
      return false;
    }
    const n = p.next_stop;
    if (n) {
      if (lastNext.current && lastNext.current !== n.id) {
        announce(`pass-${lastNext.current}`, `Durak geçildi. Sıradaki durak ${n.name}.`, "low");
      }
      lastNext.current = n.id;
      if ((n.remaining_m ?? 9999) < 300 && n.id !== t?.id) {
        announce(`near-${n.id}`, `Yaklaşan durak: ${n.name}, ${spokenDistance(n.remaining_m ?? 0)}.`, "low");
      }
    }
    if (t && (p.stops_until_target ?? 0) > 0) {
      const r = t.remaining_m ?? 9999;
      if (p.stops_until_target === 2) announce(`two-${t.id}`, `${t.name} durağına iki durak kaldı.`, "low");
      if (p.stops_until_target === 1 && r < 450) announce(`prep-${t.id}`, `Bir sonraki durak sizin durağınız: ${t.name}. Hazırlanın, düğmeye basın.`, "medium");
      if (r < 150) announce(`soon-${t.id}`, `${t.name} durağına ${spokenDistance(r)} kaldı. Kapıya yönelin.`, "high");
    }
    return false;
  }

  // Konum takibi döngüsü (gerçek GPS veya simülasyon)
  useEffect(() => {
    if (!tracking || !line) return;
    setMode("transit");
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let simDist = 0;
    if (sim) {
      // simülasyonu hedeften ~3 durak önce başlat
      const ti = target ? line.stops.findIndex((s) => s.id === target.id) : 3;
      simDist = line.stops[Math.max(0, ti - 3)].dist_from_start_m;
    }
    const tick = async (advance: boolean) => {
      const { pos: current, source: currentSource } = position.current;
      if (!sim && currentSource !== "gps") {
        timer = setTimeout(() => tick(false), TRACK_MS);
        return;
      }
      let p = current;
      if (sim) {
        if (advance) simDist += (SIM_STEP_M * TRACK_MS) / 1000;
        const [lat, lng] = pointAlong(line.shape, simDist);
        p = { lat, lng };
        setSimulated(p);
      }
      try {
        const progress = await api.track({ line_id: line.id, lat: p.lat, lng: p.lng, target_stop_id: target?.id });
        if (!active || handle(progress)) return;
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Konum takip edilemedi.");
      }
      timer = setTimeout(() => tick(true), TRACK_MS);
    };
    void tick(false);
    return () => {
      active = false;
      clearTimeout(timer);
      setSimulated(null);
      setMode("idle");
    };
  }, [tracking, sim, line?.id, target?.id]);

  function start() {
    said.current.clear();
    lastNext.current = null;
    setTracking(true);
    say(`Takip başladı. ${target ? `${target.name} durağına yaklaşınca haber vereceğim.` : "Yaklaşan durakları bildireceğim."}`, "low", { dedupeMs: 0 });
  }
  function stop(silent = false) {
    setTracking(false);
    setSimulated(null);
    setMode("idle");
    if (!silent) say("Takip durduruldu.", "low", { dedupeMs: 0 });
  }

  if (!line) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen}>
        <Text style={styles.h1} accessibilityRole="header">Otobüs Asistanı</Text>
        <Text style={styles.muted}>Bineceğiniz hattı seçin.</Text>
        {error ? <Text style={{ color: "#fca5a5" }}>{error}</Text> : null}
        {lines.map((l) => (
          <BigButton
            key={l.id}
            label={l.ref}
            hint={l.route_image_url ? `${l.name} · güzergâh planı` : l.name}
            onPress={() => chooseLine(l.id)}
          />
        ))}
      </ScrollView>
    );
  }

  if (line.tracking_available === false && line.route_image_url) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen}>
        <Text style={styles.h1} accessibilityRole="header">{line.name}</Text>
        <Text style={styles.text}>{line.data_note}</Text>
        {line.published_stops?.length ? (
          <Text style={styles.text}>Tarifedeki duraklar: {line.published_stops.join(", ")}.</Text>
        ) : null}
        <Image
          accessibilityLabel={`${line.ref} hattı güzergâh krokisi`}
          source={{ uri: line.route_image_url }}
          style={{ width: "100%", aspectRatio: 1.35 }}
          resizeMode="contain"
          onError={() => setError("Güzergâh görseli yüklenemedi. Kaynak sayfadan açabilirsiniz.")}
        />
        {error ? <Text style={styles.text} accessibilityLiveRegion="polite">{error}</Text> : null}
        {line.source_url ? <BigButton label="Hat haritasının kaynağını aç" onPress={() => openSource(line.source_url)} /> : null}
        {line.stop_source_url ? <BigButton label="Durak tarifesinin kaynağını aç" onPress={() => openSource(line.stop_source_url)} /> : null}
        <BigButton label="Hat listesine dön" onPress={() => { setError(""); setLine(null); }} />
      </ScrollView>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.row}>
        <Text style={[styles.h1, { flex: 1 }]}>{line.ref}</Text>
        {!tracking ? <BigButton style={{ minHeight: 44, paddingVertical: 8 }} color="#475569" label="Hat değiştir" onPress={() => setLine(null)} /> : null}
      </View>
      {!line.verified ? <Text style={[styles.muted, { color: "#fcd34d" }]}>Demo hat: resmi Erzincan verisi değildir.</Text> : null}

      {tracking && prog ? (
        <Card>
          <Text style={styles.muted}>Sıradaki durak</Text>
          <Text style={[styles.text, { fontSize: 22, fontWeight: "800" }]} accessibilityLiveRegion="polite">
            {prog.next_stop?.name ?? "—"} · {prog.next_stop?.remaining_m ?? 0} m
          </Text>
          {prog.target ? (
            <Text style={styles.text}>
              İneceğiniz: <Text style={{ fontWeight: "800" }}>{prog.target.name}</Text> · {prog.target.remaining_m} m · {prog.stops_until_target ?? 0} durak
            </Text>
          ) : null}
          {!prog.on_route ? <Text style={{ color: "#fca5a5" }}>Güzergâhın {prog.off_route_m} m dışındasınız</Text> : null}
        </Card>
      ) : null}

      <View style={{ flex: 1, minHeight: 180 }}>
        {tracking ? (
          <LeafletMap lat={pos.lat} lng={pos.lng} line={line.id} />
        ) : (
          <ScrollView contentContainerStyle={{ gap: 6 }}>
            <Text style={styles.muted}>İneceğiniz durağı seçin:</Text>
            {line.stops.map((s) => (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityState={{ selected: target?.id === s.id }}
                onPress={() => { setTarget(s); say(`${s.name} seçildi.`, "low", { dedupeMs: 0 }); }}
                style={[styles.card, { paddingVertical: 10, borderColor: target?.id === s.id ? colors.brand : colors.line, borderWidth: target?.id === s.id ? 2 : 1 }]}
              >
                <Text style={styles.text}>{s.seq}. {s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {tracking ? (
        <BigButton color="#dc2626" label="Takibi durdur" onPress={() => stop()} />
      ) : (
        <View style={styles.row}>
          {line.verified ? (
            <BigButton style={{ flex: 1 }} label="Takibi başlat" hint="Gerçek GPS" disabled={!target || source !== "gps"} onPress={() => { setSim(false); start(); }} />
          ) : null}
          <BigButton style={{ flex: 1 }} color="#7c3aed" label="Simülasyon" hint="Demo: otobüs hareketi" disabled={!target} onPress={() => { setSim(true); start(); }} />
        </View>
      )}
    </View>
  );
}
