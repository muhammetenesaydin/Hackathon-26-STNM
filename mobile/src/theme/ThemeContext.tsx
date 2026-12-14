import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { setHapticsEnabled } from "../services/haptics";
import { BASE_TYPE, Palette, vantage, vantageHC } from "./tokens";

/** Erişilebilirlik ayarları; profil ile aynı AsyncStorage düzeninde ayrı bir anahtarda saklanır. */
export interface Settings {
  textScale: number;      // 1 · 1.15 · 1.3 — sistem yazı boyutunun üstüne çarpılır
  highContrast: boolean;  // uygulama içi yüksek kontrast
  autoRead: boolean;      // analiz sonucunu otomatik oku (yüksek/kritik her zaman okunur)
  haptics: boolean;       // titreşim (kritik, iniş ve SOS her zaman titreşir)
}

// Ayrı anahtar: `busra` dalındaki ayarlar "yolgozu.settings" anahtarını başka bir şemayla kullanıyor.
const KEY = "yolgozu.a11y";
const DEFAULTS: Settings = { textScale: 1, highContrast: false, autoRead: true, haptics: true };

export const TEXT_SCALES = [
  { value: 1, label: "Normal" },
  { value: 1.15, label: "Büyük" },
  { value: 1.3, label: "En büyük" },
] as const;

/** Saklanan değeri doğrular; tanınmayan alanlar varsayılana döner. */
function sanitize(raw: any): Settings {
  const scale = TEXT_SCALES.find((o) => o.value === raw?.textScale)?.value ?? DEFAULTS.textScale;
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    textScale: scale,
    highContrast: bool(raw?.highContrast, DEFAULTS.highContrast),
    autoRead: bool(raw?.autoRead, DEFAULTS.autoRead),
    haptics: bool(raw?.haptics, DEFAULTS.haptics),
  };
}

export interface Theme {
  c: Palette;
  type: typeof BASE_TYPE;
  /** Gövde ve başlık kalınlıkları; sistemde kalın yazı açıksa bir kademe artar. */
  weight: { body: "400" | "500"; strong: "600" | "700"; display: "500" | "600" };
  highContrast: boolean;
  systemContrast: boolean;
  screenReader: boolean;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
}

const ThemeCtx = createContext<Theme>(null as any);
export const useTheme = () => useContext(ThemeCtx);

type A11yFn = () => Promise<boolean>;
function query(name: string): Promise<boolean> {
  const fn = (AccessibilityInfo as any)[name] as A11yFn | undefined;
  return typeof fn === "function" ? fn.call(AccessibilityInfo).catch(() => false) : Promise.resolve(false);
}
function listen(event: string, cb: (v: boolean) => void) {
  try {
    return AccessibilityInfo.addEventListener(event as any, cb as any);
  } catch {
    return null;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [systemContrast, setSystemContrast] = useState(false);
  const [boldText, setBoldText] = useState(false);
  const [screenReader, setScreenReader] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => { if (raw) setSettings(sanitize(JSON.parse(raw))); })
      .catch(() => {});
  }, []);

  // Cihazın kendi erişilebilirlik ayarlarını izle; uygulama ayarları bunları geçersiz kılmaz, yalnızca ekler.
  useEffect(() => {
    const contrastQuery = Platform.OS === "ios" ? "isDarkerSystemColorsEnabled" : "isHighTextContrastEnabled";
    const contrastEvent = Platform.OS === "ios" ? "darkerSystemColorsChanged" : "highTextContrastChanged";
    query(contrastQuery).then(setSystemContrast);
    query("isBoldTextEnabled").then(setBoldText);
    query("isScreenReaderEnabled").then(setScreenReader);
    const subs = [
      listen(contrastEvent, setSystemContrast),
      listen("boldTextChanged", setBoldText),
      listen("screenReaderChanged", setScreenReader),
    ];
    return () => subs.forEach((s) => s?.remove?.());
  }, []);

  useEffect(() => { setHapticsEnabled(settings.haptics); }, [settings.haptics]);

  const update = (p: Partial<Settings>) => {
    setSettings((old) => {
      const next = { ...old, ...p };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const theme = useMemo<Theme>(() => {
    const hc = settings.highContrast || systemContrast;
    const s = settings.textScale;
    const type = Object.fromEntries(
      Object.entries(BASE_TYPE).map(([k, v]) => [k, Math.round(v * s)]),
    ) as typeof BASE_TYPE;
    const heavy = hc || boldText;
    return {
      c: hc ? vantageHC : vantage,
      type,
      weight: { body: heavy ? "500" : "400", strong: heavy ? "700" : "600", display: heavy ? "600" : "500" },
      highContrast: hc,
      systemContrast,
      screenReader,
      settings,
      update,
    };
  }, [settings, systemContrast, boldText, screenReader]);

  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}

/**
 * Uygulamanın kendi TTS'iyle seslendirilmeyen durum değişikliklerini ekran okuyucuya iletir.
 * Android'de bunu `accessibilityLiveRegion` yapar; iOS'ta VoiceOver için duyuru gerekir.
 * Uygulama sesiyle zaten okunan metin buradan geçirilmez (çift okuma olmasın).
 */
export function announceStatus(text: string, screenReader: boolean) {
  if (!text || !screenReader || Platform.OS !== "ios") return;
  AccessibilityInfo.announceForAccessibility(text);
}
