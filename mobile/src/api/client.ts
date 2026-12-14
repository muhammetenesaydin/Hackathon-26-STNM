import { Platform } from "react-native";
import { API_URL } from "../config";
import type { Analysis, Line, LineSummary, Progress, Risk, SosCall } from "./types";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API_URL + path, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Dosyayı FormData'ya Expo SDK 58 WinterCG fetch ile uyumlu biçimde ekler. */
async function appendFile(form: FormData, uri: string, mime: string, name: string) {
  const res = await fetch(uri);
  if (Platform.OS === "web") {
    const blob = await res.blob();
    form.append("file", blob, name);
  } else {
    const bytes = new Uint8Array(await res.arrayBuffer());
    form.append("file", { name, type: mime, bytes: async () => bytes } as any);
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
    return request("/api/vision/analyze", { method: "POST", body: form });
  },
  heartbeat: (body: { user_id: string; name?: string; lat?: number; lng?: number; mode: string; phone?: string; emergency_contact?: string }) =>
    request<{ nearby_risks: Risk[] }>("/api/users/heartbeat", json(body)),
  sos: (body: { user_id: string; name?: string; lat?: number; lng?: number; note?: string }) => request<SosCall>("/api/sos", json(body)),
  sosStatus: (id: string) => request<SosCall>(`/api/sos/${id}`),
  reportRisk: (body: { user_id: string; type: string; label: string; severity: string; lat: number; lng: number }) =>
    request("/api/risks", json(body)),
  lines: () => request<LineSummary[]>("/api/transit/lines"),
  line: (id: string) => request<Line>(`/api/transit/lines/${id}`),
  track: (body: { line_id: string; lat: number; lng: number; target_stop_id?: string }) => request<Progress>("/api/transit/track", json(body)),
};
