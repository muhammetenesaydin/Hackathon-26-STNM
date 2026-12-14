import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import type { Severity } from "../api/types";

/** Risk seviyesine göre ayırt edilebilir titreşim desenleri. Web'de navigator.vibrate kullanılır. */
const WEB_PATTERNS: Record<Severity | "stop" | "sos", number[]> = {
  low: [40],
  medium: [120],
  high: [200, 100, 200],
  critical: [400, 100, 400, 100, 400],
  stop: [150, 80, 150],
  sos: [600, 200, 600],
};

export async function vibrate(kind: Severity | "stop" | "sos") {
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
      case "stop":
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      default: {
        // yüksek/kritik/SOS: art arda güçlü uyarılar
        const n = kind === "high" ? 2 : 3;
        for (let i = 0; i < n; i++) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }
  } catch {
    /* titreşim desteklenmiyor */
  }
}
