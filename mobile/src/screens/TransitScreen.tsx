import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { api } from "../api/client";
import type { Line, Progress, Severity, Stop } from "../api/types";
import LeafletMap from "../components/LeafletMap";
import { Button, ListRow, Notice, ScreenTitle, Section, ToggleButton, Txt, useTheme } from "../components/ui";
import { distanceM, pointAlong, spokenDistance } from "../services/geo";
import { haptic, HapticEvent } from "../services/haptics";
import { announce } from "../services/speech";
import { useApp } from "../state/AppContext";
import { space } from "../theme/tokens";

const SIM_STEP_M = 40;   // simülasyonda saniyede ilerlenen mesafe (gerçek otobüsün ~3 katı, demo için)
const TRACK_MS = 2000;

type LineSummary = { id: string; ref: string; name: string; verified: boolean; stop_count?: number };

export default function TransitScreen() {
  const { pos, setSimulated, setMode } = useApp();
  const { p } = useTheme();
  const [lines, setLines] = useState<LineSummary[] | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [target, setTarget] = useState<Stop | null>(null);
  const [tracking, setTracking] = useState(false);
  const [sim, setSim] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [prog, setProg] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const said = useRef(new Set<string>());
  const lastNext = useRef<string | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  function loadLines() {
    setError("");
    api.lines().then(setLines).catch((e) => setError(e.message));
  }
  useEffect(loadLines, []);

  async function chooseLine(id: string) {
    haptic("tap");
    try {
      const l = await api.line(id);
      setLine(l);
      setTarget(null);
      announce(`Hat ${l.ref} seçildi. ${l.stops.length} durak var. İneceğiniz durağı seçin.`, { kind: "feedback" });
    } catch (e: any) {
      setError(e.message);
    }
  }

  // Kullanıcının konumunu hatla ilişkilendir: en yakın durak
  const nearest = useMemo(() => {
    if (!line) return null;
    let best: { stop: Stop; d: number } | null = null;
    for (const s of line.stops) {
      const d = distanceM(pos.lat, pos.lng, s.lat, s.lng);
      if (!best || d < best.d) best = { stop: s, d };
    }
    return best;
  }, [line, pos.lat, pos.lng]);

  function say1(key: string, text: string, severity: Severity, h: HapticEvent) {
    if (said.current.has(key)) return;
    said.current.add(key);
    announce(text, { kind: "info", severity, dedupeMs: 0 });
    haptic(h);
  }

  // Durak bildirim kuralları (iş mantığı değişmedi; yalnızca ses/titreşim dili birleştirildi)
  function handle(pr: Progress) {
    setProg(pr);
    const t = pr.target;
    if (t && pr.arrived) {
      say1(`arr-${t.id}`, `${t.name} durağına geldiniz. Şimdi inin.`, "high", "arrive");
      setTimeout(() => stop(true), 1500);
      return;
    }
    if (!pr.on_route) say1(`off-${Math.floor(pr.along_m / 200)}`, `Güzergâhtan ${pr.off_route_m} metre uzaktasınız.`, "medium", "medium");
    const n = pr.next_stop;
    if (n) {
      if (lastNext.current && lastNext.current !== n.id) {
        say1(`pass-${lastNext.current}`, `Durak geçildi. Sıradaki durak ${n.name}.`, "low", "tap");
      }
      lastNext.current = n.id;
      if ((n.remaining_m ?? 9999) < 300 && n.id !== t?.id) {
        say1(`near-${n.id}`, `Yaklaşan durak: ${n.name}, ${spokenDistance(n.remaining_m ?? 0)}.`, "low", "tap");
      }
    }
    if (t) {
      const r = t.remaining_m ?? 9999;
      if (pr.stops_until_target === 2) say1(`two-${t.id}`, `${t.name} durağına iki durak kaldı.`, "medium", "approach");
      if (r < 450) say1(`prep-${t.id}`, `İnmeniz gereken durağa yaklaşıyorsunuz: ${t.name}. Hazırlanın.`, "high", "approach");
      if (r < 150) say1(`soon-${t.id}`, `${t.name} durağına ${spokenDistance(r)} kaldı. Kapıya yönelin.`, "high", "approach");
    }
  }

  // Konum takibi döngüsü (gerçek GPS veya simülasyon)
  useEffect(() => {
    if (!tracking || !line) return;
    setMode("transit");
    let simDist = 0;
    if (sim) {
      const ti = target ? line.stops.findIndex((s) => s.id === target.id) : 3;
      simDist = line.stops[Math.max(0, ti - 3)].dist_from_start_m;
    }
    const t = setInterval(async () => {
      let ps = posRef.current;
      if (sim) {
        simDist += (SIM_STEP_M * TRACK_MS) / 1000;
        const [lat, lng] = pointAlong(line.shape, simDist);
        ps = { lat, lng };
        setSimulated(ps);
      }
      try {
        handle(await api.track({ line_id: line.id, lat: ps.lat, lng: ps.lng, target_stop_id: target?.id }));
        setError("");
      } catch (e: any) {
        setError(e.message);
      }
    }, TRACK_MS);
    return () => clearInterval(t);
  }, [tracking, sim, line?.id, target?.id]);

  function start(simulate: boolean) {
    haptic("tap");
    said.current.clear();
    lastNext.current = null;
    setProg(null);
    setSim(simulate);
    setTracking(true);
    announce(`Takip başladı. ${target ? `${target.name} durağına yaklaşınca haber vereceğim.` : "Yaklaşan durakları bildireceğim."}`, { kind: "feedback" });
  }
  function stop(silent = false) {
    setTracking(false);
    setSimulated(null);
    setMode("idle");
    if (!silent) announce("Takip durduruldu.", { kind: "feedback" });
  }

  function statusSentence() {
    if (!prog) return "Konumunuz alınıyor.";
    const parts: string[] = [];
    if (prog.next_stop) parts.push(`Sıradaki durak ${prog.next_stop.name}, ${spokenDistance(prog.next_stop.remaining_m ?? 0)}.`);
    if (prog.target) {
      const n = prog.stops_until_target ?? 0;
      parts.push(`İneceğiniz durak ${prog.target.name}, ${n ? `${n} durak sonra, ` : ""}${spokenDistance(prog.target.remaining_m ?? 0)}.`);
    }
    if (!prog.on_route) parts.push(`Güzergâhın ${prog.off_route_m} metre dışındasınız.`);
    return parts.join(" ");
  }

  // 1) Hat listesi
  if (!line) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
        <ScreenTitle sub="Bineceğiniz hattı seçin.">Ulaşım</ScreenTitle>
        {error ? (
          <Notice tone="error" title="Hatlar yüklenemedi" actions={<Button label="Tekrar dene" onPress={loadLines} />}>
            {error}
          </Notice>
        ) : null}
        {lines === null && !error ? <Txt>Hatlar yükleniyor…</Txt> : null}
        {lines?.map((l) => (
          <ListRow
            key={l.id}
            a11yLabel={`Hat ${l.ref}. ${l.name}.${l.stop_count ? ` ${l.stop_count} durak.` : ""}${l.verified ? "" : " Doğrulanmamış demo veri."}`}
            hint="Hattı seçer ve durak listesini açar"
            onPress={() => chooseLine(l.id)}
          >
            <Txt variant="title">Hat {l.ref}</Txt>
            <Txt>{l.name}</Txt>
            <Txt variant="small" color={p.muted}>
              {l.stop_count ? `${l.stop_count} durak` : ""}{l.verified ? "" : " · Doğrulanmamış demo veri"}
            </Txt>
          </ListRow>
        ))}
      </ScrollView>
    );
  }

  // 3) Takip
  if (tracking) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
        <ScreenTitle sub={sim ? "Demo simülasyonu: otobüs hareketi taklit ediliyor" : "Gerçek GPS ile"}>{`Takip: Hat ${line.ref}`}</ScreenTitle>
        <View accessible accessibilityLabel={statusSentence()} style={{ gap: space.xs }}>
          <Txt variant="small" color={p.muted}>Sıradaki durak</Txt>
          <Txt variant="title">{prog?.next_stop ? `${prog.next_stop.name} · ${prog.next_stop.remaining_m ?? 0} m` : "Konum alınıyor…"}</Txt>
          {prog?.target ? (
            <>
              <Txt variant="small" color={p.muted}>İneceğiniz durak</Txt>
              <Txt variant="title">
                {prog.target.name} · {prog.stops_until_target ?? 0} durak · {prog.target.remaining_m ?? 0} m
              </Txt>
            </>
          ) : null}
        </View>
        {prog && !prog.on_route ? <Notice tone="warn">Güzergâhın {prog.off_route_m} metre dışındasınız.</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button label="Durumu sesli oku" onPress={() => announce(statusSentence(), { kind: "feedback" })} />
        <Button variant="danger" size="primary" label="Takibi durdur" onPress={() => stop()} />
        <ToggleButton on={showMap} labelOn="Haritayı gizle" labelOff="Haritayı göster" detail="İsteğe bağlı görsel harita" onPress={() => setShowMap((v) => !v)} />
        {showMap ? (
          <View style={{ height: 280 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <LeafletMap lat={pos.lat} lng={pos.lng} line={line.id} />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  // 2) Durak seçimi
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md, backgroundColor: p.bg, flexGrow: 1 }}>
      <Button variant="quiet" label="Hat değiştir" a11yLabel="Geri, hat listesine dön" onPress={() => setLine(null)} />
      <ScreenTitle focusKey={line.id} sub={line.name}>{`Hat ${line.ref}`}</ScreenTitle>
      {!line.verified ? (
        <Notice tone="warn" title="Demo hat">Bu hat resmi Erzincan verisi değildir. Gerçek yolculukta durak adlarını doğrulayın.</Notice>
      ) : null}
      {nearest ? (
        <View accessible accessibilityLabel={`Size en yakın durak: ${nearest.stop.name}, ${spokenDistance(nearest.d)}.`}>
          <Txt variant="small" color={p.muted}>Size en yakın durak</Txt>
          <Txt weight="700">{nearest.stop.name} · {spokenDistance(nearest.d)}</Txt>
        </View>
      ) : null}

      <Section title="İneceğiniz durağı seçin">
        <View accessibilityRole="radiogroup" accessibilityLabel="İneceğiniz durak" style={{ gap: space.sm }}>
          {line.stops.map((s) => {
            const sel = target?.id === s.id;
            const near = nearest?.stop.id === s.id;
            return (
              <ListRow
                key={s.id}
                role="radio"
                selected={sel}
                a11yLabel={`${s.seq}. durak, ${s.name}${near ? ", size en yakın" : ""}${sel ? ", inilecek durak" : ""}.`}
                onPress={() => { setTarget(s); haptic("tap"); announce(`${s.name} inilecek durak olarak seçildi.`, { kind: "feedback" }); }}
              >
                <Txt weight={sel ? "800" : "400"}>
                  {s.seq}. {s.name}{sel ? "  ✓ inilecek" : ""}
                </Txt>
                {near ? <Txt variant="small" color={p.muted}>Size en yakın durak</Txt> : null}
              </ListRow>
            );
          })}
        </View>
      </Section>

      <Section title="Takip">
        <Button
          variant="primary"
          size="primary"
          label="Takibi başlat"
          detail={target ? `${target.name} durağına yaklaşınca haber verir` : "Önce inilecek durağı seçin"}
          disabled={!target}
          onPress={() => start(false)}
        />
        <Button label="Demo simülasyonu" detail="Otobüs hareketini taklit eder (deneme için)" disabled={!target} onPress={() => start(true)} />
      </Section>
    </ScrollView>
  );
}
