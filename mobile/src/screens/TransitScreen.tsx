import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { api } from "../api/client";
import type { Line, LineSummary, Progress, Stop } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { BigButton, Card, colors, styles } from "../components/ui";
import { distanceM, pointAlong, spokenDistance } from "../services/geo";
import { vibrate, type VibrationKind } from "../services/haptics";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

const SIM_STEP_M = 40;
const TRACK_MS = 2000;
const MAX_GPS_AGE_MS = 15000;
const MAX_GPS_ACCURACY_M = 100;

type JourneyMode = "board" | "alight" | null;

function stopLabel(stop: Stop) {
  return stop.landmark ? `${stop.name} · ${stop.landmark}` : stop.name;
}

/** Kullanıcının konumuna güzergâh üzerindeki en yakın mesafeyi (başlangıçtan metre) bulur. */
function closestDistAlongShape(shape: [number, number][], lat: number, lng: number): number {
  if (shape.length < 2) return 0;
  let bestDist = Infinity;
  let bestAlong = 0;
  let acc = 0;
  for (let i = 0; i < shape.length; i++) {
    if (i > 0) acc += distanceM(shape[i - 1][0], shape[i - 1][1], shape[i][0], shape[i][1]);
    const d = distanceM(lat, lng, shape[i][0], shape[i][1]);
    if (d < bestDist) {
      bestDist = d;
      bestAlong = acc;
    }
  }
  return bestAlong;
}

