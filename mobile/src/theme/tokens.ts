/* Hallmark · redesign: full · scope: app · theme: Vantage (by request) · vantage: terrain/steel
 * critique: Vantage lends its blue-black ground, steel ink, one lime signal, corner-tick frames and
 * tabular figures; the theme's light display weight is raised (400–600) and body set at 18 for low vision.
 * waive: Geologica → system sans (app scope allows a system face; no font download or new dependency).
 * waive: severity hues (amber, orange, red) beyond the single lime — safety states need them, and each
 * is always paired with text and a bar-count marker, never colour alone.
 *
 * Tüm renkler ve tipografi buradan gelir; ekranlarda sabit renk yazılmaz.
 * Kontrast (paper üzerinde): ink 17.3:1, ink2 11.5:1, muted 8.7:1, lime 15:1, critical 7.2:1, çerçeve (rule2) 3.9:1
 */
import type { Severity } from "../api/types";

export interface Palette {
  paper: string;   // zemin
  paper2: string;  // sessiz bant, giriş kuyuları
  paper3: string;  // seçili sekme, basılı durum
  ink: string;     // başlıklar ve önemli metin
  ink2: string;    // gövde metni
  muted: string;   // birimler ve ikincil metin
  rule: string;    // ince çizgi
  rule2: string;   // köşe işaretleri, ikincil düğme çerçevesi
  accent: string;  // lime: birincil eylem, canlı, bulundu
  accentHi: string;
  accentInk: string;
  focus: string;
  sev: Record<Severity, string>;
  sevInk: string;  // dolu tehlike bandının üzerindeki koyu metin
  danger: string;  // SOS ve durdurma
  dangerDeep: string;
}

/** Vantage · steel: mavi-siyah zemin, çelik mürekkep, tek lime sinyal (oklch değerlerinden hex). */
export const vantage: Palette = {
  paper: "#04090c",
  paper2: "#091015",
  paper3: "#111a1f",
  ink: "#ebeff2",
  ink2: "#bdc6ca",
  muted: "#a3adb2",
  rule: "#20282c",
  rule2: "#66737a",
  accent: "#bcf053",
  accentHi: "#ccfc76",
  accentInk: "#0f1703",
  focus: "#bcf053",
  sev: { low: "#bdc6ca", medium: "#f5b83d", high: "#ff8a3d", critical: "#ff6b5f" },
  sevInk: "#0a0d0f",
  danger: "#ff6b5f",
  dangerDeep: "#3a0f0c",
};

/** Yüksek kontrast: saf siyah zemin, beyaz mürekkep, belirgin çizgiler. */
export const vantageHC: Palette = {
  paper: "#000000",
  paper2: "#000000",
  paper3: "#1a1f22",
  ink: "#ffffff",
  ink2: "#ffffff",
  muted: "#e3e8eb",
  rule: "#8a959b",
  rule2: "#d0d7db",
  accent: "#d4ff6a",
  accentHi: "#e4ff9a",
  accentInk: "#000000",
  focus: "#ffffff",
  sev: { low: "#ffffff", medium: "#ffc94d", high: "#ff9d57", critical: "#ff8178" },
  sevInk: "#000000",
  danger: "#ff8178",
  dangerDeep: "#4a0d08",
};

/** Tip ölçeği (oran ~1.2). Taban 18; uygulama içi yazı boyutu ayarı ile çarpılır, sistem ölçeği de ayrıca uygulanır. */
export const BASE_TYPE = { small: 16, body: 18, lead: 20, title: 24, display: 30, statement: 42 };

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const RADIUS = { frame: 4, pill: 999 };
export const TOUCH = { min: 48, action: 56, primary: 64 };
export const TICK = 12;

export const SEV_TR: Record<Severity, string> = { low: "Düşük", medium: "Orta", high: "Yüksek", critical: "Kritik" };
export const SEV_RANK: Record<Severity, number> = { low: 1, medium: 2, high: 3, critical: 4 };
