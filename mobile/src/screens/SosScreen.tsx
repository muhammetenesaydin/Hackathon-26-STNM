import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api } from "../api/client";
import type { SosCall } from "../api/types";
import { Button, Field, Heading, ListRow, Rule, Screen, SwitchRow, T, TickFrame } from "../components/ui";
import { useTheme } from "../theme/ThemeContext";
import { SPACE } from "../theme/tokens";
import { vibrate } from "../services/haptics";
import { say } from "../services/speech";
import { useApp, type Pos, type PositionSource } from "../state/AppContext";

const COUNTDOWN = 3;
const FIX_TIMEOUT_MS = 8000;
const LAST_KNOWN_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * SOS için gerçek konum: GPS yoksa demo konum ASLA gönderilmez.
 * Önce taze bir konum denenir, olmazsa son 10 dakikadaki bilinen konum kullanılır.
 * Simülasyon kullanıcının bilerek seçtiği konumdur, olduğu gibi gönderilir.
 */
async function resolveSosPosition(pos: Pos, source: PositionSource): Promise<Pos | null> {
  if (source !== "demo") return pos;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== "granted") return null;
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), FIX_TIMEOUT_MS)),
    ]);
    if (fresh) return { lat: fresh.coords.latitude, lng: fresh.coords.longitude, accuracy: fresh.coords.accuracy, timestamp: fresh.timestamp };
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy, timestamp: last.timestamp };
  } catch {
    // konum alınamadı
  }
  return null;
}