export default function TransitScreen() {
  const { pos, source, setSimulated, setMode } = useApp();
  const [journeyMode, setJourneyMode] = useState<JourneyMode>(null);
  const [lines, setLines] = useState<LineSummary[]>([]);
  const [line, setLine] = useState<Line | null>(null);
  const [busQuery, setBusQuery] = useState("");
  const [target, setTarget] = useState<Stop | null>(null);
  const [targetCode, setTargetCode] = useState("");
  const [tracking, setTracking] = useState(false);
  const [sim, setSim] = useState(false);
  const [prog, setProg] = useState<Progress | null>(null);
  const [busPos, setBusPos] = useState<{ lat: number; lng: number } | null>(null);
  const [waitPos, setWaitPos] = useState<{ lat: number; lng: number } | null>(null);
  const [busRemainingM, setBusRemainingM] = useState<number | null>(null);
  const [busArrived, setBusArrived] = useState(false);
  const [error, setError] = useState("");
  const said = useRef(new Set<string>());
  const lastNext = useRef<string | null>(null);
  const selection = useRef(0);
  const latest = useRef({ pos, source, target, journeyMode });
  latest.current = { pos, source, target, journeyMode };

  useEffect(() => { api.lines().then(setLines).catch((e) => setError(e.message)); }, []);

  function announce(key: string, text: string, kind: VibrationKind) {
    if (said.current.has(key)) return;
    said.current.add(key);
    const sev = kind === "stop" ? "critical" : kind === "approach" ? "high" : kind === "sos" ? "critical" : kind;
    say(text, sev, { dedupeMs: 0 });
    void vibrate(kind);
  }

  async function chooseLine(id: string, modeOverride?: JourneyMode) {
    const activeMode = modeOverride ?? journeyMode;
    setError("");
    try {
      const selected = await api.line(id);
      setLine(selected);
      setProg(null);
      setBusPos(null);
      setBusRemainingM(null);
      setBusArrived(false);

      if (activeMode === "board") {
        // Otobüse bineceğim: durak sormadan doğrudan kullanıcının konumuna doğru otobüs takibini başlat
        setTarget(null);
        setTargetCode("");
        said.current.clear();
        setSim(true);
        setTracking(true);
        say(`${selected.ref} otobüsü takip ediliyor. Konumunuza yaklaşınca haber vereceğim.`, "low", { dedupeMs: 0 });
      } else {
        setTarget(null);
        setTargetCode("");
        const detail = selected.estimated
          ? `${selected.stops.length} tahmini rota noktası var. Hedef numarasını seçebilirsiniz.`
          : selected.stops.length
            ? `${selected.stops.length} durak var. İneceğiniz durağı seçin.`
            : "Güzergâh krokisi açıldı.";
        say(`${selected.ref} hattı seçildi. ${detail}`, "low", { dedupeMs: 0 });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hat açılamadı.");
    }
  }

  function selectBusByNumber() {
    const q = busQuery.trim().toLowerCase();
    if (!q) {
      setError("Bineceğiniz otobüs numarasını yazın.");
      return;
    }
    const found =
      lines.find((l) => l.ref.toLowerCase() === q || l.id.toLowerCase() === q) ||
      lines.find((l) => l.ref.toLowerCase().includes(q) || l.name.toLowerCase().includes(q));
    if (!found) {
      setError(`"${busQuery.trim()}" numaralı otobüs hattı bulunamadı.`);
      say("Bu otobüs hattı bulunamadı.", "low", { dedupeMs: 0 });
      return;
    }
    void chooseLine(found.id, "board");
  }

  function selectTarget(stop: Stop) {
    selection.current += 1;
    latest.current.target = stop;
    setTarget(stop);
    setTargetCode(stop.code ?? String(stop.seq));
    setProg(null);
    setBusRemainingM(null);
    setBusArrived(false);
    setError("");
    const msg = journeyMode === "board"
      ? `Beklediğiniz durak ${stopLabel(stop)} olarak seçildi.`
      : `${stopLabel(stop)} hedef olarak seçildi.`;
    say(msg, "low", { dedupeMs: 0 });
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

  // Otobüsten ineceğim — durak yaklaşma ve iniş bildirimleri
  function handleAlight(p: Progress, targetSelection: number) {
    setProg(p);
    const t = p.target;
    if (line?.estimated) {
      if (t) {
        const d = t.direct_m ?? Infinity;
        const area = t.landmark ? ` ${t.landmark}.` : "";
        if (p.near_estimated_target || d <= 100) {
          announce(`estimate-stop-${targetSelection}-${t.id}`, `${t.name} durağına geldiniz.${area} Şimdi inin!`, "stop");
        } else if (d <= 280) {
          announce(`estimate-near-${targetSelection}-${t.id}`, `${t.name} çok yakın, ${spokenDistance(d)}. Düğmeye basın.`, "approach");
        } else if (d <= 500) {
          announce(`estimate-prep-${targetSelection}-${t.id}`, `${t.name} yaklaşıyor, hazırlanın.`, "medium");
        }
      }
      return false;
    }

    if (t && p.on_route && p.arrived) {
      announce(`arr-${targetSelection}-${t.id}`, `${t.name} durağına geldiniz. Şimdi inin!`, "stop");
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
      if (p.stops_until_target === 2) {
        announce(`two-${targetSelection}-${t.id}`, `${t.name} durağına iki durak kaldı.`, "medium");
      }
      if (p.stops_until_target === 1 && remaining < 450) {
        announce(`prep-${targetSelection}-${t.id}`, `Bir sonraki durak ${t.name}. Hazırlanın, düğmeye basın.`, "approach");
      }
      if (remaining < 150) {
        announce(`soon-${targetSelection}-${t.id}`, `${t.name} çok yakın, ${spokenDistance(remaining)}. Kapıya yönelin.`, "high");
      }
    }
    return false;
  }

  // Otobüse bineceğim — kullanıcının konumuna yaklaşan otobüsü takip etme
  function handleBoard(remainingM: number, lineId: string) {
    const cleanM = Math.max(0, Math.round(remainingM));
    setBusRemainingM(cleanM);
    const ref = line?.ref ?? "Otobüs";
    if (cleanM <= 40) {
      setBusArrived(true);
      announce(`board-arr-${lineId}`, `${ref} otobüsü konumunuza geldi! Şimdi binebilirsiniz.`, "stop");
      setTimeout(() => stop(true), 2500);
      return true;
    }
    if (cleanM <= 140) {
      announce(`board-soon-${lineId}`, `${ref} otobüsü yanaşmak üzere, ${spokenDistance(cleanM)}.`, "high");
    } else if (cleanM <= 280) {
      announce(`board-near-${lineId}`, `${ref} otobüsü çok yakın, ${spokenDistance(cleanM)}. Durağın önüne çıkın, el kaldırın.`, "approach");
    } else if (cleanM <= 520) {
      announce(`board-prep-${lineId}`, `${ref} otobüsü konumunuza yaklaşıyor, hazırlanın.`, "medium");
    }
    return false;
  }

  useEffect(() => {
    if (!tracking || !line) return;
    setMode("transit");
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const firstTarget = latest.current.target;

    // ── OTOBÜSE BİNECEĞİM TAKİP DÖNGÜSÜ (durak istemeden doğrudan kullanıcı konumuna) ──
    if (latest.current.journeyMode === "board") {
      const userPos = latest.current.pos;
      const hasShape = line.shape.length >= 2;
      const userAlong = hasShape ? closestDistAlongShape(line.shape, userPos.lat, userPos.lng) : 0;
      // Tel Ali'yi güzergâh üzerindeki bekleme noktasına yerleştir; otobüs 680 m geriden ona doğru gelsin
      const targetAlong = hasShape ? Math.max(680, userAlong) : 0;
      if (hasShape) {
        const [wLat, wLng] = pointAlong(line.shape, targetAlong);
        setWaitPos({ lat: wLat, lng: wLng });
      } else {
        setWaitPos({ lat: userPos.lat, lng: userPos.lng });
      }
      let busDist = hasShape ? Math.max(0, targetAlong - 680) : 0;
      let virtualRemaining = hasShape ? targetAlong - busDist : 680;

      const boardTick = async (advance: boolean) => {
        if (!active) return;
        const step = (SIM_STEP_M * TRACK_MS) / 1000;
        if (advance) {
          if (hasShape) {
            busDist = Math.min(targetAlong, busDist + step);
            virtualRemaining = Math.max(0, targetAlong - busDist);
          } else {
            virtualRemaining = Math.max(0, virtualRemaining - step);
          }
        }

        if (hasShape) {
          const [lat, lng] = pointAlong(line.shape, busDist);
          setBusPos({ lat, lng });
        } else {
          setBusPos({ lat: latest.current.pos.lat, lng: latest.current.pos.lng });
        }

        if (handleBoard(virtualRemaining, line.id)) return;
        timer = setTimeout(() => boardTick(true), TRACK_MS);
      };
      void boardTick(false);
      return () => {
        active = false;
        clearTimeout(timer);
        setBusPos(null);
        setWaitPos(null);
        setMode("idle");
      };
    }

    // ── OTOBÜSTEN İNECEĞİM TAKİP DÖNGÜSÜ ──
    const startIndex = firstTarget ? line.stops.findIndex((stop) => stop.id === firstTarget.id) - 3 : 0;
    let simDistance = line.stops[Math.max(0, startIndex)]?.dist_from_start_m ?? 0;

    const tick = async (advance: boolean) => {
      const { pos: current, source: currentSource, target: requestedTarget } = latest.current;
      const requestedSelection = selection.current;
      let p = current;
      if (sim) {
        if (advance) simDistance += (SIM_STEP_M * TRACK_MS) / 1000;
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
          if (handleAlight(progress, requestedSelection)) return;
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
  }, [tracking, sim, line?.id, journeyMode]);

  function start(simulated: boolean) {
    said.current.clear();
    lastNext.current = null;
    setError("");
    setProg(null);
    setBusRemainingM(null);
    setBusArrived(false);
    setSim(simulated);
    setTracking(true);
    if (journeyMode === "board") {
      say(`${line?.ref ?? "Otobüs"} takibi başladı. Durağınıza yaklaşınca haber vereceğim.`, "low", { dedupeMs: 0 });
    } else {
      say(target ? "Takip başladı. Seçtiğiniz hedefe yaklaşınca haber vereceğim." : "Takip başladı. Hedef numarasını yolculuk sırasında seçebilirsiniz.", "low", { dedupeMs: 0 });
    }
  }

  function stop(silent = false) {
    setTracking(false);
    setSimulated(null);
    setBusPos(null);
    setMode("idle");
    if (!silent) say("Takip durduruldu.", "low", { dedupeMs: 0 });
  }

  function returnToLines() {
    stop(true);
    setError("");
    setLine(null);
    setTarget(null);
    setBusRemainingM(null);
    setBusArrived(false);
  }

  function returnToModeMenu() {
    returnToLines();
    setBusQuery("");
    setJourneyMode(null);
  }

  // ─────────────────────────────────────────────
  //  1. BAŞLANGIÇ SEÇİMİ: BİNECEĞİM / İNECEĞİM
  // ─────────────────────────────────────────────
  if (!journeyMode) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen}>
        <Text style={styles.h1} accessibilityRole="header">Otobüs Asistanı</Text>
        <Text style={styles.muted}>Ne yapmak istiyorsunuz?</Text>
        <BigButton
          color="#0f9d58"
          label="🚌 Otobüse Bineceğim"
          hint="Beklediğim durağa otobüs ne zaman gelecek?"
          onPress={() => {
            setJourneyMode("board");
            say("Otobüse bineceğim seçildi. Bineceğiniz otobüs numarasını yazın veya listeden seçin.", "low", { dedupeMs: 0 });
          }}
        />
        <BigButton
          color={colors.brand}
          label="🛑 Otobüsten İneceğim"
          hint="İneceğim durağa yaklaşınca sesli ve titreşimli uyar"
          onPress={() => {
            setJourneyMode("alight");
            say("Otobüsten ineceğim seçildi. Bindiğiniz hattı seçin.", "low", { dedupeMs: 0 });
          }}
        />
      </ScrollView>
    );
  }

  // ─────────────────────────────────────────────
  //  2. HAT SEÇİM EKRANI
  // ─────────────────────────────────────────────
  if (!line) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen} keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          <Text style={[styles.h1, { flex: 1 }]} accessibilityRole="header">
            {journeyMode === "board" ? "Otobüse Bineceğim" : "Otobüsten İneceğim"}
          </Text>
          <BigButton style={{ minHeight: 40, paddingVertical: 6 }} color="#475569" label="← Geri" onPress={returnToModeMenu} />
        </View>
        <Text style={styles.muted}>
          {journeyMode === "board"
            ? "Beklediğiniz durak konumunuzdan alınacak. Bineceğiniz otobüs numarasını yazın veya seçin:"
            : "Bindiğiniz hattı seçin:"}
        </Text>
        {error ? <Text style={[styles.text, { color: "#fca5a5" }]} accessibilityLiveRegion="polite">{error}</Text> : null}

        {journeyMode === "board" ? (
          <Card>
            <Text style={[styles.text, { fontWeight: "700" }]}>Bineceğiniz otobüs numarası</Text>
            <View style={styles.row}>
              <TextInput
                accessibilityLabel="Otobüs numarası"
                value={busQuery}
                onChangeText={setBusQuery}
                onSubmitEditing={selectBusByNumber}
                placeholder="Örn: D1, 1, 2..."
                placeholderTextColor={colors.muted}
                style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, color: colors.text }}
              />
              <BigButton color="#0f9d58" label="Seç" onPress={selectBusByNumber} />
            </View>
          </Card>
        ) : null}

        {lines.map((item) => (
          <BigButton key={item.id} label={item.ref} hint={item.name} onPress={() => chooseLine(item.id)} />
        ))}
      </ScrollView>
    );
  }

  // ─────────────────────────────────────────────
  //  3A. OTOBÜSE BİNECEĞİM — KONUMA GÖRE TAKİP EKRANI
  // ─────────────────────────────────────────────
  if (journeyMode === "board") {
    const personPoint = waitPos ?? pos;
    const etaSec = busRemainingM != null ? Math.max(0, Math.round(busRemainingM / 8)) : null;
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen} keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          <Text style={[styles.h1, { flex: 1 }]} accessibilityRole="header">🚌 {line.ref} Bekleniyor</Text>
          <BigButton style={{ minHeight: 40, paddingVertical: 6 }} color="#475569" label="Hat değiştir" onPress={returnToLines} />
        </View>
        {error ? <Text style={[styles.text, { color: "#fca5a5" }]} accessibilityLiveRegion="polite">{error}</Text> : null}

        {tracking ? (
          <BigButton color="#dc2626" label="Takibi durdur" onPress={() => stop()} />
        ) : (
          <BigButton
            color="#0f9d58"
            label="Tekrar takip et"
            hint={`${line.ref} konumunuza yaklaşırken ses + güçlü titreşim`}
            onPress={() => start(true)}
          />
        )}

        <Card>
          <Text style={[styles.text, { fontWeight: "700" }]}>
            Konumunuz aktif ({source === "gps" ? "GPS" : "Konum"}) · Durak seçimi gerekmez
          </Text>
          {busRemainingM != null ? (
            <Text style={[styles.text, { fontWeight: "700", color: "#93c5fd" }]}>
              {line.ref} otobüsüne kalan mesafe: {spokenDistance(busRemainingM)}
              {etaSec != null && etaSec > 0 ? ` (~${etaSec < 60 ? `${etaSec} sn` : `${Math.ceil(etaSec / 60)} dk`})` : ""}
            </Text>
          ) : null}

          {busArrived ? (
            <View style={{ backgroundColor: "#16a34a", borderRadius: 10, padding: 10 }}>
              <Text style={[styles.text, { fontWeight: "800", color: "#fff" }]}>OTOBÜS KONUMUNUZA GELDİ — ŞİMDİ BİNİN!</Text>
            </View>
          ) : tracking && busRemainingM != null && busRemainingM <= 280 ? (
            <View style={{ backgroundColor: "#d97706", borderRadius: 10, padding: 10 }}>
              <Text style={[styles.text, { fontWeight: "800", color: "#fff" }]}>OTOBÜS YAKLAŞIYOR — HAZIRLANIN / EL KALDIRIN</Text>
            </View>
          ) : null}
        </Card>

        {line.shape.length >= 2 && waitPos ? (
          <View style={{ height: 260 }}>
            <LeafletMap
              lat={waitPos.lat}
              lng={waitPos.lng}
              busLat={busPos?.lat ?? null}
              busLng={busPos?.lng ?? null}
              line={line.id}
              personLabel="Beklediğiniz yer"
            />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  // ─────────────────────────────────────────────
  //  3B. OTOBÜSTEN İNECEĞİM — MEVCUT AKIŞ
  // ─────────────────────────────────────────────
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
        {!tracking ? <BigButton style={{ minHeight: 40, paddingVertical: 6 }} color="#475569" label="Hat değiştir" onPress={returnToLines} /> : null}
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
        {tracking && target && prog?.target?.id === target.id && (
          (line.estimated && (prog.near_estimated_target || (directDistance ?? Infinity) <= 100)) || (!line.estimated && prog.arrived)
        ) ? (
          <View style={{ backgroundColor: "#dc2626", borderRadius: 10, padding: 10 }}>
            <Text style={[styles.text, { fontWeight: "800", color: "#fff" }]}>İNECEĞİNİZ DURAK — ŞİMDİ İNİN!</Text>
          </View>
        ) : tracking && target && prog?.target?.id === target.id && (
          (line.estimated && (directDistance ?? Infinity) <= 280) || (!line.estimated && (prog.target.remaining_m ?? Infinity) <= 300)
        ) ? (
          <View style={{ backgroundColor: "#d97706", borderRadius: 10, padding: 10 }}>
            <Text style={[styles.text, { fontWeight: "800", color: "#fff" }]}>İNECEĞİNİZ DURAK YAKLAŞIYOR — DÜĞMEYE BASIN</Text>
          </View>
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
          {target ? (
            <LeafletMap
              lat={target.lat}
              lng={target.lng}
              busLat={pos.lat}
              busLng={pos.lng}
              line={line.id}
              personLabel="İneceğiniz durak"
            />
          ) : (
            <LeafletMap lat={pos.lat} lng={pos.lng} line={line.id} meAsBus />
          )}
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
