import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";
import { configureHaptics } from "../services/haptics";
import { configureAnnouncer } from "../services/speech";
import { Palette, pickPalette } from "../theme/tokens";

/** Kullanıcı tercihleri. Varsayılanlar görme engelli kullanıcıya göre seçildi. */
export interface Settings {
  /** Hangi seviyedeki uyarılar sesli okunur. İşlem onayları her zaman okunur. */
  verbosity: "all" | "important" | "critical";
  /** Uygulama sesinin konuşma hızı (expo-speech rate). */
  speechRate: number;
  /** Aynı uyarının tekrar okunmadan önce beklenecek süre (sn). */
  alertInterval: number;
  /** Titreşim: tüm olaylar / yalnızca tehlikeler / kapalı. */
  haptics: "all" | "hazards" | "off";
  /** Yazı büyütme çarpanı (sistem yazı boyutunun üstüne uygulanır). */
  textScale: number;
  highContrast: boolean;
  theme: "system" | "light" | "dark";
  /** Ekran okuyucu uyumu: otomatik algıla / her zaman / hiçbir zaman. */
  screenReader: "auto" | "on" | "off";
  /** Canlı takipte iki kare arası en az süre (ms). */
  liveInterval: number;
  /** Kamera önizlemesi gösterilsin mi (analiz için gerekmez). */
  showPreview: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  verbosity: "important",
  speechRate: 1.0,
  alertInterval: 10,
  haptics: "all",
  textScale: 1,
  highContrast: false,
  theme: "system",
  screenReader: "auto",
  liveInterval: 2000,
  showPreview: true,
};

const KEY = "yolgozu.settings";

interface Ctx {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  palette: Palette;
  /** Ekran okuyucu fiilen kullanılıyor mu (ayar + sistem algısı). */
  screenReaderActive: boolean;
  /** Yazı boyutu çarpanı (kullanıcı ayarı). */
  fontScale: number;
}

const SettingsCtx = createContext<Ctx>(null as any);
export const useSettings = () => useContext(SettingsCtx);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [systemSR, setSystemSR] = useState(false);
  const scheme = useColorScheme();

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) }))
      .catch(() => {});
  }, []);

  // TalkBack / VoiceOver açılıp kapandıkça izle
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled?.().then(setSystemSR).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("screenReaderChanged", setSystemSR);
    return () => sub?.remove?.();
  }, []);

  const screenReaderActive = settings.screenReader === "auto" ? systemSR : settings.screenReader === "on";

  // Ses ve titreşim servisleri modül düzeyinde çalışır; tercihleri onlara aktar
  useEffect(() => {
    configureAnnouncer({
      verbosity: settings.verbosity,
      rate: settings.speechRate,
      repeatMs: settings.alertInterval * 1000,
      screenReader: screenReaderActive,
    });
    configureHaptics(settings.haptics);
  }, [settings.verbosity, settings.speechRate, settings.alertInterval, settings.haptics, screenReaderActive]);

  const dark = settings.theme === "system" ? scheme !== "light" : settings.theme === "dark";
  const palette = useMemo(() => pickPalette(dark, settings.highContrast), [dark, settings.highContrast]);

  const update = (p: Partial<Settings>) =>
    setSettings((old) => {
      const next = { ...old, ...p };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });

  return (
    <SettingsCtx.Provider value={{ settings, update, palette, screenReaderActive, fontScale: settings.textScale }}>
      {children}
    </SettingsCtx.Provider>
  );
}
