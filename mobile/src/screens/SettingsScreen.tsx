import React from "react";
import { View } from "react-native";
import { Button, ButtonRow, grow, Heading, Rule, Screen, SwitchRow, T } from "../components/ui";
import { TEXT_SCALES, useTheme } from "../theme/ThemeContext";
import { SPACE } from "../theme/tokens";

/** Uygulama içi erişilebilirlik ayarları. Cihazın kendi ayarlarının yerine geçmez, üstüne eklenir. */
export default function SettingsScreen({ onClose }: { onClose: () => void }) {
  const t = useTheme();
  const s = t.settings;
  return (
    <Screen>
      <Heading>Ayarlar</Heading>

      <View style={{ gap: SPACE.sm }}>
        <T v="title" accessibilityRole="header">Yazı boyutu</T>
        <T v="muted">Telefonunuzun yazı boyutu ayarı bunun üstüne ayrıca uygulanır.</T>
        <View accessibilityRole="radiogroup" accessibilityLabel="Yazı boyutu">
          <ButtonRow>
            {TEXT_SCALES.map((o) => (
              <Button
                key={o.value}
                role="radio"
                label={o.label}
                checked={s.textScale === o.value}
                variant={s.textScale === o.value ? "primary" : "secondary"}
                onPress={() => t.update({ textScale: o.value })}
                style={grow}
              />
            ))}
          </ButtonRow>
        </View>
      </View>

      <View>
        <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>Görünüm</T>
        <SwitchRow
          label="Yüksek kontrast"
          note={t.systemContrast ? "Telefonunuzda yüksek kontrast açık; uygulama da buna uyar." : "Saf siyah zemin, beyaz yazı ve kalın çizgiler."}
          value={s.highContrast}
          onValueChange={(highContrast) => t.update({ highContrast })}
          last
        />
      </View>

      <View>
        <T v="title" accessibilityRole="header" style={{ marginBottom: SPACE.sm }}>Ses ve titreşim</T>
        <SwitchRow
          label="Analiz sonucunu otomatik oku"
          note="Yüksek ve kritik tehlikeler her zaman sesli okunur."
          value={s.autoRead}
          onValueChange={(autoRead) => t.update({ autoRead })}
        />
        <SwitchRow
          label="Titreşim"
          note="Kritik tehlike, durakta inme ve SOS titreşimleri her zaman açık kalır."
          value={s.haptics}
          onValueChange={(haptics) => t.update({ haptics })}
          last
        />
      </View>

      {t.screenReader ? (
        <T v="muted">
          Ekran okuyucu açık. Tehlike ve durak uyarıları uygulamanın kendi sesiyle okunur; aynı metin ekran okuyucuya ikinci kez gönderilmez.
        </T>
      ) : null}

      <Rule />
      <Button label="Ayarları kapat" variant="secondary" onPress={onClose} />
    </Screen>
  );
}
