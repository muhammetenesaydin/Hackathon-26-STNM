import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, View } from "react-native";
import { api } from "../api/client";
import type { Line, LineSummary, Progress, Stop } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { Banner, Button, ButtonRow, Field, grow, Heading, ListRow, Readout, Rule, Screen, StatusLine, T, TickFrame } from "../components/ui";
import { useTheme } from "../theme/ThemeContext";
import { SPACE } from "../theme/tokens";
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
  return stop.landmark ? `${stop.name}, ${stop.landmark}` : stop.name;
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
  const t = useTheme();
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

  const gpsText = source === "gps" ? "GPS hazır" : source === "simulation" ? "Simülasyon çalışıyor" : "GPS bekleniyor, şu an demo konum";
  const gpsTone = source === "gps" ? "live" : source === "simulation" ? "warn" : "muted";

  /** Harita görseldir; bilgiler ekranda metin olarak da var. */
  const mapBox = (h: number, node: React.ReactNode) => (
    <TickFrame style={{ padding: 6 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: h }}>
        {node}
      </View>
    </TickFrame>
  );

  // ─────────────────────────────────────────────
  //  1. BAŞLANGIÇ SEÇİMİ: BİNECEĞİM / İNECEĞİM
  // ─────────────────────────────────────────────
  if (!journeyMode) {
    return (
      <Screen>
        <Heading>Otobüs asistanı</Heading>
        <StatusLine text={`Konum: ${gpsText}`} tone={gpsTone} />
        <T v="lead">Ne yapmak istiyorsunuz?</T>
        <Button
          variant="primary"
          size="primary"
          label="Otobüse bineceğim"
          hint="Bineceğiniz otobüs konumunuza yaklaşınca sesli ve titreşimli haber verir"
          sub="Otobüs yaklaşınca haber verir"
          onPress={() => {
            setJourneyMode("board");
            say("Otobüse bineceğim seçildi. Bineceğiniz otobüs numarasını yazın veya listeden seçin.", "low", { dedupeMs: 0 });
          }}
          style={{ minHeight: 88 }}
        />
        <Button
          variant="secondary"
          size="primary"
          label="Otobüsten ineceğim"
          hint="İneceğiniz durağa yaklaşınca sesli ve titreşimli uyarır"
          sub="Durağınıza yaklaşınca uyarır"
          onPress={() => {
            setJourneyMode("alight");
            say("Otobüsten ineceğim seçildi. Bindiğiniz hattı seçin.", "low", { dedupeMs: 0 });
          }}
          style={{ minHeight: 88 }}
        />
      </Screen>
    );
  }

  // ─────────────────────────────────────────────
  //  2. HAT SEÇİM EKRANI
  // ─────────────────────────────────────────────
  if (!line) {
    return (
      <Screen keyboard>
        <View style={{ alignItems: "flex-start" }}>
          <Button label="Geri" a11yLabel="Geri, işlem seçimine dön" size="min" variant="quiet" onPress={returnToModeMenu} />
        </View>
        <Heading>{journeyMode === "board" ? "Otobüse bineceğim" : "Otobüsten ineceğim"}</Heading>
        <T v="body">
          {journeyMode === "board"
            ? "Beklediğiniz yer konumunuzdan alınır. Otobüs numarasını yazın veya listeden seçin."
            : "Bindiğiniz hattı seçin."}
        </T>
        {error ? <StatusLine text={error} tone="error" /> : null}

        {journeyMode === "board" ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: SPACE.md }}>
            <Field
              inline
              label="Otobüs numarası"
              value={busQuery}
              onChangeText={setBusQuery}
              onSubmitEditing={selectBusByNumber}
              placeholder="Örneğin D1"
              autoCapitalize="characters"
              returnKeyType="search"
            />
            <Button variant="primary" label="Seç" a11yLabel="Bu numaralı otobüsü seç" onPress={selectBusByNumber} />
          </View>
        ) : null}

        <View>
          <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>Hatlar</T>
          {lines.map((item, i) => (
            <ListRow
              key={item.id}
              last={i === lines.length - 1}
              a11yLabel={`${item.ref} hattı, ${item.name}`}
              hint={journeyMode === "board" ? "Bu otobüsü takip etmeye başlar" : "Bu hattın duraklarını açar"}
              onPress={() => chooseLine(item.id)}
            >
              <T v="display" color={t.c.ink} style={{ minWidth: 64, fontVariant: ["tabular-nums"] }}>{item.ref}</T>
              <T v="body" style={{ flex: 1 }}>{item.name}</T>
            </ListRow>
          ))}
        </View>
      </Screen>
    );
  }

  // ─────────────────────────────────────────────
  //  3A. OTOBÜSE BİNECEĞİM — KONUMA GÖRE TAKİP EKRANI
  // ─────────────────────────────────────────────
  if (journeyMode === "board") {
    const etaSec = busRemainingM != null ? Math.max(0, Math.round(busRemainingM / 8)) : null;
    const etaText = etaSec != null && etaSec > 0 ? (etaSec < 60 ? `yaklaşık ${etaSec} saniye` : `yaklaşık ${Math.ceil(etaSec / 60)} dakika`) : "";
    return (
      <Screen keyboard>
        <View style={{ alignItems: "flex-start" }}>
          <Button label="Hat değiştir" a11yLabel="Hat değiştir, hat listesine dön" size="min" variant="quiet" onPress={returnToLines} />
        </View>
        <Heading>{`${line.ref} bekleniyor`}</Heading>
        <StatusLine text={`Konum: ${gpsText}. Durak seçmeniz gerekmez.`} tone={gpsTone} />
        {error ? <StatusLine text={error} tone="error" /> : null}

        {busArrived ? (
          <Banner tone="found" title="Otobüs geldi, şimdi binin" detail={`${line.ref} konumunuzda.`} />
        ) : tracking && busRemainingM != null && busRemainingM <= 280 ? (
          <Banner tone="medium" title="Otobüs yaklaşıyor" detail="Durağın önüne çıkın ve el kaldırın." />
        ) : null}

        {busRemainingM != null ? (
          <TickFrame style={{ padding: SPACE.lg, gap: SPACE.xs }}>
            <Readout label={`${line.ref} otobüsüne kalan mesafe`} value={String(busRemainingM)} unit="m" />
            {etaText ? <T v="body" color={t.c.ink}>{etaText}</T> : null}
          </TickFrame>
        ) : null}

        {tracking ? (
          <Button variant="dangerLine" size="primary" label="Takibi durdur" onPress={() => stop()} />
        ) : (
          <Button
            variant="primary"
            size="primary"
            label="Tekrar takip et"
            hint={`${line.ref} konumunuza yaklaşırken sesli ve güçlü titreşimli uyarır`}
            onPress={() => start(true)}
          />
        )}

        {line.shape.length >= 2 && waitPos
          ? mapBox(260, (
            <LeafletMap
              lat={waitPos.lat}
              lng={waitPos.lng}
              busLat={busPos?.lat ?? null}
              busLng={busPos?.lng ?? null}
              line={line.id}
              personLabel="Beklediğiniz yer"
            />
          ))
          : null}
      </Screen>
    );
  }

  // ─────────────────────────────────────────────
  //  3B. OTOBÜSTEN İNECEĞİM — MEVCUT AKIŞ
  // ─────────────────────────────────────────────
  if (line.tracking_available === false && line.route_image_url) {
    return (
      <Screen>
        <Heading>{line.name}</Heading>
        <T v="body">{line.data_note}</T>
        {line.published_stops?.length ? (
          <T v="body" color={t.c.ink}>{`Tarifedeki duraklar: ${line.published_stops.join(", ")}.`}</T>
        ) : null}
        <TickFrame style={{ padding: 6 }}>
          <Image
            accessibilityLabel={`${line.ref} hattı güzergâh krokisi`}
            source={{ uri: line.route_image_url }}
            style={{ width: "100%", aspectRatio: 1.35, backgroundColor: t.c.paper2 }}
            resizeMode="contain"
            onError={() => setError("Güzergâh görseli yüklenemedi. Kaynak sayfadan açabilirsiniz.")}
          />
        </TickFrame>
        {error ? <StatusLine text={error} tone="error" /> : null}
        {line.source_url ? <Button role="link" label="Hat haritasının kaynağını aç" onPress={() => openSource(line.source_url)} /> : null}
        {line.stop_source_url ? <Button role="link" label="Durak tarifesinin kaynağını aç" onPress={() => openSource(line.stop_source_url)} /> : null}
        <Button variant="quiet" label="Hat listesine dön" onPress={returnToLines} />
      </Screen>
    );
  }

  const gpsEnabled = Boolean(line.verified || line.estimated);
  const directDistance = prog?.target?.direct_m;
  const onTarget = tracking && target && prog?.target?.id === target.id;
  const arrivedNow = onTarget && (
    (line.estimated && (prog!.near_estimated_target || (directDistance ?? Infinity) <= 100)) || (!line.estimated && prog!.arrived)
  );
  const approachingNow = onTarget && !arrivedNow && (
    (line.estimated && (directDistance ?? Infinity) <= 280) || (!line.estimated && (prog!.target!.remaining_m ?? Infinity) <= 300)
  );
  const remainingShown = onTarget && (line.estimated ? directDistance != null : prog!.target!.remaining_m != null);
  return (
    <Screen keyboard>
      {!tracking ? (
        <View style={{ alignItems: "flex-start" }}>
          <Button label="Hat değiştir" a11yLabel="Hat değiştir, hat listesine dön" size="min" variant="quiet" onPress={returnToLines} />
        </View>
      ) : null}
      <View accessible accessibilityRole="header" accessibilityLabel={`${line.ref} hattı, ${line.name}`} style={{ gap: 2 }}>
        <T v="statement" style={{ fontVariant: ["tabular-nums"] }}>{line.ref}</T>
        <T v="lead">{line.name}</T>
      </View>
      <StatusLine
        text={tracking ? (sim ? "Takip: simülasyon" : `Takip: GPS. ${gpsText}`) : `Konum: ${gpsText}`}
        tone={tracking ? (sim ? "warn" : "live") : gpsTone}
      />
      {line.estimated ? <T v="muted">{line.data_note}</T>
        : !line.verified ? <T v="muted">Demo hattı, yalnızca simülasyon.</T> : null}
      {error ? <StatusLine text={error} tone="error" /> : null}

      {arrivedNow ? (
        <Banner tone="critical" title="İneceğiniz durak, şimdi inin" detail={target ? stopLabel(target) : undefined} />
      ) : approachingNow ? (
        <Banner tone="medium" title="İneceğiniz durak yaklaşıyor" detail="Düğmeye basın ve kapıya yönelin." />
      ) : null}

      {tracking ? (
        <Button variant="dangerLine" size="primary" label="Takibi durdur" onPress={() => stop()} />
      ) : (
        <ButtonRow>
          {gpsEnabled ? (
            <Button
              style={grow}
              variant="primary"
              label="GPS ile takip et"
              hint={source === "gps" ? "Gerçek konumunuzla takip eder. Hedefi sonra da seçebilirsiniz" : "Telefon konumu bekleniyor"}
              disabled={source !== "gps"}
              onPress={() => start(false)}
            />
          ) : null}
          <Button
            style={grow}
            variant="secondary"
            label="Simülasyonla dene"
            hint={target?.kind === "estimate_off_shape" ? "Bu hedef yalnızca GPS ile izlenir" : "Otobüs hareketini demo olarak oynatır"}
            disabled={target?.kind === "estimate_off_shape"}
            onPress={() => start(true)}
          />
        </ButtonRow>
      )}

      <TickFrame color={target ? t.c.accent : undefined} style={{ padding: SPACE.lg, gap: SPACE.sm }}>
        <T v="muted" accessibilityRole="header">{line.estimated ? "Seçili hedef" : "İneceğiniz durak"}</T>
        <T v="title" accessibilityLiveRegion="polite">
          {target ? stopLabel(target) : "Henüz seçilmedi"}
        </T>
        {!target ? <T v="body">Hedefi yolculuk sırasında da seçebilirsiniz.</T> : null}
        {remainingShown ? (
          <Readout
            label={line.estimated ? "Kuş uçuşu mesafe" : "Kalan yol"}
            value={String(Math.round(line.estimated ? directDistance ?? 0 : prog!.target!.remaining_m ?? 0))}
            unit="m"
          />
        ) : null}
        {tracking && !line.estimated && prog?.next_stop ? (
          <T v="body" color={t.c.ink}>{`Sıradaki durak: ${prog.next_stop.name}`}</T>
        ) : null}
        {tracking && sim && target?.kind === "estimate_off_shape" ? (
          <T v="muted">Bu hedef krokinin dışında. Yakınlık uyarısı için GPS takibini kullanın.</T>
        ) : null}
      </TickFrame>

      {line.estimated ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: SPACE.md }}>
          <Field
            inline
            label="Hedef numarası"
            value={targetCode}
            onChangeText={setTargetCode}
            inputMode="numeric"
            maxLength={3}
            onSubmitEditing={selectByCode}
            placeholder="Örneğin 12"
          />
          <Button variant="primary" label="Hedefi seç" onPress={selectByCode} />
        </View>
      ) : null}

      {tracking
        ? mapBox(240, target ? (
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
        ))
        : null}

      {line.stops.length ? (
        <View>
          <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>
            {line.estimated ? "Rota noktaları" : "Duraklar"}
          </T>
          {line.stops.map((st, i) => {
            const on = target?.id === st.id;
            // Kodlu noktaların adı numarayı zaten içerir; numara yalnızca kodsuz duraklarda başa yazılır
            const num = st.code ? null : String(st.seq);
            return (
              <ListRow
                key={st.id}
                last={i === line.stops.length - 1}
                selected={on}
                a11yLabel={`${num ? `${num}. ` : ""}${stopLabel(st)}${on ? ", seçili hedef" : ""}`}
                hint={on ? undefined : "Bu durağı hedef olarak seçer"}
                onPress={() => selectTarget(st)}
              >
                {num ? <T v="lead" color={on ? t.c.accent : t.c.muted} style={{ minWidth: 40, fontVariant: ["tabular-nums"] }}>{num}</T> : null}
                <T v="body" color={t.c.ink} style={{ flex: 1 }}>{stopLabel(st)}</T>
                {on ? <T v="small" color={t.c.accent} style={{ fontWeight: t.weight.strong }}>Hedef</T> : null}
              </ListRow>
            );
          })}
        </View>
      ) : null}
      {line.route_image_url ? (
        <>
          <Rule />
          <Button role="link" label="Orijinal güzergâh krokisini aç" onPress={() => openSource(line.route_image_url)} />
        </>
      ) : null}
    </Screen>
  );
}
