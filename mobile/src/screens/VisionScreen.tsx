import { CameraView, useCameraPermissions, type CameraPictureOptions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { api } from "../api/client";
import type { Analysis } from "../api/types";
import { Banner, Button, ButtonRow, grow, Heading, ListRow, Rule, Screen, SeverityMark, StatusLine, T, TickFrame } from "../components/ui";
import { announceStatus, useTheme } from "../theme/ThemeContext";
import { SEV_TR, SPACE } from "../theme/tokens";
import { LIVE_ANALYSIS_MS, WS_URL } from "../config";
import { vibrate } from "../services/haptics";
import { startLiveVision } from "../services/liveVision";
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
  const cameraReady = useRef(false);
  const takingPicture = useRef(false);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [mappedInfo, setMappedInfo] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  // Canlı moddaki zamanlayıcı her zaman güncel konumu kullansın
  const ctx = useRef({ profile, pos, heading });
  ctx.current = { profile, pos, heading };

  const setCamera = useCallback((camera: CameraView | null) => {
    cam.current = camera;
    cameraReady.current = false;
  }, []);

  const takePicture = useCallback(async (options: CameraPictureOptions) => {
    const camera = cam.current;
    if (!camera || !cameraReady.current || takingPicture.current) return;

    takingPicture.current = true;
    try {
      return await camera.takePictureAsync(options);
    } finally {
      takingPicture.current = false;
    }
  }, []);

  const applyAnalysis = useCallback((
    a: Analysis,
    mappedRisks: { id: string; merged: boolean; report_count: number }[],
    isLive: boolean,
  ) => {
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
  }, []);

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
    const photo = await takePicture({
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

  const liveProfileId = profile?.id;
  const shareLiveRisks = profile?.shareRisks;

  useEffect(() => {
    if (!live || !liveProfileId) return;

    setMode("vision");
    setError("");
    setLiveStatus("Canlı akışa bağlanıyor…");
    say("Canlı analiz başladı.", "low", { dedupeMs: 0 });

    const stopLiveVision = startLiveVision({
      url: `${WS_URL}/api/vision/live?user_id=${encodeURIComponent(liveProfileId)}&share=${shareLiveRisks}`,
      intervalMs: LIVE_ANALYSIS_MS,
      captureFrame: async () => {
        const photo = await takePicture({
          quality: 0.25,
          shutterSound: false,
          skipProcessing: true,
          base64: true,
        });
        if (!photo?.base64) return null;

        const { pos, heading } = ctx.current;
        return { data: photo.base64, lat: pos.lat, lng: pos.lng, heading };
      },
      onEvent: (event) => {
        switch (event.type) {
          case "ready":
            setError("");
            setLiveStatus(`● Canlı bağlı (${event.provider}/${event.model})`);
            break;
          case "analysis":
            setError("");
            applyAnalysis(event.analysis, event.mapped_risks ?? [], true);
            break;
          case "warning":
            setLiveStatus(`● ${event.detail}`);
            break;
          case "error":
            setError(event.detail || "Canlı akış hatası");
            break;
          case "reconnecting":
            setLiveStatus(event.timedOut
              ? "Canlı analiz zaman aşımına uğradı. Yeniden bağlanıyor…"
              : "Canlı bağlantı kesildi. Yeniden bağlanıyor…");
            break;
          case "stopped":
            setError(event.detail);
            setLive(false);
            break;
        }
      },
    });

    return () => {
      stopLiveVision();
      stopSpeech();
      setMode("idle");
      setLiveStatus("");
    };
  }, [live, liveProfileId, shareLiveRisks, setMode, takePicture, applyAnalysis]);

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
          {perm.granted ? (
            <CameraView
              ref={setCamera}
              onCameraReady={() => { cameraReady.current = true; }}
              style={{ flex: 1 }}
              facing="back"
              animateShutter={false}
            />
          ) : null}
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
          hint={`Çekimler arasında en az ${LIVE_ANALYSIS_MS / 1000} saniye bekler ve analiz sonuçlarını okur`}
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
