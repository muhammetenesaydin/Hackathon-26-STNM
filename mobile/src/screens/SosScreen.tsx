import React, { useEffect, useRef, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { api } from "../api/client";
import type { SosCall } from "../api/types";
import { Button, Notice, ScreenTitle, Section, Txt, useTheme } from "../components/ui";
import { haptic } from "../services/haptics";
import { announce, MSG } from "../services/speech";
import { useApp } from "../state/AppContext";
import { space } from "../theme/tokens";

const SOURCE_TR = { gps: "GPS", simulation: "simülasyon", demo: "demo konum" } as const;
type Step = "start" | "confirm" | "sending" | "sent" | "failed";

/**
 * Acil yardım. Akış: SOS (üst çubuk) → "Yardım çağır" → "Evet, yardım çağır" → gönderildi.
 * Geri sayım kullanılmaz: ekran okuyucuyla geri sayım duyuruları çakışır ve süre baskısı yaratır.
 * Yanlışlıkla gönderimi açık onay adımı önler; acil durumda toplam iki dokunuştur.
 */
export default function SosScreen({ visible, onClose, onActiveChange }: {
  visible: boolean; onClose: () => void; onActiveChange: (active: boolean) => void;
}) {
  const { profile, pos, source, setMode } = useApp();
  const { p } = useTheme();
  const [step, setStep] = useState<Step>("start");
  const [call, setCall] = useState<SosCall | null>(null);
  const [error, setError] = useState("");
  const lastStatus = useRef<string | null>(null);

  useEffect(() => {
    onActiveChange(!!call && call.status !== "resolved");
  }, [call?.status]);

  async function send() {
    if (!profile) return;
    setStep("sending");
    try {
      const c = await api.sos({ user_id: profile.id, name: profile.name || undefined, lat: pos.lat, lng: pos.lng, note: "Acil yardım istiyorum" });
      setCall(c);
      setMode("sos");
      lastStatus.current = c.status;
      setStep("sent");
      haptic("sos");
      announce(MSG.sosSent, { kind: "hazard", severity: "critical", dedupeMs: 0 });
    } catch (e: any) {
      setError(e.message || "Bağlantı hatası");
      setStep("failed");
      haptic("error");
      announce(MSG.sosFailed, { kind: "hazard", severity: "critical", dedupeMs: 0 });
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
        if (c.status === "in_progress") announce(`Çağrınız alındı. ${c.handled_by ?? "Yetkili"} ilgileniyor.`, { kind: "hazard", severity: "high", dedupeMs: 0 });
        if (c.status === "resolved") {
          announce("Çağrınız çözüldü olarak işaretlendi.", { kind: "feedback" });
          setMode("idle");
        }
        haptic("arrive");
      }
    }, 3000);
    return () => clearInterval(t);
  }, [call?.id, call?.status]);

  const call112 = () => {
    haptic("tap");
    Linking.openURL("tel:112").catch(() => announce("Arama başlatılamadı. Telefonunuzdan 112'yi arayın.", { kind: "feedback" }));
  };

  const location = `Konumunuz: ${SOURCE_TR[source]}, ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}.`;
  const statusLine = call
    ? `Durum: ${call.status_tr}.${call.handled_by && call.status !== "pending" ? ` İlgilenen: ${call.handled_by}.` : ""}`
    : "";

  if (!visible) return null;

  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
      {step === "start" ? (
        <>
          <ScreenTitle focusKey="start">Acil yardım</ScreenTitle>
          <Txt>Çağrı gönderildiğinde konumunuz ve profilinizdeki adınız yetkililere iletilir.</Txt>
          <Txt accessibilityLabel={location} color={p.muted}>{location}</Txt>
          <Button
            variant="danger"
            size="primary"
            label="Yardım çağır"
            hint="Onay ister. Onaydan sonra çağrı gönderilir."
            onPress={() => { haptic("tap"); setStep("confirm"); }}
          />
          <Button label="112'yi ara" detail="Telefon araması başlatır" onPress={call112} />
          <Button variant="quiet" label="Kapat" a11yLabel="Kapat, acil yardım ekranından çık" onPress={onClose} />
        </>
      ) : null}

      {step === "confirm" ? (
        <>
          <ScreenTitle focusKey="confirm">Yardım çağrısı gönderilsin mi?</ScreenTitle>
          <Txt>Konumunuz yetkililere iletilecek.</Txt>
          <Button variant="danger" size="primary" label="Evet, yardım çağır" onPress={send} />
          <Button
            size="primary"
            label="Vazgeç"
            a11yLabel="Vazgeç, çağrı gönderme"
            onPress={() => { setStep("start"); announce(MSG.sosCancelled, { kind: "feedback" }); }}
          />
        </>
      ) : null}

      {step === "sending" ? (
        <>
          <ScreenTitle focusKey="sending">Çağrı gönderiliyor…</ScreenTitle>
          <Txt>Lütfen bekleyin.</Txt>
        </>
      ) : null}

      {step === "failed" ? (
        <>
          <ScreenTitle focusKey="failed">Çağrı gönderilemedi</ScreenTitle>
          <Notice tone="error">{`İnternet bağlantınızı kontrol edin ya da 112'yi arayın. (${error})`}</Notice>
          <Button variant="danger" size="primary" label="Tekrar dene" onPress={send} />
          <Button size="primary" label="112'yi ara" onPress={call112} />
        </>
      ) : null}

      {step === "sent" && call ? (
        <>
          <ScreenTitle focusKey="sent">{call.status === "resolved" ? "Çağrı çözüldü" : "Yardım çağrınız gönderildi"}</ScreenTitle>
          <View accessible accessibilityLabel={`${statusLine} ${location}`} style={{ gap: space.xs }}>
            <Txt variant="title" color={call.status === "resolved" ? p.ok : p.sev.medium}>{statusLine}</Txt>
            <Txt color={p.muted}>{location}</Txt>
          </View>
          {call.status !== "resolved" ? <Txt>Yerinizde kalın. Durum değişince sesli bildirilecek.</Txt> : null}
          <Button label="Durumu sesli oku" onPress={() => announce(statusLine, { kind: "feedback" })} />
          <Button label="112'yi ara" onPress={call112} />
          <Section>
            {call.status === "resolved" ? (
              <Button label="Yeni çağrı ekranına dön" onPress={() => { setCall(null); setStep("start"); }} />
            ) : null}
            <Button variant="quiet" label="Kapat" a11yLabel="Kapat. Çağrı arka planda takip edilir." onPress={onClose} />
          </Section>
        </>
      ) : null}
    </ScrollView>
  );
}
