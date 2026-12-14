import * as Speech from "expo-speech";
import type { Severity } from "../api/types";

/**
 * Öncelikli sesli uyarı modülü.
 * - Kritik/yüksek uyarı, konuşmakta olan düşük öncelikli mesajı keser.
 * - Aynı mesaj kısa süre içinde tekrar okunmaz (canlı modda gürültüyü önler).
 */
const RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2, critical: 3 };
let speakingRank = -1;
const lastSaid = new Map<string, number>();

export function say(text: string, severity: Severity = "low", opts: { dedupeMs?: number } = {}) {
  if (!text) return;
  const now = Date.now();
  const dedupe = opts.dedupeMs ?? 15000;
  if (now - (lastSaid.get(text) ?? 0) < dedupe) return;
  lastSaid.set(text, now);

  const rank = RANK[severity];
  if (speakingRank >= 0 && rank > speakingRank) Speech.stop();
  else if (speakingRank > rank) return; // daha önemli bir uyarı okunuyor
  speakingRank = rank;
  Speech.speak(text, {
    language: "tr-TR",
    rate: severity === "critical" ? 1.1 : 1.0,
    onDone: () => { speakingRank = -1; },
    onStopped: () => { speakingRank = -1; },
    onError: () => { speakingRank = -1; },
  });
}

export const stopSpeech = () => {
  speakingRank = -1;
  Speech.stop();
};
