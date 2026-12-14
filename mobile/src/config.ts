import { Platform } from "react-native";

// Telefonda test ederken bilgisayarın yerel ağ IP'sini verin: EXPO_PUBLIC_API_URL=http://192.168.1.20:8000
const fallback = Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://localhost:8000";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || fallback).replace(/\/+$/, "");
export const WS_URL = API_URL.replace(/^http/, "ws");

// GPS alınamazsa (ör. masaüstü tarayıcı) kullanılan demo konumu: Erzincan merkez
export const DEMO_POSITION = { lat: 39.7482, lng: 39.4921 };

export const HEARTBEAT_MS = 8000;
export const LIVE_ANALYSIS_MS = 5000;
