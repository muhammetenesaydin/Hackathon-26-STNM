import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View } from "react-native";
import { api } from "../api/client";
import type { Analysis } from "../api/types";
import { BigButton, Card, colors, SevPill, styles } from "../components/ui";
import { LIVE_ANALYSIS_MS } from "../config";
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
      const a = res.analysis;
      setResult(a);
      const merged = res.mapped_risks.filter((m) => m.merged).length;
      const added = res.mapped_risks.length - merged;
      setMappedInfo(
        res.mapped_risks.length
          ? `Ortak haritaya ${added} yeni risk eklendi${merged ? `, ${merged} mevcut bildirim güçlendirildi` : ""}.`
          : "",
      );
      // Canlı modda "önünüz açık" gibi bilgileri tekrar tekrar okuma
      if (kind !== "live" || a.hazards.length) say(a.speech, a.max_severity, { dedupeMs: kind === "live" ? 12000 : 0 });
      if (a.hazards.length) vibrate(a.max_severity);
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

  // Canlı mod: belirli aralıkla kare gönder
  useEffect(() => {
    setMode(live ? "vision" : "idle");
    if (!live) return;
    say("Canlı analiz başladı.", "low", { dedupeMs: 0 });
    const t = setInterval(() => snap("live").catch(() => {}), LIVE_ANALYSIS_MS);
    return () => clearInterval(t);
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
