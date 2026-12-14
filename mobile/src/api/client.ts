import { File } from "expo-file-system";
import { Platform } from "react-native";
import { API_URL } from "../config";
import type { Analysis, Line, Progress, Risk, SosCall } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  // Ağ askıda kalırsa sonsuza dek beklemek yerine hata ver (kullanıcı sessiz kalmasın)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(API_URL + path, { ...init, signal: ctrl.signal });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(body.detail || `HTTP ${res.status}`, res.status);
    }
    return res.json();
  } catch (e: any) {
    if (e?.name === "AbortError") throw new ApiError(`Sunucu zamanında yanıt vermedi (${API_URL})`, 0);
    if (e instanceof ApiError) throw e;
    // Ağ hatası: hangi adrese ulaşılamadığını göster ki sorun hemen anlaşılsın
    console.warn(`[YolGozu] ${path} başarısız (${API_URL}):`, e?.message ?? e);
    throw new ApiError(`Sunucuya ulaşılamıyor: ${API_URL} (${e?.message ?? e})`, 0);
  } finally {
    clearTimeout(timer);
  }
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/**
 * Dosyayı FormData'ya platforma uygun biçimde ekler.
 * - web: Blob
 * - native: Expo 58'in fetch'i eski {uri,name,type} nesnesini desteklemiyor
 *   ("Unsupported FormDataPart implementation"). Dosya expo-file-system ile okunup
 *   {name, type, bytes()} olarak eklenir; Expo bunu çok parçalı gövdeye kendisi çevirir.
 */
async function appendFile(form: FormData, uri: string, mime: string, name: string) {
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    form.append("file", blob, name);
  } else {
    const file = new File(uri);
    form.append("file", { name, type: mime, bytes: () => file.bytes() } as any);
  }
}

export interface AnalyzeParams {
  uri: string;
  kind: "image" | "video" | "live";
  mime?: string;
  userId: string;
  lat?: number;
  lng?: number;
  heading?: number | null;
  share?: boolean;
}

export const api = {
  async analyze(p: AnalyzeParams): Promise<{ analysis: Analysis; mapped_risks: { id: string; merged: boolean; report_count: number }[] }> {
    const form = new FormData();
    const isVideo = p.kind === "video";
    await appendFile(form, p.uri, p.mime || (isVideo ? "video/mp4" : "image/jpeg"), isVideo ? "clip.mp4" : "frame.jpg");
    form.append("kind", p.kind);
    form.append("user_id", p.userId);
    form.append("share", String(p.share ?? true));
    if (p.lat != null && p.lng != null) {
      form.append("lat", String(p.lat));
      form.append("lng", String(p.lng));
    }
    if (p.heading != null) form.append("heading", String(p.heading));
    return request("/api/vision/analyze", { method: "POST", body: form }, isVideo ? 60000 : 25000);
  },
  heartbeat: (body: { user_id: string; name?: string; lat?: number; lng?: number; mode: string; phone?: string; emergency_contact?: string }) =>
    request<{ nearby_risks: Risk[] }>("/api/users/heartbeat", json(body)),
  sos: (body: { user_id: string; name?: string; lat?: number; lng?: number; note?: string }) => request<SosCall>("/api/sos", json(body)),
  sosStatus: (id: string) => request<SosCall>(`/api/sos/${id}`),
  reportRisk: (body: { user_id: string; type: string; label: string; severity: string; lat: number; lng: number }) =>
    request("/api/risks", json(body)),
  lines: () => request<Line[]>("/api/transit/lines"),
  line: (id: string) => request<Line>(`/api/transit/lines/${id}`),
  track: (body: { line_id: string; lat: number; lng: number; target_stop_id?: string }) => request<Progress>("/api/transit/track", json(body)),
};
