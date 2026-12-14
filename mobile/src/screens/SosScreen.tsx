import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Switch, Text, TextInput, View } from "react-native";
import { api } from "../api/client";
import type { SosCall } from "../api/types";
import { BigButton, Card, colors, styles } from "../components/ui";
import { vibrate } from "../services/haptics";
import { say } from "../services/speech";
import { useApp } from "../state/AppContext";

const COUNTDOWN = 3;

export default function SosScreen() {
  const { profile, updateProfile, pos, setMode } = useApp();
  const [count, setCount] = useState<number | null>(null);
  const [call, setCall] = useState<SosCall | null>(null);
  const lastStatus = useRef<string | null>(null);

  // Yanlışlıkla basmaya karşı 3 sn geri sayım; tekrar basınca iptal
  useEffect(() => {
    if (count === null) return;
    if (count === 0) { setCount(null); send(); return; }
    say(String(count), "high", { dedupeMs: 0 });
    vibrate("medium");
    const t = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [count]);

  async function send() {
    if (!profile) return;
    try {
      const c = await api.sos({ user_id: profile.id, name: profile.name || undefined, lat: pos.lat, lng: pos.lng, note: "Acil yardım istiyorum" });
      setCall(c);
      setMode("sos");
      lastStatus.current = c.status;
      vibrate("sos");
      say("Yardım çağrınız gönderildi. Konumunuz iletildi. Yerinizde kalın.", "critical", { dedupeMs: 0 });
    } catch {
      say("Çağrı gönderilemedi. İnternet bağlantınızı kontrol edin ya da 112'yi arayın.", "critical", { dedupeMs: 0 });
    }
  }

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
  }, [call?.id, call?.status]);

  if (!profile) return null;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollScreen}>
      <Text style={styles.h1} accessibilityRole="header">Acil Yardım</Text>
      <BigButton
        color={count !== null ? "#7f1d1d" : "#dc2626"}
        style={{ minHeight: 200, borderRadius: 100 }}
        label={count !== null ? `${count} — iptal için dokun` : "SOS"}
        hint={count !== null ? undefined : "Dokunun: 3 saniye sonra yardım çağrısı gider"}
        onPress={() => setCount((c) => (c === null ? COUNTDOWN : null))}
      />
      {call ? (
        <Card>
          <Text style={styles.muted}>Çağrı durumu</Text>
          <Text style={[styles.text, { fontSize: 22, fontWeight: "800", color: call.status === "resolved" ? colors.ok : "#fbbf24" }]} accessibilityLiveRegion="assertive">
            {call.status_tr}
          </Text>
          {call.handled_by && call.status !== "pending" ? <Text style={styles.text}>İlgilenen: {call.handled_by}</Text> : null}
        </Card>
      ) : null}

      <Card>
        <Text style={[styles.text, { fontWeight: "700" }]}>Profil (SOS ile paylaşılır)</Text>
        <TextInput placeholder="Adınız" placeholderTextColor={colors.muted} style={input} value={profile.name} onChangeText={(name) => updateProfile({ name })} accessibilityLabel="Adınız" />
        <TextInput placeholder="Telefon" placeholderTextColor={colors.muted} style={input} value={profile.phone} keyboardType="phone-pad" onChangeText={(phone) => updateProfile({ phone })} accessibilityLabel="Telefon numaranız" />
        <TextInput placeholder="Acil durumda aranacak kişi" placeholderTextColor={colors.muted} style={input} value={profile.emergencyContact} onChangeText={(emergencyContact) => updateProfile({ emergencyContact })} accessibilityLabel="Acil durum kişisi" />
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Text style={[styles.text, { flex: 1 }]}>Tespit ettiğim riskler ortak haritada paylaşılsın</Text>
          <Switch value={profile.shareRisks} onValueChange={(shareRisks) => updateProfile({ shareRisks })} accessibilityLabel="Ortak haritada paylaşım" />
        </View>
        <Text style={styles.muted}>Fotoğraflar sunucuda saklanmaz; yalnızca risk türü, seviyesi ve konumu paylaşılır.</Text>
      </Card>
    </ScrollView>
  );
}

const input = { backgroundColor: "#0b1220", color: colors.text, borderRadius: 10, padding: 12, fontSize: 16, borderWidth: 1, borderColor: colors.line } as const;
