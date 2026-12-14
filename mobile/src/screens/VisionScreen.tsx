import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { api } from "../api/client";
import type { Analysis } from "../api/types";
import { Banner, Button, ButtonRow, grow, Heading, ListRow, Rule, Screen, SeverityMark, StatusLine, T, TickFrame } from "../components/ui";
import { announceStatus, useTheme } from "../theme/ThemeContext";
import { SEV_TR, SPACE } from "../theme/tokens";
import { LIVE_ANALYSIS_MS, WS_URL } from "../config";
import { vibrate } from "../services/haptics";
import { say, stopSpeech } from "../services/speech";
import { useApp } from "../state/AppContext";

const DIR_TR: Record<string, string> = {
  front: "önde", front_left: "sol önde", front_right: "sağ önde", left: "solda", right: "sağda", unknown: "",
};
const MAPPABLE_TYPES = new Set([
  "construction", "pothole", "ice", "blocked_sidewalk", "flood",
  "snow_pile", "open_manhole", "tactile_broken", "fallen_hazard",
]);

export default function VisionScreen() {
  const { profile, pos, heading, setMode } = useApp();
  const t = useTheme();
  // Uygulama sesiyle okunmayan sonuçlar ekran okuyucuya ayrıca iletilir (çift okuma olmasın)
  const [spokenByApp, setSpokenByApp] = useState(true);
  const autoReadRef = useRef(t.settings.autoRead);
  autoReadRef.current = t.settings.autoRead;
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [mappedInfo, setMappedInfo] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const awaitingLiveRef = useRef(false);
  const lastSentRef = useRef(0);
  // Canlı moddaki zamanlayıcı her zaman güncel konumu kullansın
  const ctx = useRef({ profile, pos, heading });
  ctx.current = { profile, pos, heading };

  function applyAnalysis(
    a: Analysis,
    mappedRisks: { id: string; merged: boolean; report_count: number }[],
    isLive: boolean,
  ) {
    setResult(a);
    const merged = mappedRisks.filter((m) => m.merged).length;
    const added = mappedRisks.length - merged;
    setMappedInfo(
      mappedRisks.length
        ? `Ortak haritaya ${added} yeni risk eklendi${merged ? `, ${merged} mevcut bildirim güçlendirildi` : ""}.`
        : "",
    );
    // Canlı modda da gelen Türkçe uyarıyı seslendir (aynı cümle 6 sn içinde tekrarlanmaz).
    // "Otomatik oku" kapalıysa yalnızca yüksek ve kritik uyarılar seslendirilir.
    const urgent = a.max_severity === "high" || a.max_severity === "critical";
    const speak = Boolean(a.speech?.trim()) && (autoReadRef.current || urgent);
    if (speak) {
      say(a.speech.trim(), a.max_severity, { dedupeMs: isLive ? 6000 : 0 });
    }
    setSpokenByApp(speak);
    if (a.hazards.length) vibrate(a.max_severity);
  }

  async function send(uri: string, kind: "image" | "video" | "live", mime?: string) {
    const { profile, pos, heading } = ctx.current;
    if (!profile || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await api.analyze({
        uri, kind, mime, userId: profile.id, lat: pos.lat, lng: pos.lng, heading, share: profile.shareRisks,
      });
      applyAnalysis(res.analysis, res.mapped_risks, kind === "live");
    } catch (e: any) {
      setError(e.message || "Analiz başarısız");
      if (kind !== "live") say("Analiz yapılamadı. Lütfen bastonunuzla kontrol edin.", "medium");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function snap(kind: "image" | "live") {
    if (!cam.current) return;
    const photo = await cam.current.takePictureAsync({
      quality: 0.35,
      shutterSound: false,
      skipProcessing: true,
      base64: Platform.OS === "web",
    });
    if (!photo) return;
    const uri = Platform.OS === "web" && photo.base64 && !photo.uri.startsWith("data:")
      ? `data:image/jpeg;base64,${photo.base64}` : photo.uri;
    await send(uri, kind);
  }

  // Canlı mod: Gemini Live WebSocket oturumu üzerinden sürekli kare akışı
  useEffect(() => {
    setMode(live ? "vision" : "idle");
    if (!live) {
      wsRef.current?.close();
      wsRef.current = null;
      awaitingLiveRef.current = false;
      stopSpeech();
      setLiveStatus("");
      return;
    }

    const { profile } = ctx.current;
    if (!profile) return;

    setError("");
    setLiveStatus("Canlı akışa bağlanıyor…");
    say("Canlı analiz başladı.", "low", { dedupeMs: 0 });

    const url = `${WS_URL}/api/vision/live?user_id=${encodeURIComponent(profile.id)}&share=${profile.shareRisks}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;
    let timer: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    const sendLiveFrame = async () => {
      if (closed || !cam.current || ws.readyState !== WebSocket.OPEN) return;
      if (awaitingLiveRef.current && Date.now() - lastSentRef.current < 5500) return;
      awaitingLiveRef.current = true;
      lastSentRef.current = Date.now();
      try {
        const photo = await cam.current.takePictureAsync({
          quality: 0.25,
          shutterSound: false,
          skipProcessing: true,
          base64: true,
        });
        if (!photo?.base64 || closed || ws.readyState !== WebSocket.OPEN) {
          awaitingLiveRef.current = false;
          return;
        }
        const { pos, heading } = ctx.current;
        ws.send(JSON.stringify({
          type: "frame",
          data: photo.base64,
          lat: pos.lat,
          lng: pos.lng,
          heading,
        }));
      } catch {
        awaitingLiveRef.current = false;
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === "ready") {
          setLiveStatus(`● Canlı bağlı (${msg.provider}/${msg.model})`);
          sendLiveFrame();
          timer = setInterval(sendLiveFrame, LIVE_ANALYSIS_MS);
        } else if (msg.type === "analysis" && msg.analysis) {
          awaitingLiveRef.current = false;
          applyAnalysis(msg.analysis, msg.mapped_risks || [], true);
        } else if (msg.type === "warning") {
          setLiveStatus(`● ${msg.detail}`);
        } else if (msg.type === "error") {
          awaitingLiveRef.current = false;
          setError(msg.detail || "Canlı akış hatası");
        }
      } catch {
        awaitingLiveRef.current = false;
      }
    };

    ws.onerror = () => {
      awaitingLiveRef.current = false;
      setError("Canlı WebSocket bağlantısı kurulamadı.");
    };

    ws.onclose = () => {
      awaitingLiveRef.current = false;
      if (!closed) setLiveStatus("● Canlı bağlantı kapandı");
    };

    return () => {
      closed = true;
      if (timer) clearInterval(timer);
      awaitingLiveRef.current = false;
      ws.close();
      wsRef.current = null;
      setLiveStatus("");
    };
  }, [live]);

  async function pickMedia() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.7, videoMaxDuration: 30 });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    const isVideo = a.type === "video";
    say(isVideo ? "Video analiz ediliyor." : "Fotoğraf analiz ediliyor.", "low", { dedupeMs: 0 });
    await send(a.uri, isVideo ? "video" : "image", a.mimeType ?? undefined);
  }

  function replay() {
    if (!result?.speech?.trim()) return;
    stopSpeech();
    say(result.speech.trim(), result.max_severity, { dedupeMs: 0 });
  }

  const statusText = busy && !live ? "Analiz ediliyor, kamerayı sabit tutun." : liveStatus;
  useEffect(() => { announceStatus(statusText, t.screenReader); }, [statusText]);
  useEffect(() => { if (error) announceStatus(error, t.screenReader); }, [error]);
  useEffect(() => {
    if (result && !spokenByApp) announceStatus(`${SEV_TR[result.max_severity]} seviye. ${result.speech}`, t.screenReader);
  }, [result, spokenByApp]);

  if (!perm) return <View style={{ flex: 1, backgroundColor: t.c.paper }} />;

  const mapped = result ? result.hazards.filter((h) => MAPPABLE_TYPES.has(h.type)) : [];
  const critical = result?.max_severity === "critical";
  return (
    <Screen>
      <Heading>Çevre analizi</Heading>

      {/* Kamera önizlemesi görseldir; ekran okuyucu odağını meşgul etmez */}
      <TickFrame color={live ? t.c.accent : undefined} style={{ padding: 6 }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: 210, backgroundColor: t.c.paper2, overflow: "hidden", borderRadius: 2 }}
        >
          {perm.granted ? <CameraView ref={cam} style={{ flex: 1 }} facing="back" animateShutter={false} /> : null}
        </View>
      </TickFrame>

      {!perm.granted ? (
        <Button
          label="Kamera izni ver"
          hint="Çevre analizi için kameraya erişim ister"
          variant="primary"
          size="primary"
          onPress={requestPerm}
        />
      ) : null}

      <Button
        label={busy && !live ? "Analiz ediliyor…" : "Önümde ne var?"}
        hint="Tek fotoğraf çeker, sonucu sesli okur"
        sub={busy && !live ? undefined : "Tek fotoğraf çeker, sesli okur"}
        variant="primary"
        size="primary"
        busy={busy && !live}
        disabled={!perm.granted || busy || live}
        onPress={() => snap("image")}
      />
      <ButtonRow>
        <Button
          role="switch"
          checked={live}
          label={live ? "Canlı modu durdur" : "Canlı mod"}
          a11yLabel="Canlı mod"
          hint={`Açıkken ${LIVE_ANALYSIS_MS / 1000} saniyede bir analiz eder ve uyarıları okur`}
          variant={live ? "dangerLine" : "secondary"}
          disabled={!perm.granted}
          onPress={() => setLive((v) => !v)}
          style={grow}
        />
        <Button
          label="Galeriden yükle"
          hint="Fotoğraf veya video seçip analiz ettirir"
          variant="secondary"
          disabled={busy}
          onPress={pickMedia}
          style={grow}
        />
      </ButtonRow>

      {busy && !live ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.md }}>
          <ActivityIndicator color={t.c.accent} />
          <StatusLine text={statusText} />
        </View>
      ) : live ? (
        <StatusLine text={liveStatus || "Canlı mod açık."} tone={liveStatus.includes("bağlı") ? "live" : "warn"} />
      ) : null}
      {error ? <StatusLine text={error} tone="error" /> : null}

      {result ? (
        <View style={{ gap: SPACE.lg }}>
          {critical ? (
            <Banner tone="critical" title="Kritik tehlike" detail={result.speech} />
          ) : null}

          <TickFrame color={t.c.sev[result.max_severity]} style={{ padding: SPACE.lg, gap: SPACE.md }}>
            <View accessible accessibilityLabel={`Tehlike seviyesi: ${SEV_TR[result.max_severity]}`}>
              <T v="muted">Tehlike seviyesi</T>
              <SeverityMark severity={result.max_severity} size="lg" />
            </View>
            {!critical ? (
              <T v="lead" accessibilityLiveRegion={spokenByApp ? undefined : "polite"}>{result.speech}</T>
            ) : null}
          </TickFrame>

          <ButtonRow>
            <Button label="Tekrar dinle" hint="Son sonucu baştan okur" variant="secondary" onPress={replay} style={grow} />
            <Button label="Sesi durdur" hint="Şu an okunan uyarıyı keser" variant="secondary" onPress={stopSpeech} style={grow} />
          </ButtonRow>

          {mapped.length ? (
            <View>
              <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>Bulunanlar</T>
              {mapped.map((h, i) => {
                const dir = DIR_TR[h.direction] || "";
                const dist = h.distance_m ? `yaklaşık ${Math.round(h.distance_m)} metre` : "";
                const a11y = [h.label, SEV_TR[h.severity] + " seviye", dir, dist, `güven yüzde ${Math.round(h.confidence * 100)}`].filter(Boolean).join(", ");
                return (
                  <ListRow key={i} last={i === mapped.length - 1}>
                    <View accessible accessibilityLabel={a11y} style={{ flex: 1, gap: SPACE.xs }}>
                      <T v="lead" color={t.c.ink}>{h.label}</T>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: SPACE.lg, rowGap: SPACE.xs }}>
                        <SeverityMark severity={h.severity} />
                        {dir ? <T v="body" color={t.c.ink}>{dir}</T> : null}
                        {h.distance_m ? (
                          <T v="body" color={t.c.ink} style={{ fontVariant: ["tabular-nums"] }}>
                            {`~${Math.round(h.distance_m)}`}<T v="muted">{" m"}</T>
                          </T>
                        ) : null}
                        <T v="muted" style={{ fontVariant: ["tabular-nums"] }}>{`güven %${Math.round(h.confidence * 100)}`}</T>
                      </View>
                    </View>
                  </ListRow>
                );
              })}
            </View>
          ) : null}

          {result.summary ? <T v="body">{result.summary}</T> : null}
          {mappedInfo ? <T v="body" color={t.c.accent}>{mappedInfo}</T> : null}
          {result.provider === "mock" ? (
            <T v="body" color={t.c.sev.medium}>Demo sağlayıcı: bu gerçek bir görüntü analizi değil.</T>
          ) : null}
          <Rule />
          <T v="muted" style={{ fontVariant: ["tabular-nums"] }}>{`${result.provider}/${result.model}, ${result.latency_ms} ms`}</T>
        </View>
      ) : null}
    </Screen>
  );
}
