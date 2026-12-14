import * as Speech from "expo-speech";
import { AccessibilityInfo, Platform } from "react-native";
import type { Severity } from "../api/types";

/**
 * Tek sesli bildirim kanalı (anons servisi).
 *
 * Mesaj türleri:
 * - "feedback": kullanıcının kendi işleminin sonucu ("Analiz başladı", "Durak seçildi").
 *   Kullanıcı bir şey yaptığı için her zaman okunur.
 * - "info": kendiliğinden gelen bilgi ("Durak geçildi", yakındaki düşük risk).
 * - "hazard": tehlike uyarısı.
 * info ve hazard, kullanıcının "bildirim seviyesi" tercihine göre süzülür.
 *
 * Çakışma kuralı (TalkBack / VoiceOver açıkken):
 * - feedback ve yüksek altındaki mesajlar ekran okuyucunun kendi sırasına verilir
 *   (announceForAccessibility). Böylece ekran okuyucu ile uygulamanın sesi üst üste binmez.
 * - Yüksek ve kritik tehlikeler beklememeli: uygulamanın sesiyle, düşük öncelikli konuşmayı
 *   keserek okunur.
 * Ekran okuyucu kapalıyken her şey uygulamanın sesiyle (expo-speech) okunur.
 */

export type MessageKind = "feedback" | "info" | "hazard";

const RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2, critical: 3 };
const MIN_RANK = { all: 0, important: 1, critical: 2 } as const;

let cfg = {
  verbosity: "important" as keyof typeof MIN_RANK,
  rate: 1.0,
  repeatMs: 10000,
  screenReader: false,
};
export function configureAnnouncer(c: typeof cfg) {
  cfg = c;
}
export const isScreenReaderMode = () => cfg.screenReader;

let speakingRank = -1;
const lastSaid = new Map<string, number>();

export interface AnnounceOptions {
  kind?: MessageKind;
  severity?: Severity;
  /** Aynı metin bu süre içinde tekrar okunmaz. Verilmezse: feedback 0, diğerleri kullanıcı ayarı. */
  dedupeMs?: number;
}

export function announce(text: string, opts: AnnounceOptions = {}) {
  if (!text) return;
  const kind = opts.kind ?? "info";
  const severity = opts.severity ?? "low";
  const rank = RANK[severity];

  if (kind !== "feedback" && rank < MIN_RANK[cfg.verbosity]) return;

  const now = Date.now();
  const dedupe = opts.dedupeMs ?? (kind === "feedback" ? 0 : cfg.repeatMs);
  if (dedupe > 0 && now - (lastSaid.get(text) ?? 0) < dedupe) return;
  lastSaid.set(text, now);

  const urgent = kind === "hazard" && rank >= RANK.high;
  if (cfg.screenReader && !urgent && Platform.OS !== "web") {
    AccessibilityInfo.announceForAccessibility(text);
    return;
  }

  if (speakingRank >= 0 && rank > speakingRank) Speech.stop();
  else if (speakingRank > rank) return; // daha önemli bir uyarı okunuyor
  speakingRank = rank;
  Speech.speak(text, {
    language: "tr-TR",
    rate: cfg.rate,
    onDone: () => { speakingRank = -1; },
    onStopped: () => { speakingRank = -1; },
    onError: () => { speakingRank = -1; },
  });
}

/** Geriye uyumlu kısa yol: tehlike/uyarı seviyesiyle okur. */
export function say(text: string, severity: Severity = "low", opts: { dedupeMs?: number; kind?: MessageKind } = {}) {
  announce(text, { severity, kind: opts.kind ?? (severity === "low" ? "info" : "hazard"), dedupeMs: opts.dedupeMs });
}

/** Ayarlar ekranındaki "örnek dinle" için: süzgeçsiz, doğrudan uygulama sesiyle. */
export function preview(text: string) {
  Speech.stop();
  speakingRank = -1;
  Speech.speak(text, { language: "tr-TR", rate: cfg.rate });
}

export const stopSpeech = () => {
  speakingRank = -1;
  Speech.stop();
};

/**
 * Uygulamanın tüm sabit sesli mesajları tek yerde: tutarlı, kısa, aynı kalıpta.
 * Tehlike cümleleri sunucuda doğrulanmış verilerden kurulur (vlm_service/schema.build_speech).
 */
export const MSG = {
  analysisStarted: "Analiz başladı.",
  analysisDone: "Analiz tamamlandı.",
  analysisFailed: "Analiz yapılamadı. Bastonunuzla kontrol edin.",
  noObstacle: "Önünüzde belirgin bir engel görünmüyor.",
  liveStarted: "Canlı takip başladı.",
  liveStopped: "Canlı takip durdu.",
  liveDown: "Dikkat. Canlı analiz şu an yapılamıyor. Bastonunuzla kontrol edin.",
  liveBack: "Canlı analiz yeniden çalışıyor.",
  mediaAnalyzing: (video: boolean) => (video ? "Video analiz ediliyor." : "Fotoğraf analiz ediliyor."),
  cameraNeeded: "Kamera izni gerekiyor.",
  serverLost: "Sunucu bağlantısı kesildi.",
  serverBack: "Sunucu bağlantısı yeniden kuruldu.",
  sosConfirm: "Yardım çağrısı gönderilsin mi? Onaylamak için Evet, yardım çağır düğmesine dokunun.",
  sosSent: "Yardım çağrınız gönderildi. Konumunuz iletildi. Yerinizde kalın.",
  sosFailed: "Çağrı gönderilemedi. 112'yi arayın.",
  sosCancelled: "Yardım çağrısı gönderilmedi.",
  reportSent: "Bildiriminiz haritaya eklendi. Teşekkürler.",
  noNearby: "Yakınınızda bildirilmiş risk yok.",
};