export default function SosScreen() {
  const { profile, updateProfile, pos, source, setMode } = useApp();
  const [count, setCount] = useState<number | null>(null);
  const [call, setCall] = useState<SosCall | null>(null);
  const lastStatus = useRef<string | null>(null);
  // Geri sayım bittiğinde en güncel send çağrılsın diye (konum, profil değişebilir)
  const sendRef = useRef<() => void>(() => {});
  const t = useTheme();

  // Yanlışlıkla basmaya karşı 3 sn geri sayım; tekrar basınca iptal (cleanup zamanlayıcıyı siler)
  useEffect(() => {
    if (count === null) return;
    say(String(count), "high", { dedupeMs: 0 });
    vibrate("medium");
    const timer = setTimeout(() => {
      if (count <= 1) { setCount(null); sendRef.current(); }
      else setCount(count - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [count]);

  async function send() {
    if (!profile) return;
    try {
      const real = await resolveSosPosition(pos, source);
      // Gerçek konum yoksa çağrı yine gider, ama panel noktanın gerçek konum olmadığını açıkça görür
      const at = real ?? pos;
      const note = real ? "Acil yardım istiyorum" : "Acil yardım istiyorum. KONUM ALINAMADI: haritadaki nokta kullanıcının gerçek konumu değildir.";
      const c = await api.sos({ user_id: profile.id, name: profile.name || undefined, lat: at.lat, lng: at.lng, note });
      setCall(c);
      setMode("sos");
      lastStatus.current = c.status;
      vibrate("sos");
      say(
        real
          ? "Yardım çağrınız gönderildi. Konumunuz iletildi. Yerinizde kalın."
          : "Yardım çağrınız gönderildi, ancak konumunuz alınamadı. Yetkiliye bulunduğunuz yeri söyleyin ya da 112'yi arayın.",
        "critical",
        { dedupeMs: 0 },
      );
    } catch {
      say("Çağrı gönderilemedi. İnternet bağlantınızı kontrol edin ya da 112'yi arayın.", "critical", { dedupeMs: 0 });
    }
  }

  useEffect(() => { sendRef.current = send; });

  // Çağrı durumunu takip et ve değişince sesli bildir
  useEffect(() => {
    if (!call || call.status === "resolved") return;
    const t = setInterval(async () => {
      const c = await api.sosStatus(call.id).catch(() => null);
      if (!c) return;
      setCall(c);
      if (c.status !== lastStatus.current) {
        lastStatus.current = c.status;
        if (c.status === "in_progress") say(`Çağrınız alındı. ${c.handled_by ?? "Yetkili"} ilgileniyor.`, "high", { dedupeMs: 0 });
        if (c.status === "resolved") { say("Çağrınız çözüldü olarak işaretlendi.", "medium", { dedupeMs: 0 }); setMode("idle"); }
        vibrate("stop");
      }
    }, 3000);
    return () => clearInterval(t);
  }, [call, setMode]);

  if (!profile) return null;

  const counting = count !== null;
  const toggleCountdown = () => setCount((c) => (c === null ? COUNTDOWN : null));
  const STEPS: { key: SosCall["status"]; label: string }[] = [
    { key: "pending", label: "Bekliyor" },
    { key: "in_progress", label: "Müdahale ediliyor" },
    { key: "resolved", label: "Çözüldü" },
  ];
  const stepIndex = call ? STEPS.findIndex((x) => x.key === call.status) : -1;

  return (
    <Screen keyboard>
      <Heading>Acil yardım</Heading>

      {/* Ana SOS düğmesi: dokununca 3 sn geri sayım, tekrar dokununca iptal (mevcut davranış) */}
      <Pressable
        accessible
        accessibilityRole="button"
        accessibilityLabel={counting ? `Yardım çağrısı ${count} saniye sonra gidecek. İptal etmek için dokunun.` : "SOS, yardım çağır"}
        accessibilityHint={counting ? undefined : "Dokunun: 3 saniye geri sayımdan sonra konumunuzla yardım çağrısı gider. Geri sayımda tekrar dokunursanız iptal olur."}
        onPress={toggleCountdown}
        style={(st: any) => [
          {
            minHeight: 220,
            borderRadius: 4,
            alignItems: "center",
            justifyContent: "center",
            padding: SPACE.xl,
            gap: SPACE.sm,
            backgroundColor: counting ? t.c.dangerDeep : st.pressed ? t.c.sev.high : t.c.danger,
            borderWidth: counting ? 3 : 0,
            borderColor: t.c.danger,
          },
          st.focused ? ({ outlineColor: t.c.focus, outlineWidth: 3, outlineStyle: "solid", outlineOffset: 3 } as any) : null,
        ]}
      >
        <Text style={{ color: counting ? t.c.ink : t.c.sevInk, fontSize: counting ? 96 : 64, lineHeight: counting ? 104 : 72, fontWeight: "700", fontVariant: ["tabular-nums"], letterSpacing: counting ? 0 : 2 }}>
          {counting ? String(count) : "SOS"}
        </Text>
        <Text style={{ color: counting ? t.c.ink : t.c.sevInk, fontSize: t.type.lead, fontWeight: t.weight.strong, textAlign: "center" }}>
          {counting ? "İptal etmek için dokunun" : "Dokunun, 3 saniye sonra çağrı gider"}
        </Text>
      </Pressable>

      {counting ? (
        <Button
          variant="secondary"
          size="primary"
          label="Çağrıyı iptal et"
          hint="Geri sayımı durdurur, çağrı gönderilmez"
          onPress={() => setCount(null)}
        />
      ) : null}

      {call ? (
        <TickFrame color={call.status === "resolved" ? t.c.accent : t.c.sev.medium} style={{ padding: SPACE.lg, gap: SPACE.md }}>
          <View accessible accessibilityLabel={`Çağrı durumu: ${call.status_tr}${call.handled_by && call.status !== "pending" ? `. İlgilenen: ${call.handled_by}` : ""}`}>
            <T v="muted">Çağrı durumu</T>
            <T v="display" color={call.status === "resolved" ? t.c.accent : t.c.sev.medium}>{call.status_tr}</T>
            {call.handled_by && call.status !== "pending" ? <T v="lead">{`İlgilenen: ${call.handled_by}`}</T> : null}
          </View>
          {/* Aşamalar: renk dışında numara ve "şu an" yazısıyla ayırt edilir */}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {STEPS.map((x, i) => {
              const done = i < stepIndex;
              const now = i === stepIndex;
              return (
                <ListRow key={x.key} last={i === STEPS.length - 1}>
                  <View style={{
                    width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center",
                    borderWidth: 2, borderColor: now || done ? t.c.ink : t.c.rule2, backgroundColor: now ? t.c.ink : "transparent",
                  }}>
                    <Text style={{ color: now ? t.c.paper : done ? t.c.ink : t.c.muted, fontSize: 14, fontWeight: "700" }}>{done ? "✓" : String(i + 1)}</Text>
                  </View>
                  <T v="body" color={now ? t.c.ink : done ? t.c.ink2 : t.c.muted} style={{ flex: 1, fontWeight: now ? t.weight.strong : t.weight.body }}>{x.label}</T>
                  {now ? <T v="small" color={t.c.ink} style={{ fontWeight: t.weight.strong }}>şu an</T> : done ? <T v="muted">tamam</T> : null}
                </ListRow>
              );
            })}
          </View>
        </TickFrame>
      ) : null}

      <Rule />
      <View style={{ gap: SPACE.md }}>
        <T v="title" accessibilityRole="header">Bilgileriniz</T>
        <T v="muted">SOS çağrısıyla birlikte yetkililere iletilir.</T>
        <Field label="Adınız" value={profile.name} onChangeText={(name) => updateProfile({ name })} autoComplete="name" textContentType="name" />
        <Field label="Telefon numaranız" value={profile.phone} keyboardType="phone-pad" onChangeText={(phone) => updateProfile({ phone })} autoComplete="tel" textContentType="telephoneNumber" />
        <Field label="Acil durumda aranacak kişi" value={profile.emergencyContact} onChangeText={(emergencyContact) => updateProfile({ emergencyContact })} placeholder="Ad ve telefon" />
      </View>

      <SwitchRow
        label="Tespit ettiğim riskler ortak haritada paylaşılsın"
        note="Fotoğraflar sunucuda saklanmaz; yalnızca risk türü, seviyesi ve konumu paylaşılır."
        value={profile.shareRisks}
        onValueChange={(shareRisks) => updateProfile({ shareRisks })}
        last
      />
    </Screen>
  );
}
