import type { Severity } from "../api/types";

/**
 * YolGözü tasarım sistemi.
 *
 * İlkeler:
 * - Renk tek başına anlam taşımaz: her durum metin (ve şekil) ile de belirtilir.
 * - Metin kontrastı en az 4.5:1 (WCAG 1.4.3), yüksek kontrast temalarında 7:1 ve üstü.
 * - Kontrol kenarları ve odak göstergeleri en az 3:1 (WCAG 1.4.11).
 * - Dokunma hedefleri en az 48 dp; birincil eylemler 64 dp.
 * - Gölge, gradyan, dekoratif ikon yok. Ayrım kenarlık ve boşlukla yapılır.
 */

export interface Palette {
  name: string;
  dark: boolean;
  bg: string;          // ekran zemini
  surface: string;     // bölüm zemini
  border: string;      // kontrol ve bölüm kenarı (>= 3:1)
  text: string;        // ana metin
  muted: string;       // ikincil metin (>= 4.5:1)
  primaryBg: string;   // birincil eylem
  primaryText: string;
  secondaryBg: string; // ikincil eylem
  secondaryText: string;
  dangerBg: string;    // SOS / durdur
  dangerText: string;
  focus: string;       // seçili / odak göstergesi
  ok: string;          // olumlu durum metni
  error: string;       // hata metni
  sev: Record<Severity, string>; // seviye metni ve işaret rengi
}

const darkStd: Palette = {
  name: "Koyu",
  dark: true,
  bg: "#121416",
  surface: "#1C1F23",
  border: "#6B737D",
  text: "#F3F4F6",
  muted: "#C3C9D1",
  primaryBg: "#FFD43B",
  primaryText: "#121416",
  secondaryBg: "#2A2F35",
  secondaryText: "#F3F4F6",
  dangerBg: "#C62828",
  dangerText: "#FFFFFF",
  focus: "#FFD43B",
  ok: "#8CE99A",
  error: "#FFA8A8",
  sev: { low: "#A5D8FF", medium: "#FFD43B", high: "#FFA94D", critical: "#FF8787" },
};

const lightStd: Palette = {
  name: "Açık",
  dark: false,
  bg: "#FFFFFF",
  surface: "#F3F4F6",
  border: "#6B7280",
  text: "#111827",
  muted: "#4B5563",
  primaryBg: "#111827",
  primaryText: "#FFFFFF",
  secondaryBg: "#E5E7EB",
  secondaryText: "#111827",
  dangerBg: "#B71C1C",
  dangerText: "#FFFFFF",
  focus: "#1D4ED8",
  ok: "#166534",
  error: "#B91C1C",
  sev: { low: "#1D4ED8", medium: "#8A5A00", high: "#B45309", critical: "#B91C1C" },
};

const darkHC: Palette = {
  ...darkStd,
  name: "Koyu yüksek kontrast",
  bg: "#000000",
  surface: "#000000",
  border: "#FFFFFF",
  text: "#FFFFFF",
  muted: "#FFFFFF",
  primaryBg: "#FFFF00",
  primaryText: "#000000",
  secondaryBg: "#000000",
  secondaryText: "#FFFFFF",
  dangerBg: "#FF0000",
  dangerText: "#000000",
  focus: "#FFFF00",
  ok: "#00FF66",
  error: "#FF6666",
  sev: { low: "#99CCFF", medium: "#FFFF00", high: "#FFB000", critical: "#FF6666" },
};

const lightHC: Palette = {
  ...lightStd,
  name: "Açık yüksek kontrast",
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  border: "#000000",
  text: "#000000",
  muted: "#000000",
  primaryBg: "#000000",
  primaryText: "#FFFFFF",
  secondaryBg: "#FFFFFF",
  secondaryText: "#000000",
  dangerBg: "#A30000",
  dangerText: "#FFFFFF",
  focus: "#0000CC",
  ok: "#005A00",
  error: "#A30000",
  sev: { low: "#0000CC", medium: "#6B4500", high: "#8A3B00", critical: "#A30000" },
};

export function pickPalette(dark: boolean, highContrast: boolean): Palette {
  if (highContrast) return dark ? darkHC : lightHC;
  return dark ? darkStd : lightStd;
}

/** 4 tabanlı boşluk ölçeği. Bileşenler yalnızca bu değerleri kullanır. */
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

/** Tip ölçeği (dp). Kullanıcının "büyük yazı" çarpanı ve sistem yazı boyutu bunun üstüne uygulanır. */
export const type = {
  small: 16,  // en küçük metin; 16'nın altına inilmez
  body: 18,
  label: 20,  // düğme metni
  title: 22,  // bölüm başlığı
  h1: 28,     // ekran başlığı
} as const;

/** Dokunma hedefleri (dp). */
export const touch = { min: 48, comfortable: 56, primary: 72 } as const;

export const radius = 8; // tek köşe yarıçapı: kontrolleri tanınır kılar, dekoratif değil

/** Seviyenin metin karşılığı ve şekil işareti (renk körlüğü / tek renkli ekranlar için). */
export const SEVERITY: Record<Severity, { label: string; mark: string }> = {
  low: { label: "Bilgi", mark: "○" },
  medium: { label: "Dikkat", mark: "◆" },
  high: { label: "Yüksek risk", mark: "▲" },
  critical: { label: "Kritik risk", mark: "■" },
};
