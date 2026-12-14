import { Platform } from "react-native";

// Telefonda test ederken bilgisayarın yerel ağ IP'sini verin: EXPO_PUBLIC_API_URL=http://192.168.1.20:8000
const fallback = Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://localhost:8000";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || fallback).replace(/\/$/, "");

// GPS alınamazsa (ör. masaüstü tarayıcı) kullanılan demo konumu: Erzincan merkez
export const DEMO_POSITION = { lat: 39.7482, lng: 39.4921 };

export const HEARTBEAT_MS = 8000;
// Canlı mod: bir kare biter bitmez (en az bu kadar arayla) sonraki kare gönderilir
export const LIVE_MIN_GAP_MS = 700;
// Çekildikten bu kadar sonra gelen sonuç bayattır; kullanıcı yer değiştirmiş olabilir, okunmaz
export const LIVE_STALE_MS = 7000;
// Bu süre boyunca başarılı analiz gelmezse kullanıcı sesli uyarılır
export const LIVE_SILENCE_ALERT_MS = 10000;
