import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import type { Severity } from "../api/types";

export type VibrationKind = Severity | "approach" | "stop" | "sos";

/** Risk ve durak yaklaşma seviyesine göre ayırt edilebilir titreşim desenleri. */
const WEB_PATTERNS: Record<VibrationKind, number[]> = {
  low: [40],
  medium: [140],
  approach: [220, 100, 220, 100, 220],
  high: [250, 100, 250, 100, 250],
  critical: [400, 100, 400, 100, 400],
  stop: [300, 90, 300, 90, 300, 90, 300, 90, 450],
  sos: [600, 200, 600],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Kullanıcı ayarı: titreşim kapatılabilir; kritik uyarı, iniş ve SOS titreşimleri her zaman çalışır. */
const ALWAYS_ON: ReadonlySet<VibrationKind> = new Set<VibrationKind>(["critical", "stop", "sos"]);
let hapticsEnabled = true;
export function setHapticsEnabled(on: boolean) { hapticsEnabled = on; }

export async function vibrate(kind: VibrationKind) {
  if (!hapticsEnabled && !ALWAYS_ON.has(kind)) return;
  if (Platform.OS === "web") {
    (navigator as any).vibrate?.(WEB_PATTERNS[kind]);
    return;
  }
  try {
    switch (kind) {
      case "low":
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case "medium":
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      case "approach": {
        // Hedef durağa yaklaşırken: 3 güçlü darbe
        for (let i = 0; i < 3; i++) {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          await sleep(170);
        }
        return;
      }
      case "stop": {
        // İneceğiniz durak: cepte bile kaçırılmayacak 5 güçlü art arda darbe
        for (let i = 0; i < 5; i++) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          await sleep(110);
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          await sleep(150);
        }
        return;
      }
      default: {
        // yüksek/kritik/SOS: art arda güçlü uyarılar
        const n = kind === "high" ? 3 : 4;
        for (let i = 0; i < n; i++) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          await sleep(220);
        }
      }
    }
  } catch {
    /* titreşim desteklenmiyor */
  }
}
