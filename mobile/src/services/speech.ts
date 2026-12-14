import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import { Platform } from "react-native";
import type { Severity } from "../api/types";
import { API_URL } from "../config";

/**
 * Öncelikli sesli uyarı modülü (Edge-TTS Türkçe kadın sesi: tr-TR-EmelNeural).
 * - Backend `/api/tts/voice.mp3` MP3 akışını çalar; hata/çevrimdışı durumda `expo-speech` yedeğine düşer.
 * - Sadece DAHA YÜKSEK öncelikli uyarı konuşmakta olan mesajı keser (canlı modda cümlelerin yarıda kesilmesini önler).
 */
const RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2, critical: 3 };
let speakingRank = -1;
let speakingUntil = 0;
let audioModePromise: Promise<void> | null = null;
let currentPlayer: AudioPlayer | null = null;
let currentWebAudio: HTMLAudioElement | null = null;
const lastSaid = new Map<string, number>();
/**
 * Her durdurmada artar. Ses hazırlanırken (ses modu, MP3 indirme) "Sesi durdur" denirse
 * hazırlanan ses eski kuşaktan kalır ve çalınmaz.
 */
let generation = 0;

function ensureAudioMode(): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  if (!audioModePromise) {
    audioModePromise = setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }
  return audioModePromise;
}

function stopCurrentPlayback() {
  generation++;
  try {
    currentPlayer?.pause();
    currentPlayer?.remove();
  } catch {
    // ignore
  }
  currentPlayer = null;
  if (currentWebAudio) {
    try {
      currentWebAudio.pause();
      currentWebAudio.src = "";
    } catch {
      // ignore
    }
    currentWebAudio = null;
  }
  Speech.stop();
}

function fallbackLocalSpeak(text: string, severity: Severity, gen: number) {
  if (gen !== generation) return;
  Speech.speak(text, {
    language: "tr-TR",
    rate: severity === "critical" ? 1.1 : 1.0,
    onDone: () => { speakingRank = -1; },
    onStopped: () => { speakingRank = -1; },
    onError: () => { speakingRank = -1; },
  });
}

export function say(text: string, severity: Severity = "low", opts: { dedupeMs?: number } = {}) {
  const clean = text?.trim();
  if (!clean) return;

  const now = Date.now();
  if (speakingRank >= 0 && now > speakingUntil) speakingRank = -1;

  const dedupe = opts.dedupeMs ?? 15000;
  if (now - (lastSaid.get(clean) ?? 0) < dedupe) return;

  const rank = RANK[severity];
  // Konuşma sürerken yalnızca KRİTİK uyarı mevcut konuşmayı keser; diğerleri cümleyi yarıda bırakmaz
  if (speakingRank >= 0) {
    if (rank === RANK.critical && speakingRank < RANK.critical) stopCurrentPlayback();
    else return;
  }

  const gen = generation;
  lastSaid.set(clean, now);
  speakingRank = rank;
  speakingUntil = now + 6000;

  const rate = severity === "critical" ? "+22%" : "+15%";
  const url = `${API_URL}/api/tts/voice.mp3?text=${encodeURIComponent(clean.slice(0, 500))}&rate=${encodeURIComponent(rate)}`;

  if (Platform.OS === "web") {
    try {
      const audio = new Audio(url);
      currentWebAudio = audio;
      audio.onended = () => { speakingRank = -1; };
      audio.onerror = () => fallbackLocalSpeak(clean, severity, gen);
      audio.play().catch(() => fallbackLocalSpeak(clean, severity, gen));
    } catch {
      fallbackLocalSpeak(clean, severity, gen);
    }
    return;
  }

  ensureAudioMode().then(() => {
    if (gen !== generation) return; // hazırlanırken durduruldu
    try {
      const player = createAudioPlayer({ uri: url }, { downloadFirst: true });
      currentPlayer = player;
      let started = false;

      player.addListener("playbackStatusUpdate", (status) => {
        if (gen !== generation) {
          // Durdurulduktan sonra yüklenen ses asla başlamaz
          if (currentPlayer === player) currentPlayer = null;
          try { player.pause(); player.remove(); } catch { /* ignore */ }
          return;
        }
        if (status.isLoaded && !started && currentPlayer === player) {
          started = true;
          try { player.play(); } catch { fallbackLocalSpeak(clean, severity, gen); }
        }
        if (status.didJustFinish) {
          speakingRank = -1;
          if (currentPlayer === player) {
            currentPlayer = null;
            try { player.remove(); } catch { /* ignore */ }
          }
        }
      });

      // Zaten yüklüyse hemen başlat
      try { player.play(); } catch { /* loaded listener başlatacak */ }
    } catch {
      fallbackLocalSpeak(clean, severity, gen);
    }
  });
}

export const stopSpeech = () => {
  speakingRank = -1;
  stopCurrentPlayback();
};
