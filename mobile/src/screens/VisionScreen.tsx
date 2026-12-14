import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View } from "react-native";
import { api } from "../api/client";
import type { Analysis } from "../api/types";
import { BigButton, Card, colors, SevPill, styles } from "../components/ui";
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
    // Canlı modda da gelen Türkçe uyarıyı seslendir (aynı cümle 6 sn içinde tekrarlanmaz)
    if (a.speech?.trim()) {
      say(a.speech.trim(), a.max_severity, { dedupeMs: isLive ? 6000 : 0 });
    }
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
    const photo = await cam.current.takePictureAsync({ quality: 0.6, shutterSound: false, base64: Platform.OS === "web" });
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

  if (!perm) return <View style={styles.screen} />;
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.scrollScreen}
      showsVerticalScrollIndicator
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.h1} accessibilityRole="header">Çevre Analizi</Text>
      <View style={{ height: 220, borderRadius: 16, overflow: "hidden", backgroundColor: "#000" }}>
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
        onPress={() => snap("image")}
      />
      <View style={styles.row}>
        <BigButton
          style={{ flex: 1 }}
          color={live ? "#dc2626" : "#0f9d58"}
          label={live ? "Canlıyı durdur" : "Canlı mod"}
          hint={`${LIVE_ANALYSIS_MS / 1000} sn'de bir analiz`}
          disabled={!perm.granted}
          onPress={() => setLive((v) => !v)}
        />
        <BigButton style={{ flex: 1 }} color="#475569" label="Video / Foto" hint="Galeriden yükle" disabled={busy} onPress={pickMedia} />
      </View>

      {busy ? <ActivityIndicator color={colors.text} /> : null}
      {liveStatus ? <Text style={[styles.muted, { color: "#86efac" }]}>{liveStatus}</Text> : null}
      {error ? <Card><Text style={[styles.text, { color: "#fca5a5" }]}>{error}</Text></Card> : null}

      {result ? (
        <Card>
          <View style={styles.row}>
            <SevPill severity={result.max_severity} />
            <Text style={styles.muted}>{result.provider}/{result.model} · {result.latency_ms} ms</Text>
          </View>
          <Text style={[styles.text, { fontWeight: "700" }]} accessibilityLiveRegion="polite">{result.speech}</Text>
          {result.summary ? <Text style={styles.muted}>{result.summary}</Text> : null}
          {result.hazards
            .filter((h) => MAPPABLE_TYPES.has(h.type))
            .map((h, i) => (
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
