import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import type { Severity } from "../api/types";

/**
 * Titreşim dili. Her olayın kendine ait, sayarak ayırt edilebilen bir deseni var:
 *
 *  tap       kısa tek dokunuş        düğme / seçim onayı
 *  done      iki hafif dokunuş        analiz tamamlandı, engel yok
 *  medium    1 güçlü                  dikkat gerektiren tehlike
 *  high      2 güçlü                  yüksek risk
 *  critical  3 güçlü                  kritik risk
 *  approach  1 uzun + 1 kısa (başarı) inilecek durağa yaklaşılıyor
 *  arrive    3 başarı                  durağa varıldı, inin
 *  sos       uzun-uzun-uzun           yardım çağrısı gönderildi
 *  error     uyarı                     işlem başarısız / bağlantı yok
 *
 * "Yalnızca tehlikeler" ayarında tap ve done titreşmez.
 */
export type HapticEvent = Severity | "tap" | "done" | "approach" | "arrive" | "sos" | "error" | "stop";

const WEB: Record<HapticEvent, number[]> = {
  tap: [30],
  done: [40, 80, 40],
  low: [40],
  medium: [250],
  high: [250, 120, 250],
  critical: [250, 120, 250, 120, 250],
  approach: [400, 120, 80],
  arrive: [120, 100, 120, 100, 120],
  stop: [120, 100, 120, 100, 120],
  sos: [600, 200, 600, 200, 600],
  error: [80, 60, 80],
};

let mode: "all" | "hazards" | "off" = "all";
export function configureHaptics(m: typeof mode) {
  mode = m;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function repeat(n: number, fn: () => Promise<void>, gap = 220) {
  for (let i = 0; i < n; i++) {
    await fn();
    if (i < n - 1) await pause(gap);
  }
}

export async function haptic(ev: HapticEvent) {
  if (mode === "off") return;
  if (mode === "hazards" && (ev === "tap" || ev === "done" || ev === "low")) return;
  if (Platform.OS === "web") {
    (navigator as any).vibrate?.(WEB[ev]);
    return;
  }
  const heavy = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  try {
    switch (ev) {
      case "tap":
      case "low":
        return await Haptics.selectionAsync();
      case "done":
        return await repeat(2, () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), 120);
      case "medium":
        return await heavy();
      case "high":
        return await repeat(2, heavy);
      case "critical":
        return await repeat(3, heavy);
      case "approach":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      case "arrive":
      case "stop":
        return await repeat(3, success, 180);
      case "sos":
        return await repeat(3, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error), 450);
      case "error":
        return await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    /* cihaz titreşimi desteklemiyor */
  }
}

/** Geriye uyumlu ad. */
export const vibrate = haptic;
