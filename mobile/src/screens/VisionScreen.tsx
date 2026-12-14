import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { api, ApiError } from "../api/client";
import type { Analysis, Hazard } from "../api/types";
import { ago, Button, ListRow, Notice, ScreenTitle, Section, SeverityTag, ToggleButton, Txt, useTheme } from "../components/ui";
import { LIVE_SILENCE_ALERT_MS, LIVE_STALE_MS } from "../config";
import { haptic } from "../services/haptics";
import { announce, MSG } from "../services/speech";
import { useApp } from "../state/AppContext";
import { useSettings } from "../state/SettingsContext";
import { SEVERITY, space } from "../theme/tokens";

const DIR_TR: Record<string, string> = {
  front: "önünüzde", front_left: "sol önünüzde", front_right: "sağ önünüzde",
  left: "solunuzda", right: "sağınızda", unknown: "yakınınızda",
};

/** Bir tehlikenin ekranda ve ekran okuyucuda aynı okunan tek cümlesi. */
export function hazardSentence(h: Hazard) {
  const dist = h.distance_m ? `, yaklaşık ${Math.round(h.distance_m)} metre` : "";
  return `${h.label}, ${DIR_TR[h.direction] ?? "yakınınızda"}${dist}.`;
}

type Status = "idle" | "busy" | "live" | "noCamera";

