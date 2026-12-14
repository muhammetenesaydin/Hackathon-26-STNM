import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { api } from "../api/client";
import type { Line, LineSummary, Progress, Stop } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { BigButton, Card, colors, styles } from "../components/ui";
import { pointAlong, spokenDistance } from "../services/geo";
import { vibrate } from "../services/haptics";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

const SIM_STEP_M = 40;
const TRACK_MS = 2000;
const MAX_GPS_AGE_MS = 15000;
const MAX_GPS_ACCURACY_M = 100;

function stopLabel(stop: Stop) {
  return stop.landmark ? `${stop.name} · ${stop.landmark}` : stop.name;
}

export default function TransitScreen() {
  const { pos, source, setSimulated, setMode } = useApp();
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [line, setLine] = useState<Line | null>(null);
  const [target, setTarget] = useState<Stop | null>(null);
  const [targetCode, setTargetCode] = useState("");
  const [tracking, setTracking] = useState(false);
  const [sim, setSim] = useState(false);
  const [prog, setProg] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const said = useRef(new Set<string>());
  const lastNext = useRef<string | null>(null);
  const selection = useRef(0);
  const latest = useRef({ pos, source, target });
  latest.current = { pos, source, target };

  useEffect(() => { api.lines().then(setLines).catch((e) => setError(e.message)); }, []);

  async function chooseLine(id: string) {
    setError("");
    try {
      const selected = await api.line(id);
      setLine(selected);
      setTarget(null);
      setTargetCode("");
      setProg(null);
      const detail = selected.estimated
        ? `${selected.stops.length} tahmini rota noktası var. Hedef numarasını seçebilirsiniz.`
        : selected.stops.length
          ? `${selected.stops.length} durak var. İneceğiniz durağı seçin.`
          : "Güzergâh krokisi açıldı.";
      say(`${selected.ref} hattı seçildi. ${detail}`, "low", { dedupeMs: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hat açılamadı.");
    }
  }

  function selectTarget(stop: Stop) {
    selection.current += 1;
    latest.current.target = stop;
    setTarget(stop);
    setTargetCode(stop.code ?? String(stop.seq));
    setProg(null);
    setError("");
    say(`${stopLabel(stop)} hedef olarak seçildi.`, "low", { dedupeMs: 0 });
  }

  function selectByCode() {
    if (!line || !/^\d+$/.test(targetCode.trim())) {
      setError("Bir hedef numarası girin.");
      return;
    }
    const wanted = Number(targetCode);
    const selected = line.stops.find((stop) => Number(stop.code ?? stop.seq) === wanted);
    if (selected) selectTarget(selected);
    else setError("Bu numara seçili hatta yok.");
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

  function handle(p: Progress, targetSelection: number) {
    setProg(p);
    const t = p.target;
    if (line?.estimated) {
      if (t && p.near_estimated_target) {
        const area = t.landmark ? ` ${t.landmark}.` : "";
        announce(`estimate-${targetSelection}-${t.id}`, `Tahmini ${t.name} yakınındasınız.${area} İneceğiniz durağı şoförle teyit edin.`, "stop");
      }
      return false;
    }

    if (t && p.on_route && p.arrived) {
      announce(`arr-${targetSelection}-${t.id}`, `${t.name} durağına geldiniz.`, "stop");
      stop(true);
      return true;
    }
    if (!p.on_route) {
      announce(`off-${Math.floor(p.along_m / 200)}`, `Güzergâhtan ${p.off_route_m} metre uzaktasınız.`, "medium");
      return false;
    }
    const next = p.next_stop;
    if (next) {
      if (lastNext.current && lastNext.current !== next.id) {
        announce(`pass-${lastNext.current}`, `Durak geçildi. Sıradaki durak ${next.name}.`, "low");
      }
      lastNext.current = next.id;
      if ((next.remaining_m ?? Infinity) < 300 && next.id !== t?.id) {
        announce(`near-${next.id}`, `Yaklaşan durak: ${next.name}, ${spokenDistance(next.remaining_m ?? 0)}.`, "low");
      }
    }
    if (t && (p.stops_until_target ?? 0) > 0) {
      const remaining = t.remaining_m ?? Infinity;
      if (p.stops_until_target === 2) announce(`two-${targetSelection}-${t.id}`, `${t.name} durağına iki durak kaldı.`, "low");
      if (p.stops_until_target === 1 && remaining < 450) {
        announce(`prep-${targetSelection}-${t.id}`, `Bir sonraki durak sizin durağınız: ${t.name}. Hazırlanın, düğmeye basın.`, "medium");
      }
      if (remaining < 150) announce(`soon-${targetSelection}-${t.id}`, `${t.name} durağına ${spokenDistance(remaining)} kaldı.`, "high");
    }
    return false;
  }

  useEffect(() => {
    if (!tracking || !line) return;
    setMode("transit");
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const firstTarget = latest.current.target;
    const startIndex = firstTarget ? line.stops.findIndex((stop) => stop.id === firstTarget.id) - 3 : 0;
    let simDistance = line.stops[Math.max(0, startIndex)]?.dist_from_start_m ?? 0;

    const tick = async (advance: boolean) => {
      const { pos: current, source: currentSource, target: requestedTarget } = latest.current;
      const requestedSelection = selection.current;
      let p = current;
      if (sim) {
        if (advance) simDistance += SIM_STEP_M * TRACK_MS / 1000;
        const [lat, lng] = pointAlong(line.shape, simDistance);
        p = { lat, lng };
        setSimulated(p);
      } else {
        const inaccurate = current.accuracy != null && current.accuracy > MAX_GPS_ACCURACY_M;
        const stale = current.timestamp != null && Date.now() - current.timestamp > MAX_GPS_AGE_MS;
        if (currentSource !== "gps" || inaccurate || stale) {
          setError("Güncel GPS konumu bekleniyor.");
          timer = setTimeout(() => tick(false), TRACK_MS);
          return;
        }
      }

      try {
        const progress = await api.track({ line_id: line.id, lat: p.lat, lng: p.lng, target_stop_id: requestedTarget?.id });
        if (!active) return;
        if (requestedSelection === selection.current) {
          setError("");
          if (handle(progress, requestedSelection)) return;
        }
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
  }, [tracking, sim, line?.id]);

  function start(simulated: boolean) {
    said.current.clear();
    lastNext.current = null;
    setError("");
    setProg(null);
    setSim(simulated);
    setTracking(true);
    say(target ? "Takip başladı. Seçtiğiniz hedefe yaklaşınca haber vereceğim." : "Takip başladı. Hedef numarasını yolculuk sırasında seçebilirsiniz.", "low", { dedupeMs: 0 });
  }

  function stop(silent = false) {
    setTracking(false);
    setSimulated(null);
    setMode("idle");
    if (!silent) say("Takip durduruldu.", "low", { dedupeMs: 0 });
  }

  function returnToLines() {
    setError("");
    setLine(null);
  }

  if (!line) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen}>
        <Text style={styles.h1} accessibilityRole="header">Otobüs Asistanı</Text>
        <Text style={styles.muted}>Bindiğiniz hattı seçin.</Text>
        {error ? <Text style={styles.text} accessibilityLiveRegion="polite">{error}</Text> : null}
        {lines.map((item) => (
          <BigButton key={item.id} label={item.ref} hint={item.name} onPress={() => chooseLine(item.id)} />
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
        <BigButton label="Hat listesine dön" onPress={returnToLines} />
      </ScrollView>
    );
  }

  const gpsEnabled = Boolean(line.verified || line.estimated);
  const directDistance = prog?.target?.direct_m;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen} keyboardShouldPersistTaps="handled">
      <View style={styles.row}>
        <Text style={[styles.h1, { flex: 1 }]} accessibilityRole="header">{line.ref} · {line.name}</Text>
        {!tracking ? <BigButton style={{ minHeight: 44, paddingVertical: 8 }} color="#475569" label="Hat değiştir" onPress={returnToLines} /> : null}
      </View>
      {line.estimated ? <Text style={styles.muted}>{line.data_note}</Text>
        : !line.verified ? <Text style={styles.muted}>Demo hattı · simülasyon</Text> : null}
      {error ? <Text style={styles.text} accessibilityLiveRegion="polite">{error}</Text> : null}

      {tracking ? <BigButton color="#dc2626" label="Takibi durdur" onPress={() => stop()} /> : (
        <View style={styles.row}>
          {gpsEnabled ? (
            <BigButton style={{ flex: 1 }} label="GPS takibini başlat" hint={source === "gps" ? "Hedef daha sonra da seçilebilir" : "Telefon konumu bekleniyor"} disabled={source !== "gps"} onPress={() => start(false)} />
          ) : null}
          <BigButton
            style={{ flex: 1 }}
            color="#7c3aed"
            label="Simülasyon"
            hint={target?.kind === "estimate_off_shape" ? "Bu hedef yalnızca GPS ile izlenir" : "Demo: otobüs hareketi"}
            disabled={target?.kind === "estimate_off_shape"}
            onPress={() => start(true)}
          />
        </View>
      )}

      <Card>
        <Text style={[styles.text, { fontWeight: "700" }]} accessibilityRole="header">{line.estimated ? "Hedef numarası" : "İneceğiniz durak"}</Text>
        <Text style={styles.text}>
          {target ? `Seçili hedef: ${stopLabel(target)}` : "Hedefi yolculuk sırasında da seçebilirsiniz."}
        </Text>
        {tracking && target && prog?.target?.id === target.id && (line.estimated ? directDistance != null : prog.target.remaining_m != null) ? (
          <Text style={styles.text}>
            {line.estimated ? `Yaklaşık kuş uçuşu mesafe: ${spokenDistance(directDistance ?? 0)}`
              : `Kalan yol: ${spokenDistance(prog.target.remaining_m ?? 0)}`}
          </Text>
        ) : null}
        {tracking && line.estimated && prog?.near_estimated_target && prog.target?.id === target?.id ? (
          <Text style={styles.text}>Seçili tahmini noktanın yakınındasınız.</Text>
        ) : null}
        {tracking && !line.estimated && prog?.next_stop ? (
          <Text style={styles.text}>Sıradaki durak: {prog.next_stop.name}</Text>
        ) : null}
        {tracking && sim && target?.kind === "estimate_off_shape" ? (
          <Text style={styles.muted}>Bu hedef krokinin dışında. Yakınlık uyarısı için GPS takibini kullanın.</Text>
        ) : null}
        {line.estimated ? (
          <View style={styles.row}>
            <TextInput
              accessibilityLabel="Hedef numarası"
              value={targetCode}
              onChangeText={setTargetCode}
              inputMode="numeric"
              maxLength={3}
              onSubmitEditing={selectByCode}
              placeholder="Numara"
              placeholderTextColor={colors.muted}
              style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, color: colors.text }}
            />
            <BigButton label="Hedefi seç" onPress={selectByCode} />
          </View>
        ) : null}
      </Card>

      {tracking ? (
        <View style={{ height: 240 }}>
          <LeafletMap lat={pos.lat} lng={pos.lng} line={line.id} />
        </View>
      ) : null}

      {line.stops.map((s) => (
        <Pressable
          key={s.id}
          accessibilityRole="button"
          accessibilityLabel={stopLabel(s)}
          accessibilityState={{ selected: target?.id === s.id }}
          onPress={() => selectTarget(s)}
          style={[styles.card, { paddingVertical: 10, borderColor: target?.id === s.id ? colors.brand : colors.line, borderWidth: target?.id === s.id ? 2 : 1 }]}
        >
          <Text style={styles.text}>{s.code ? stopLabel(s) : `${s.seq}. ${stopLabel(s)}`}</Text>
        </Pressable>
      ))}
      {line.route_image_url ? <BigButton label="Orijinal güzergâh krokisini aç" onPress={() => openSource(line.route_image_url)} /> : null}
    </ScrollView>
  );
}
