import * as Location from "expo-location";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { api } from "../api/client";
import type { Risk } from "../api/types";
import { DEMO_POSITION, HEARTBEAT_MS } from "../config";
import { vibrate } from "../services/haptics";
import { loadProfile, Profile, saveProfile } from "../services/identity";
import { say } from "../services/speech";
import { spokenDistance } from "../services/geo";

export type PositionSource = "gps" | "simulation" | "demo";
export interface Pos { lat: number; lng: number; accuracy?: number | null; timestamp?: number }

interface Ctx {
  profile: Profile | null;
  updateProfile: (p: Partial<Profile>) => void;
  pos: Pos;
  source: PositionSource;
  heading: number | null;
  setSimulated: (p: Pos | null) => void;
  mode: string;
  setMode: (m: string) => void;
  nearby: Risk[];
  online: boolean;
}

const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [gps, setGps] = useState<Pos | null>(null);
  const [sim, setSim] = useState<Pos | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [mode, setMode] = useState("idle");
  const [nearby, setNearby] = useState<Risk[]>([]);
  const [online, setOnline] = useState(true);
  const announced = useRef(new Set<string>());

  const pos = sim ?? gps ?? DEMO_POSITION;
  const source: PositionSource = sim ? "simulation" : gps ? "gps" : "demo";
  const latest = useRef({ pos, mode, profile });
  latest.current = { pos, mode, profile };

  useEffect(() => { loadProfile().then(setProfile); }, []);

  // Konum ve pusula (konum modülü)
  useEffect(() => {
    const subs: Location.LocationSubscription[] = [];
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: "denied" as const }));
      if (status !== "granted") return;
      subs.push(await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 3 },
        (l) => setGps({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy, timestamp: l.timestamp }),
      ));
      if (Platform.OS !== "web") {
        subs.push(await Location.watchHeadingAsync((h) => setHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading)));
      }
    })().catch(() => {});
    return () => subs.forEach((s) => s.remove());
  }, []);

  // Heartbeat: varlık bildirimi + ortak haritadan yakındaki riskleri sesli ön uyarı
  useEffect(() => {
    const tick = async () => {
      const { pos, mode, profile } = latest.current;
      if (!profile) return;
      try {
        const res = await api.heartbeat({
          user_id: profile.id, name: profile.name || undefined, lat: pos.lat, lng: pos.lng, mode,
          phone: profile.phone || undefined, emergency_contact: profile.emergencyContact || undefined,
        });
        setOnline(true);
        setNearby(res.nearby_risks);
        const fresh = res.nearby_risks.find((r) => !announced.current.has(r.id) && r.severity !== "low");
        if (fresh) {
          announced.current.add(fresh.id);
          const who = fresh.report_count > 1 ? `${fresh.report_count} bildirimle doğrulanmış` : "başka bir kullanıcının bildirdiği";
          say(`Ortak harita uyarısı: ${spokenDistance(fresh.distance_m ?? 0)} yakınınızda ${who} ${fresh.label.toLowerCase()} var.`, fresh.severity);
          vibrate(fresh.severity);
        }
      } catch {
        setOnline(false);
      }
    };
    tick();
    const t = setInterval(tick, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [profile?.id]);

  const updateProfile = (p: Partial<Profile>) => {
    setProfile((old) => {
      const next = { ...(old as Profile), ...p };
      saveProfile(next);
      return next;
    });
  };

  return (
    <AppCtx.Provider value={{ profile, updateProfile, pos, source, heading, setSimulated: setSim, mode, setMode, nearby, online }}>
      {children}
    </AppCtx.Provider>
  );
}
