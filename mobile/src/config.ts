import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Sunucu adresi sırası:
 * 1. EXPO_PUBLIC_API_URL (mobile/.env) — ör. uzak sunucu
 * 2. Expo Go ile açıldıysa: Expo'nun bağlandığı bilgisayarın IP'si (telefon aynı ağdaysa API de oradadır)
 * 3. Web: sayfanın açıldığı makine; Android emülatör: 10.0.2.2
 */
function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // Expo Go'da Metro'nun adresi birkaç yerde bulunabilir; ilk dolu olanı kullan
  const candidates = [
    Constants.expoConfig?.hostUri, // "192.168.1.20:8081"
    (Constants.expoGoConfig as any)?.debuggerHost,
    Constants.linkingUri, // "exp://192.168.1.20:8081/--/"
  ];
  const host = candidates
    .map((c) => c?.replace(/^[a-z]+:\/\//, "").split(/[:/]/)[0])
    .find((h) => h && h !== "localhost" && h !== "127.0.0.1");
  if (Platform.OS !== "web" && host) return `http://${host}:8000`;
  if (Platform.OS === "web" && typeof window !== "undefined") return `http://${window.location.hostname}:8000`;
  return Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://localhost:8000";
}

export const API_URL = resolveApiUrl().replace(/\/$/, "");
console.log("[YolGozu] API_URL =", API_URL, "| hostUri =", Constants.expoConfig?.hostUri, "| linkingUri =", Constants.linkingUri);

// GPS alınamazsa (ör. masaüstü tarayıcı) kullanılan demo konumu: Erzincan merkez
export const DEMO_POSITION = { lat: 39.7482, lng: 39.4921 };

export const HEARTBEAT_MS = 8000;
// Canlı mod: bir kare biter bitmez (en az bu kadar arayla) sonraki kare gönderilir
export const LIVE_MIN_GAP_MS = 700;
// Çekildikten bu kadar sonra gelen sonuç bayattır; kullanıcı yer değiştirmiş olabilir, okunmaz
export const LIVE_STALE_MS = 7000;
// Bu süre boyunca başarılı analiz gelmezse kullanıcı sesli uyarılır
export const LIVE_SILENCE_ALERT_MS = 10000;
