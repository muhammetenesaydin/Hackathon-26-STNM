import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View } from "react-native";
import { api, ApiError } from "../api/client";
import type { Analysis } from "../api/types";
import { BigButton, Card, colors, SevPill, styles } from "../components/ui";
import { LIVE_MIN_GAP_MS, LIVE_SILENCE_ALERT_MS, LIVE_STALE_MS } from "../config";
import { vibrate } from "../services/haptics";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

const DIR_TR: Record<string, string> = {
  front: "önde", front_left: "sol önde", front_right: "sağ önde", left: "solda", right: "sağda", unknown: "",
};

export default function VisionScreen() {
  const { profile, pos, heading, setMode } = useApp();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null);
  const [mappedInfo, setMappedInfo] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  // Canlı moddaki zamanlayıcı her zaman güncel konumu kullansın
  const ctx = useRef({ profile, pos, heading });
  ctx.current = { profile, pos, heading };

  // Canlı mod durumu: son başarılı analiz zamanı ve kesinti uyarısı verildi mi
  const liveRef = useRef(false);
  const lastOk = useRef(0);
  const outageAnnounced = useRef(false);
  const [lastOkAt, setLastOkAt] = useState(0);

  function markOk() {
    lastOk.current = Date.now();
    setLastOkAt(lastOk.current);
    if (outageAnnounced.current) {
      outageAnnounced.current = false;
      say("Canlı analiz yeniden çalışıyor.", "medium", { dedupeMs: 0 });
    }
  }

  function announceOutage() {
    if (outageAnnounced.current) return;
    outageAnnounced.current = true;
    vibrate("high");
    say("Dikkat. Canlı analiz şu an yapılamıyor. Bastonunuzla kontrol edin.", "high", { dedupeMs: 0 });
  }

  /** Bir kareyi/dosyayı analiz eder. Canlı modda hata fırlatır, tek çekimde kullanıcıya okur. */
  async function send(uri: string, kind: "image" | "video" | "live", mime?: string, capturedAt = Date.now()) {
    const { profile, pos, heading } = ctx.current;
    if (!profile) return;
    if (kind !== "live" && busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await api.analyze({
        uri, kind, mime, userId: profile.id, lat: pos.lat, lng: pos.lng, heading, share: profile.shareRisks,
      });
      const a = res.analysis;
      setResult(a);
      const merged = res.mapped_risks.filter((m) => m.merged).length;
      const added = res.mapped_risks.length - merged;
      setMappedInfo(
        res.mapped_risks.length
          ? `Ortak haritaya ${added} yeni risk eklendi${merged ? `, ${merged} mevcut bildirim güçlendirildi` : ""}.`
          : "",
      );
      if (kind === "live") {
        markOk();
        // Sunucu canlı modda yalnızca teyitli tehlikeler için metin döner; bayat sonuç okunmaz
        const stale = Date.now() - capturedAt > LIVE_STALE_MS;
        if (a.speech && !stale && liveRef.current) {
          say(a.speech, a.max_severity, { dedupeMs: 10000 });
          vibrate(a.max_severity);
        }
      } else {
        say(a.speech, a.max_severity, { dedupeMs: 0 });
        if (a.hazards.length) vibrate(a.max_severity);
      }
    } catch (e: any) {
      if (kind === "live") throw e;
      setError(e.message || "Analiz başarısız");
      say("Analiz yapılamadı. Lütfen bastonunuzla kontrol edin.", "medium", { dedupeMs: 0 });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function capture(): Promise<string | null> {
    if (!cam.current) return null;
    const photo = await cam.current.takePictureAsync({ quality: 0.5, shutterSound: false, base64: Platform.OS === "web" });
    if (!photo) return null;
    return Platform.OS === "web" && photo.base64 && !photo.uri.startsWith("data:")
      ? `data:image/jpeg;base64,${photo.base64}` : photo.uri;
  }

  async function snap() {
    const uri = await capture();
    if (uri) await send(uri, "image");
  }

  // Canlı mod: bir kare biter bitmez sıradakini gönderir (kuyruk birikmez, sonuç hep güncel)
  useEffect(() => {
    liveRef.current = live;
    setMode(live ? "vision" : "idle");
    if (!live) return;
    say("Canlı analiz başladı.", "low", { dedupeMs: 0 });
    lastOk.current = Date.now();
    outageAnnounced.current = false;
    let cancelled = false;

    // Bekçi: istek askıda kalsa bile belirli süre sonuç gelmezse kullanıcı uyarılır
    const watchdog = setInterval(() => {
      if (Date.now() - lastOk.current > LIVE_SILENCE_ALERT_MS) announceOutage();
    }, 1000);

    (async () => {
      let failures = 0;
      while (!cancelled) {
        const started = Date.now();
        try {
          const uri = await capture();
          if (uri && !cancelled) await send(uri, "live", undefined, started);
          failures = 0;
        } catch (e) {
          // 503 = sunucuda GPU meşgul, kare atlandı: normal durum, sessizce devam
          if (!(e instanceof ApiError && e.status === 503)) {
            failures += 1;
            setError((e as Error).message || "Canlı analiz hatası");
            if (failures >= 2) announceOutage();
          }
        }
        const wait = Math.max(LIVE_MIN_GAP_MS, failures ? 2000 : 0) - (Date.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(watchdog);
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

  if (!perm) return <View style={styles.screen} />;
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.h1} accessibilityRole="header">Çevre Analizi</Text>
      <View style={{ height: 260, borderRadius: 16, overflow: "hidden", backgroundColor: "#000" }}>
        {perm.granted ? (
          <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
            <BigButton label="Kamera izni ver" onPress={requestPerm} />
          </View>
        )}
      </View>

      <BigButton
        label={busy && !live ? "Analiz ediliyor…" : "Önümde ne var?"}
        hint="Tek fotoğraf çekip sesli uyarı verir"
        disabled={!perm.granted || busy || live}
        onPress={() => snap()}
      />
      <View style={styles.row}>
        <BigButton
          style={{ flex: 1 }}
          color={live ? "#dc2626" : "#0f9d58"}
          label={live ? "Canlıyı durdur" : "Canlı mod"}
          hint={live && lastOkAt ? `son analiz ${Math.max(0, Math.round((Date.now() - lastOkAt) / 1000))} sn önce` : "sürekli analiz"}
          disabled={!perm.granted}
          onPress={() => setLive((v) => !v)}
        />
        <BigButton style={{ flex: 1 }} color="#475569" label="Video / Foto" hint="Galeriden yükle" disabled={busy} onPress={pickMedia} />
      </View>

      {busy ? <ActivityIndicator color={colors.text} /> : null}
      {error ? <Card><Text style={[styles.text, { color: "#fca5a5" }]}>{error}</Text></Card> : null}

      {result ? (
        <Card>
          <View style={styles.row}>
            <SevPill severity={result.max_severity} />
            <Text style={styles.muted}>{result.provider}/{result.model} · {result.latency_ms} ms</Text>
          </View>
          <Text style={[styles.text, { fontWeight: "700" }]} accessibilityLiveRegion="polite">{result.speech}</Text>
          {result.summary ? <Text style={styles.muted}>{result.summary}</Text> : null}
          {result.hazards.map((h, i) => (
            <View key={i} style={[styles.row, { marginTop: 4 }]}>
              <SevPill severity={h.severity} />
              <Text style={[styles.text, { flex: 1 }]}>
                {h.label} {DIR_TR[h.direction]}{h.distance_m ? ` · ~${Math.round(h.distance_m)} m` : ""} · %{Math.round(h.confidence * 100)}
              </Text>
            </View>
          ))}
          {mappedInfo ? <Text style={[styles.muted, { color: "#86efac" }]}>{mappedInfo}</Text> : null}
          {result.provider === "mock" ? (
            <Text style={[styles.muted, { color: "#fcd34d" }]}>Uyarı: Demo (mock) sağlayıcı — gerçek görüntü analizi değil.</Text>
          ) : null}
        </Card>
      ) : null}
    </ScrollView>
  );
}