export default function VisionScreen() {
  const { profile, pos, heading, setMode } = useApp();
  const { settings } = useSettings();
  const { p } = useTheme();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [view, setView] = useState<"home" | "result">("home");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null);
  const [resultAt, setResultAt] = useState(0);
  const [mappedInfo, setMappedInfo] = useState("");
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  const busyRef = useRef(false);
  const ctx = useRef({ profile, pos, heading });
  ctx.current = { profile, pos, heading };

  const liveRef = useRef(false);
  const lastOk = useRef(0);
  const outageAnnounced = useRef(false);
  const intervalRef = useRef(settings.liveInterval);
  intervalRef.current = settings.liveInterval;

  // "x saniye önce" metinleri güncel kalsın (ekran okuyucuya duyurulmaz)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  function markOk() {
    lastOk.current = Date.now();
    if (outageAnnounced.current) {
      outageAnnounced.current = false;
      announce(MSG.liveBack, { kind: "info", severity: "medium" });
    }
  }

  function announceOutage() {
    if (outageAnnounced.current) return;
    outageAnnounced.current = true;
    haptic("error");
    announce(MSG.liveDown, { kind: "hazard", severity: "high", dedupeMs: 0 });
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
      setResultAt(Date.now());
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
          announce(a.speech, { kind: "hazard", severity: a.max_severity });
          haptic(a.max_severity);
        }
      } else if (a.hazards.length) {
        announce(a.speech, { kind: "hazard", severity: a.max_severity, dedupeMs: 0 });
        haptic(a.max_severity);
      } else {
        // Kullanıcı istedi: "engel yok" sonucu her zaman söylenir
        announce(a.speech || MSG.noObstacle, { kind: "feedback" });
        haptic("done");
      }
    } catch (e: any) {
      if (kind === "live") throw e;
      setError(e.message || "Analiz başarısız");
      haptic("error");
      announce(MSG.analysisFailed, { kind: "feedback" });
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

  async function analyzeNow() {
    haptic("tap");
    announce(MSG.analysisStarted, { kind: "feedback" });
    try {
      const uri = await capture();
      if (uri) await send(uri, "image");
    } catch (e: any) {
      setError(e?.message || "Fotoğraf çekilemedi");
      announce(MSG.analysisFailed, { kind: "feedback" });
    }
  }

  // Canlı mod: bir kare biter bitmez (en az ayardaki aralıkla) sıradakini gönderir
  useEffect(() => {
    liveRef.current = live;
    setMode(live ? "vision" : "idle");
    if (!live) return;
    announce(MSG.liveStarted, { kind: "feedback" });
    lastOk.current = Date.now();
    outageAnnounced.current = false;
    let cancelled = false;

    const watchdog = setInterval(() => {
      if (Date.now() - lastOk.current > LIVE_SILENCE_ALERT_MS + intervalRef.current) announceOutage();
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
        const wait = Math.max(intervalRef.current, failures ? 2000 : 0) - (Date.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(watchdog);
    };
  }, [live]);

  function toggleLive() {
    haptic("tap");
    if (live) announce(MSG.liveStopped, { kind: "feedback" });
    setLive((v) => !v);
  }

  async function pickMedia() {
    haptic("tap");
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.7, videoMaxDuration: 30 });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    const isVideo = a.type === "video";
    announce(MSG.mediaAnalyzing(isVideo), { kind: "feedback" });
    await send(a.uri, isVideo ? "video" : "image", a.mimeType ?? undefined);
  }

  function replay() {
    if (!result) return;
    announce(result.speech || MSG.noObstacle, { kind: "feedback" });
  }

  if (!perm) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  const granted = perm.granted;
  const status: Status = !granted ? "noCamera" : busy && !live ? "busy" : live ? "live" : "idle";
  const statusText = {
    idle: "Hazır. Analiz için aşağıdaki düğmeyi kullanın.",
    busy: "Analiz ediliyor, lütfen bekleyin.",
    live: `Canlı takip açık. ${lastOk.current ? `Son analiz ${ago(lastOk.current)}.` : "İlk kare bekleniyor."}`,
    noCamera: "Kamera izni verilmedi. Analiz için kamera gerekir.",
  }[status];

  // Kamera: analiz için gereklidir ama görsel bir zorunluluk değildir. Ekran okuyucudan gizlenir.
  const camera = granted ? (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={settings.showPreview
        ? { height: 180, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: p.border }
        : { height: 2, opacity: 0.01, overflow: "hidden" }}
    >
      <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
    </View>
  ) : null;

  if (view === "result" && result) {
    return (
      <ResultView
        result={result}
        resultAt={resultAt}
        mappedInfo={mappedInfo}
        shareOn={!!profile?.shareRisks}
        onBack={() => setView("home")}
        onReplay={replay}
        camera={camera}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
      <ScreenTitle>Çevre Asistanı</ScreenTitle>

      <View accessible accessibilityLabel={`Durum: ${statusText}`}>
        <Txt variant="small" color={p.muted}>Durum</Txt>
        <Txt weight="700">{statusText}</Txt>
      </View>

      {!granted ? (
        <Button variant="primary" size="primary" label="Kamera iznini ver" hint="Kamera izni penceresini açar" onPress={requestPerm} />
      ) : (
        <>
          <Button
            variant="primary"
            size="primary"
            label={busy && !live ? "Analiz ediliyor…" : "Çevreyi analiz et"}
            detail="Tek fotoğraf çeker ve sonucu okur"
            busy={busy && !live}
            disabled={live}
            hint={live ? "Canlı takip açıkken kullanılamaz" : undefined}
            onPress={analyzeNow}
          />
          <ToggleButton
            on={live}
            onVariant="danger"
            labelOn="Canlı takibi durdur"
            labelOff="Canlı takibi başlat"
            detail={live ? "Yürürken sürekli analiz ediliyor" : "Yürürken sürekli analiz eder, yalnızca tehlikeleri okur"}
            onPress={toggleLive}
          />
        </>
      )}
      <Button label="Fotoğraf veya video seç" detail="Galeriden bir dosyayı analiz eder" disabled={busy && !live} onPress={pickMedia} />

      {error ? (
        <Notice tone="error" title="Analiz yapılamadı">
          <Txt>{error}</Txt>
        </Notice>
      ) : null}

      {result ? (
        <Section title="Son analiz">
          <ListRow
            a11yLabel={`${SEVERITY[result.max_severity].label}. ${result.speech || MSG.noObstacle} ${ago(resultAt)}.`}
            hint="Ayrıntılı sonucu açar"
            onPress={() => setView("result")}
          >
            {result.hazards.length ? <SeverityTag severity={result.max_severity} /> : null}
            <Txt weight="700">{result.speech || MSG.noObstacle}</Txt>
            <Txt variant="small" color={p.muted}>{ago(resultAt)} · Ayrıntılar için dokunun</Txt>
          </ListRow>
        </Section>
      ) : null}

      {camera}
    </ScrollView>
  );
}

function ResultView({ result, resultAt, mappedInfo, shareOn, onBack, onReplay, camera }: {
  result: Analysis; resultAt: number; mappedInfo: string; shareOn: boolean;
  onBack: () => void; onReplay: () => void; camera: React.ReactNode;
}) {
  const { p } = useTheme();
  // Kritik ve yüksek riskler önce (sunucu da sıralar; burada garanti altına alınır)
  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  const hazards = [...result.hazards].sort((a, b) => rank[a.severity] - rank[b.severity]);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
      <Button variant="quiet" label="Geri" a11yLabel="Geri, Çevre Asistanı" onPress={onBack} />
      <ScreenTitle sub={ago(resultAt)}>Analiz sonucu</ScreenTitle>

      <View accessible accessibilityLabel={`${hazards.length ? SEVERITY[result.max_severity].label + ". " : ""}${result.speech || MSG.noObstacle}`}>
        {hazards.length ? <SeverityTag severity={result.max_severity} /> : null}
        <Txt variant="title">{result.speech || MSG.noObstacle}</Txt>
      </View>
      <Button label="Sonucu tekrar dinle" onPress={onReplay} />

      {result.provider === "mock" ? (
        <Notice tone="warn" title="Demo sonuç">
          Bu sonuç deneme verisidir, gerçek görüntü analizi değildir.
        </Notice>
      ) : null}

      <Section title={hazards.length ? `Tespit edilenler (${hazards.length})` : "Tespit edilenler"}>
        {hazards.length ? (
          hazards.map((h, i) => (
            <ListRow key={i} a11yLabel={`${SEVERITY[h.severity].label}. ${hazardSentence(h)} ${h.advice}`}>
              <SeverityTag severity={h.severity} />
              <Txt weight="700">{hazardSentence(h)}</Txt>
              {h.advice ? <Txt>{h.advice}</Txt> : null}
            </ListRow>
          ))
        ) : (
          <Txt>{MSG.noObstacle}</Txt>
        )}
        <Txt variant="small" color={p.muted}>
          Mesafe yalnızca görüntüden güvenilir biçimde tahmin edilebildiğinde ve "yaklaşık" olarak verilir.
        </Txt>
      </Section>

      <Section title="Ortak harita">
        <Txt>
          {!shareOn
            ? "Paylaşım kapalı. Tespitleriniz haritaya eklenmez. Ayarlar ekranından açabilirsiniz."
            : mappedInfo || "Bu analizden haritaya eklenen risk yok. Geçici nesneler (araç, yaya) ve düşük seviyeli tespitler eklenmez."}
        </Txt>
      </Section>
      {camera}
    </ScrollView>
  );
}
