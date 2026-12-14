import React from "react";
import { ScrollView, TextInput, View } from "react-native";
import { Button, OptionGroup, ScreenTitle, Section, ToggleButton, Txt, useTheme } from "../components/ui";
import { haptic } from "../services/haptics";
import { preview } from "../services/speech";
import { useApp } from "../state/AppContext";
import { DEFAULT_SETTINGS, useSettings } from "../state/SettingsContext";
import { radius, space, touch } from "../theme/tokens";

/** Etiketi görünür ve ekran okuyucuya bağlı metin alanı. */
function Field({ label, value, onChange, keyboard }: {
  label: string; value: string; onChange: (v: string) => void; keyboard?: "phone-pad" | "default";
}) {
  const { p, fs } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Txt variant="label">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard ?? "default"}
        style={{
          minHeight: touch.comfortable, borderWidth: 2, borderColor: p.border, borderRadius: radius,
          paddingHorizontal: space.md, color: p.text, fontSize: fs(18), backgroundColor: p.bg,
        }}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const { settings: s, update, screenReaderActive } = useSettings();
  const { profile, updateProfile } = useApp();
  const { p } = useTheme();

  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.lg, backgroundColor: p.bg, flexGrow: 1 }}>
      <ScreenTitle>Ayarlar</ScreenTitle>

      <Section title="Sesli bildirimler">
        <OptionGroup
          label="Bildirim seviyesi"
          help="Kendi yaptığınız işlemlerin sonucu her zaman okunur."
          value={s.verbosity}
          onChange={(verbosity) => update({ verbosity })}
          options={[
            { value: "all", label: "Tümü", detail: "Bilgiler dahil her şey okunur" },
            { value: "important", label: "Önemli olanlar", detail: "Dikkat ve üstü uyarılar okunur" },
            { value: "critical", label: "Yalnızca tehlikeler", detail: "Yüksek ve kritik riskler okunur" },
          ]}
        />
        <OptionGroup
          label="Konuşma hızı"
          value={s.speechRate}
          onChange={(speechRate) => update({ speechRate })}
          options={[
            { value: 0.8, label: "Yavaş" },
            { value: 1.0, label: "Normal" },
            { value: 1.25, label: "Hızlı" },
            { value: 1.5, label: "Çok hızlı" },
          ]}
        />
        <OptionGroup
          label="Aynı uyarının tekrar sıklığı"
          value={s.alertInterval}
          onChange={(alertInterval) => update({ alertInterval })}
          options={[
            { value: 5, label: "Sık", detail: "En erken 5 saniyede bir" },
            { value: 10, label: "Normal", detail: "En erken 10 saniyede bir" },
            { value: 20, label: "Seyrek", detail: "En erken 20 saniyede bir" },
          ]}
        />
        <Button label="Örnek uyarıyı dinle" onPress={() => preview("Dikkat! Sağ önünüzde, yaklaşık 3 metre merdiven var.")} />
      </Section>

      <Section title="Titreşim">
        <OptionGroup
          label="Titreşim"
          value={s.haptics}
          onChange={(haptics) => { update({ haptics }); }}
          options={[
            { value: "all", label: "Açık", detail: "Dokunuş onayları ve uyarılar" },
            { value: "hazards", label: "Yalnızca uyarılar", detail: "Tehlike, durak ve SOS" },
            { value: "off", label: "Kapalı" },
          ]}
        />
        <Button label="Kritik uyarı titreşimini dene" detail="Üç güçlü titreşim" onPress={() => haptic("critical")} />
      </Section>

      <Section title="Görünüm">
        <OptionGroup
          label="Tema"
          value={s.theme}
          onChange={(theme) => update({ theme })}
          options={[
            { value: "system", label: "Telefon ayarını izle" },
            { value: "dark", label: "Koyu" },
            { value: "light", label: "Açık" },
          ]}
        />
        <ToggleButton
          on={s.highContrast}
          labelOn="Yüksek kontrast açık"
          labelOff="Yüksek kontrast kapalı"
          detail="Saf siyah-beyaz zemin, kalın kenarlar"
          onPress={() => update({ highContrast: !s.highContrast })}
        />
        <OptionGroup
          label="Yazı boyutu"
          help="Telefonunuzun yazı boyutu ayarının üstüne uygulanır."
          value={s.textScale}
          onChange={(textScale) => update({ textScale })}
          options={[
            { value: 1, label: "Normal" },
            { value: 1.25, label: "Büyük" },
            { value: 1.5, label: "Çok büyük" },
          ]}
        />
      </Section>

      <Section title="Ekran okuyucu">
        <OptionGroup
          label="Ekran okuyucu uyumu"
          help={`TalkBack / VoiceOver şu an ${screenReaderActive ? "etkin kabul ediliyor" : "etkin değil"}. Etkinken bilgi mesajları ekran okuyucu üzerinden okunur, yalnızca yüksek ve kritik tehlikeler uygulamanın sesiyle hemen okunur.`}
          value={s.screenReader}
          onChange={(screenReader) => update({ screenReader })}
          options={[
            { value: "auto", label: "Otomatik algıla" },
            { value: "on", label: "Her zaman ekran okuyucu modu" },
            { value: "off", label: "Kapalı", detail: "Tüm mesajlar uygulamanın sesiyle" },
          ]}
        />
      </Section>

      <Section title="Kamera">
        <OptionGroup
          label="Canlı takipte analiz sıklığı"
          value={s.liveInterval}
          onChange={(liveInterval) => update({ liveInterval })}
          options={[
            { value: 700, label: "Sürekli", detail: "Sunucu yetiştikçe, en hızlı" },
            { value: 2000, label: "Normal", detail: "Yaklaşık 2 saniyede bir" },
            { value: 5000, label: "Pil tasarrufu", detail: "Yaklaşık 5 saniyede bir" },
          ]}
        />
        <ToggleButton
          on={s.showPreview}
          labelOn="Kamera önizlemesi gösteriliyor"
          labelOff="Kamera önizlemesi gizli"
          detail="Analiz için gerekmez"
          onPress={() => update({ showPreview: !s.showPreview })}
        />
      </Section>

      {profile ? (
        <Section title="Profil ve acil durum">
          <Txt color={p.muted}>Bu bilgiler yalnızca SOS çağrısıyla paylaşılır.</Txt>
          <Field label="Adınız" value={profile.name} onChange={(name) => updateProfile({ name })} />
          <Field label="Telefon numaranız" value={profile.phone} keyboard="phone-pad" onChange={(phone) => updateProfile({ phone })} />
          <Field label="Acil durumda aranacak kişi" value={profile.emergencyContact} onChange={(emergencyContact) => updateProfile({ emergencyContact })} />
          <ToggleButton
            on={profile.shareRisks}
            labelOn="Ortak haritada paylaşım açık"
            labelOff="Ortak haritada paylaşım kapalı"
            detail="Fotoğraf paylaşılmaz; yalnızca risk türü, seviyesi ve konumu"
            onPress={() => updateProfile({ shareRisks: !profile.shareRisks })}
          />
        </Section>
      ) : null}

      <Section>
        <Button variant="quiet" label="Ayarları varsayılana döndür" onPress={() => update(DEFAULT_SETTINGS)} />
      </Section>
    </ScrollView>
  );
}
