import React, { useEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { API_URL } from "../config";

// react-native-webview 14 tipleri bu RN/TS sürümünde "never" çözülüyor; çalışma zamanı etkilenmez.
const NativeWebView = WebView as unknown as React.ComponentType<any>;

/**
 * Backend'in servis ettiği canlı ortak harita sayfasını (dashboard/map.html) gömer.
 * Aynı harita kodu hem panelde hem mobilde kullanılır; konum postMessage ile iletilir.
 */
export default function LeafletMap({
  lat,
  lng,
  line,
  busLat,
  busLng,
  meAsBus,
  personLabel,
}: {
  lat: number;
  lng: number;
  line?: string;
  busLat?: number | null;
  busLng?: number | null;
  meAsBus?: boolean;
  personLabel?: string;
}) {
  // Konum değişince sayfa yeniden yüklenmesin: URL yalnızca ilk konum ve hatla kurulur
  const src = useMemo(
    () =>
      `${API_URL}/dashboard/map.html?lat=${lat}&lng=${lng}` +
      `${line ? `&line=${line}` : ""}` +
      `${meAsBus ? "&meAsBus=1" : ""}` +
      `${personLabel ? `&personLabel=${encodeURIComponent(personLabel)}` : ""}` +
      `${busLat != null && busLng != null ? `&busLat=${busLat}&busLng=${busLng}` : ""}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [line, meAsBus, personLabel],
  );
  const webRef = useRef<any>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const latestRef = useRef({ lat, lng, busLat, busLng });
  latestRef.current = { lat, lng, busLat, busLng };

  const post = (payload: unknown) => {
    const msg = JSON.stringify(payload);
    if (Platform.OS === "web") frameRef.current?.contentWindow?.postMessage(msg, "*");
    else webRef.current?.postMessage(msg);
  };

  const syncNow = () => {
    const cur = latestRef.current;
    post({ type: "me", lat: cur.lat, lng: cur.lng, follow: cur.busLat == null });
    if (cur.busLat != null && cur.busLng != null) {
      post({ type: "bus", lat: cur.busLat, lng: cur.busLng, follow: true });
    }
  };

  useEffect(() => {
    // Otobüs ayrıca çiziliyorsa harita kamerasını otobüse odakla, kullanıcı (Tel Ali) sabit kalsın
    post({ type: "me", lat, lng, follow: busLat == null });
  }, [lat, lng, busLat == null]);

  useEffect(() => {
    if (busLat != null && busLng != null) {
      post({ type: "bus", lat: busLat, lng: busLng, follow: true });
    }
  }, [busLat, busLng]);

  if (Platform.OS === "web") {
    return (
      <View style={styles.box}>
        {React.createElement("iframe", {
          ref: frameRef,
          src,
          onLoad: syncNow,
          title: "Ortak risk haritası",
          style: { border: 0, width: "100%", height: "100%" },
        })}
      </View>
    );
  }
  return <NativeWebView ref={webRef} style={styles.box} source={{ uri: src }} onLoadEnd={syncNow} originWhitelist={["*"]} />;
}

const styles = StyleSheet.create({ box: { flex: 1, borderRadius: 14, overflow: "hidden" } });
