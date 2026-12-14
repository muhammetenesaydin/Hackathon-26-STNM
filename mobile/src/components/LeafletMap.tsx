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
export default function LeafletMap({ lat, lng, line }: { lat: number; lng: number; line?: string }) {
  // Konum değişince sayfa yeniden yüklenmesin: URL yalnızca ilk konum ve hatla kurulur
  const src = useMemo(
    () => `${API_URL}/dashboard/map.html?lat=${lat}&lng=${lng}${line ? `&line=${line}` : ""}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [line],
  );
  const webRef = useRef<any>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const msg = JSON.stringify({ type: "me", lat, lng });
    if (Platform.OS === "web") frameRef.current?.contentWindow?.postMessage(msg, "*");
    else webRef.current?.postMessage(msg);
  }, [lat, lng]);

  if (Platform.OS === "web") {
    return (
      <View style={styles.box}>
        {React.createElement("iframe", {
          ref: frameRef,
          src,
          title: "Ortak risk haritası",
          style: { border: 0, width: "100%", height: "100%" },
        })}
      </View>
    );
  }
  return <NativeWebView ref={webRef} style={styles.box} source={{ uri: src }} originWhitelist={["*"]} />;
}

const styles = StyleSheet.create({ box: { flex: 1, borderRadius: 14, overflow: "hidden" } });
