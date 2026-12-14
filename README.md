<div align="center">

# Yoldaş

### Görme engelli bireyler için yapay zekâ destekli yol arkadaşı

**Görür, söyler, uyarır, yardım çağırır.**

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black)](https://reactnative.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.11-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev)
[![WCAG 2.2](https://img.shields.io/badge/Eri%C5%9Filebilirlik-WCAG%202.2%20%C2%B7%207%3A1-bcf053?labelColor=04090c)](#6-erişilebilirlik)

**Hackathon'26 · Takım 07 · STNM**
GDG on Campus Erzincan Binali Yıldırım Üniversitesi · 14 Aralık 2026

[Canlı sunucu](https://hackathon-26-stnm.onrender.com/api/health) ·
[Kurum paneli](https://hackathon-26-stnm.onrender.com/dashboard/) ·
[Ortak risk haritası](https://hackathon-26-stnm.onrender.com/dashboard/map.html) ·
[Android APK](apk/yoldas.apk)

</div>

<p align="center">
  <img src="docs/screenshots/cihaz/xiaomi-cevre-analizi.jpg" width="200" alt="Gerçek cihazda çevre analizi ekranı">
  <img src="docs/screenshots/redesign/02-risk-haritasi.jpg" width="200" alt="Ortak risk haritası ve yakındaki riskler listesi">
  <img src="docs/screenshots/redesign/04-otobus-inis-uyarisi.jpg" width="200" alt="Otobüsten iniş uyarısı">
  <img src="docs/screenshots/redesign/05-sos-cagri-durumu.jpg" width="200" alt="SOS çağrı durumu">
</p>

---

## İçindekiler

1. [Proje adı ve takım](#1-proje-adı-ve-takım)
2. [Problem](#2-problem)
3. [Çözüm: Yoldaş](#3-çözüm-yoldaş)
4. [Çalışma mantığı](#4-çalışma-mantığı)
5. [Özgün yönler](#5-özgün-yönler)
6. [Erişilebilirlik](#6-erişilebilirlik)
7. [Kullanılan diller, teknolojiler ve kütüphaneler](#7-kullanılan-diller-teknolojiler-ve-kütüphaneler)
8. [Hazır açık kaynak kodlar, API servisleri ve yapay zekâ araçları](#8-hazır-açık-kaynak-kodlar-api-servisleri-ve-yapay-zekâ-araçları)
9. [Kurulum ve çalıştırma](#9-kurulum-ve-çalıştırma)
10. [Proje yapısı](#10-proje-yapısı)
11. [Dürüstlük notları ve sınırlar](#11-dürüstlük-notları-ve-sınırlar)

---

## 1. Proje adı ve takım

| | |
|---|---|
| **Proje** | **Yoldaş**: görme engelli bireyler için yapay zekâ destekli yol arkadaşı. Uygulamanın içinde çalışma adı olan *YolGözü* görünür. |
| **Takım** | Takım 07 · **STNM** |
| **Üyeler** | **Talha Zincirkıran** · **Büşra Erdem** · **Muhammet Enes Aydın** |
| **Etkinlik** | Hackathon'26 · GDG on Campus Erzincan Binali Yıldırım Üniversitesi |

---

## 2. Problem

Görme engelli bir birey için şehirde tek başına yürümek her adımda bir belirsizliktir:

- **Önünde ne olduğunu bilemez.** Beyaz baston yerdeki engeli bulur. Ama yol çalışmasını, açık rögarı, buzlanmayı ya da baş hizasında sarkan bir dalı önceden haber vermez.
- **Riskler herkes için tekrar tekrar keşfedilir.** Bir kişinin takıldığı çukur, ertesi gün aynı kaldırımdan geçen diğer kişi için de bilinmezdir. Bu bilgi kimseyle paylaşılmaz.
- **Toplu taşıma güvenilmezdir.** Hangi otobüsün geldiği, ne zaman inileceği, durağın nerede olduğu görsel bilgiye dayanır.
- **Acil durumda yalnızdır.** Kaybolduğunda ya da düştüğünde konumunu tarif edip yardım çağırmak zordur. Kurumlar da kimin nerede yardıma ihtiyacı olduğunu anlık göremez.

Erzincan gibi kış koşullarının sert geçtiği bir şehirde kar yığınları, buzlanma ve değişen yol çalışmaları bu sorunları her gün yeniden üretir.

---

## 3. Çözüm: Yoldaş

Yoldaş, telefonun kamerasını **gören bir göz**, sesini **konuşan bir rehber**, titreşimini **dokunsal bir uyarı** yapar. Her kullanıcının gördüğünü **şehrin ortak hafızasına** dönüştürür.

| Modül | Kullanıcı için ne yapar |
|---|---|
| **Çevre analizi** | "Önümde ne var?" düğmesi tek fotoğraf çeker. Yapay zekâ gördüğünü kısa, telsiz tarzı Türkçe cümleyle sesli söyler: *"Hemen önde engel var, dur!"*, *"İleride merdiven var, dikkatli ol."* **Canlı modda** kamera birkaç saniyede bir kendiliğinden analiz eder. Galeriden fotoğraf ya da video da yüklenebilir. |
| **Ortak risk haritası** | Analizde bulunan **kalıcı riskler** (yol çalışması, çukur, buzlanma, açık rögar, kaldırım işgali vb.) kullanıcının konumuna ve pusula yönüne göre haritaya işlenir. Yakındaki riskler saat yönüyle okunur: *"Saat 2 yönünde, 40 metre: yol çalışması."* |
| **Otobüs asistanı** | **"Otobüse bineceğim"**: hat numarası seçilir, otobüs yaklaştıkça sesli ve titreşimli uyarı, gelince *"Otobüs geldi, şimdi binin"* denir. **"Otobüsten ineceğim"**: hedef durak seçilir, yaklaşınca sesli ve titreşimli uyarı, varınca *"İneceğiniz durak, şimdi inin"* uyarısı verilir. |
| **SOS** | Tek büyük düğme, iptal edilebilir geri sayım, konumla birlikte kurum paneline anlık çağrı. Çağrının durumu (*bekliyor → müdahale ediliyor → çözüldü*) sesli bildirilir. |
| **Kurum paneli** | Belediye ve destek ekipleri canlı SOS çağrılarını, aktif kullanıcıları ve ortak risk haritasını görür. Riskleri doğrular, reddeder ya da arşivler. |

<p align="center">
  <img src="docs/screenshots/redesign/10-panel-sonra.jpg" width="820" alt="Kurum paneli: SOS çağrıları, harita, bildirim geçmişi ve risk listesi">
</p>

---

## 4. Çalışma mantığı

```mermaid
flowchart LR
  subgraph Telefon["Telefon · Yoldaş (Expo / React Native)"]
    CAM["Kamera · GPS · Pusula"]
    TTS["Sesli anlatım<br/>Edge-TTS + cihaz sesi"]
    HAP["Titreşim<br/>tehlike seviyesine göre"]
  end
  subgraph Bulut["Bulut sunucusu (Render · Docker)"]
    API["Backend API<br/>FastAPI · WebSocket"]
    VLM["Görüntü servisi<br/>sağlayıcıdan bağımsız"]
    DB[("Ortak risk,<br/>SOS ve olay kaydı")]
  end
  GEM["Google Gemini<br/>görüntü dil modeli"]
  PANEL["Kurum paneli<br/>(tarayıcı)"]

  CAM -- "fotoğraf + konum + yön" --> API --> VLM --> GEM
  GEM -- "yapılandırılmış JSON:<br/>tür · seviye · yön · mesafe" --> VLM --> API
  API -- "Türkçe anlatım" --> TTS
  API -- "seviye" --> HAP
  API --> DB
  API <-- "canlı olaylar /ws" --> PANEL
```

**Bir analizin yolculuğu:**

1. Kullanıcı "Önümde ne var?" der. Telefon fotoğrafı, GPS konumunu ve pusula yönünü sunucuya gönderir.
2. Görüntü servisi fotoğrafı küçültüp Gemini'ye gönderir. Model serbest metin değil, **katı bir JSON şeması** döndürür: tehlike türü, seviye (*düşük / orta / yüksek / kritik*), yön (*önde, sağ önde...*), tahmini mesafe, güven ve kısa öneri.
3. Telefon modelin kısa uyarı cümlesini sesli okur ve **en yüksek tehlike seviyesine göre** titrer. Kritik tehlikede (merdiven, açık rögar) ekran kırmızı uyarı bandı gösterir. Bulunan her tehlike ekranda ve ekran okuyucuda liste olarak da yer alır.
4. Sunucu, tehlikeyi kullanıcının konumu, pusula yönü ve tahmini mesafeyle **haritadaki gerçek yerine** yerleştirir.
5. Aynı riski 30 m içinde başka kullanıcılar da bildirirse kayıtlar **birleşir**, güven artar. Risk türüne göre süresi dolunca kendiliğinden arşivlenir: buzlanma 12 saat, yol çalışması 3 gün, bozuk kılavuz şerit 14 gün.
6. Panel ve diğer kullanıcılar değişikliği **WebSocket ile anında** görür.

---

## 5. Özgün yönler

- **Kişisel analizden kolektif hafızaya.** Bir kullanıcının kamerası, tüm şehrin riskini günceller. Geçici nesneler (yaya, araç) haritaya girmez. Yalnızca düzeltilmesi gereken kalıcı riskler girer, böylece harita belediye için de bir **iş listesi** olur.
- **Kısa konuşan, ayrıntılı düşünen yapay zekâ.** Model kullanıcıya yalnızca 5–6 kelimelik telsiz tarzı bir uyarı söyler (*"Hemen önde engel var, dur!"*). Ama arkada her tehlike için tür, seviye, yön ve tahmini mesafe üretir; bu veri riskleri haritada doğru yere koymak için kullanılır. Harita riskleri de kullanıcının baktığı yöne göre **saat yönüyle** okunur.
- **Tehlikeye göre farklılaşan titreşim dili.** Düşük, orta, yüksek ve kritik tehlike ile durak yaklaşma ve SOS için ayrı titreşim desenleri vardır. Ses kapalıyken bile kullanıcı ne olduğunu anlar.
- **Sağlayıcıdan bağımsız yapay zekâ katmanı.** Görüntü servisi ayrı bir mikroservistir. Gemini, OpenAI uyumlu herhangi bir model (Ollama, vLLM, kendi ince ayarlı modelimiz) ya da internetsiz demo modu yalnızca ayar değişikliğiyle takılır. Birden çok API anahtarı sırayla kullanılır.
- **Erzincan'a özel.** Kar yığını, buzlanma ve su birikintisi gibi kışa özgü riskler birinci sınıf türlerdir. Erzincan'ın belediye otobüs hatları sisteme işlenmiştir.
- **Gerçekten her yerden çalışan uygulama.** Sunucu bulutta çalışır, APK telefona kurulur ve herhangi bir ağda kullanılır. Arayüz güncellemeleri **EAS Update** ile telefona kendiliğinden gelir, yeni APK gerekmez.

---

## 6. Erişilebilirlik

Yoldaş'ın ana kullanıcıları **tamamen görme engelli, ileri az gören ve az gören** bireylerdir. Arayüz bu yüzden "önce erişilebilirlik" ilkesiyle tasarlandı.

| İlke | Uygulama |
|---|---|
| **Kontrast** | Normal metinde en az **7:1** (WCAG AAA). Koyu zemin, açık metin, tek bir yüksek görünürlüklü lime vurgu rengi. Ayarlardan ek **yüksek kontrast** modu açılabilir. |
| **Okunabilirlik** | Gövde metni 18–20 px. Ayarlardan üç kademeli **yazı boyutu**. Sistemdeki kalın yazı ve büyük yazı ayarlarına uyum. |
| **Dokunma alanı** | Her etkileşimli öğe en az **48 dp**. Ana eylem düğmeleri 64 dp. |
| **Ekran okuyucu** | Her düğme ve durum için Türkçe erişilebilirlik etiketleri, rolleri ve durumları. **TalkBack** ve **VoiceOver** ayrı ayrı ele alındı. Uygulamanın kendi okuduğu metinler ekran okuyucuyla **çift okunmaz**. |
| **Ses kontrolü** | "Tekrar dinle" ve "Sesi durdur" düğmeleri. Otomatik okuma kapatılabilir, kritik uyarılar yine de okunur. |
| **Titreşim** | Ayarlardan kapatılabilir. Kritik tehlike, durak ve SOS titreşimleri güvenlik için her zaman açık kalır. |
| **Simgeler** | Emoji yerine çizilmiş, sade simgeler. Hepsi ekran okuyucudan gizli, anlamı metinle taşınır. |

<p align="center">
  <img src="docs/screenshots/redesign/07-ayarlar.jpg" width="200" alt="Erişilebilirlik ayarları">
  <img src="docs/screenshots/redesign/08-yuksek-kontrast-buyuk-yazi.jpg" width="200" alt="Yüksek kontrast ve en büyük yazı boyutu">
  <img src="docs/screenshots/redesign/03-otobus-secim.jpg" width="200" alt="Otobüs asistanı mod seçimi">
  <img src="docs/screenshots/cihaz/samsung-cevre-analizi.jpg" width="200" alt="Samsung Galaxy A24 üzerinde uygulama">
</p>

---

## 7. Kullanılan diller, teknolojiler ve kütüphaneler

| Katman | Diller | Teknoloji ve kütüphaneler |
|---|---|---|
| **Mobil uygulama** | TypeScript | Expo SDK 58, React Native 0.88, React 19 · `expo-camera`, `expo-location`, `expo-speech`, `expo-audio`, `expo-haptics`, `expo-image-picker`, `expo-updates` · `react-native-webview`, `react-native-safe-area-context`, AsyncStorage · React Native Web |
| **Backend API** | Python 3.11 | FastAPI, Uvicorn, Pydantic, SQLAlchemy (SQLite, PostgreSQL'e hazır), httpx, `edge-tts`, WebSocket |
| **Görüntü servisi** | Python 3.11 | FastAPI, `google-genai` (Gemini ve Gemini Live), Pillow, OpenCV (video kare çıkarma) |
| **Kurum paneli** | HTML, CSS, JavaScript | Leaflet, OpenStreetMap; çerçevesiz, sade JavaScript |
| **Dağıtım** | Docker, YAML | Docker (tek konteynerde API ve görüntü servisi), Docker Compose, Render, Expo EAS (Build ve Update), GitHub Actions |
| **Test** | Python | pytest |

---

## 8. Hazır açık kaynak kodlar, API servisleri ve yapay zekâ araçları

**Yapay zekâ modelleri ve API servisleri**

| Servis | Ne için |
|---|---|
| **Google Gemini API** (`gemini-3.5-flash-lite` ve öncesinde `gemini-2.5-flash`) | Fotoğraf ve videodan engel tespiti, yapılandırılmış JSON çıktı |
| **Google Gemini Live API** | Canlı modda gerçek zamanlı görüntü akışı. Bağlanamazsa sistem kare kare analize geçer. |
| **Microsoft Edge-TTS** (`tr-TR-EmelNeural`, `edge-tts` kütüphanesi ile) | Doğal Türkçe kadın sesiyle sesli anlatım. Ulaşılamazsa cihazın kendi sesi kullanılır. |
| **OpenStreetMap** | Harita karoları ve Erzincan durak konumları |
| **Render** | Bulut sunucusu (API, panel, görüntü servisi) |
| **Expo EAS** | APK derleme ve uygulama içi güncelleme (EAS Update) |

**Açık kaynak kütüphaneler** (her biri kendi lisansıyla): Expo, React Native, React, FastAPI, Uvicorn, Pydantic, SQLAlchemy, httpx, Pillow, OpenCV, Leaflet, `edge-tts`, `google-genai`, `react-native-webview`, `react-native-safe-area-context`, AsyncStorage. Tam liste: [`mobile/package.json`](mobile/package.json), [`backend/requirements.txt`](backend/requirements.txt), [`vlm_service/requirements.txt`](vlm_service/requirements.txt).

**Geliştirmede kullanılan yapay zekâ araçları**

| Araç | Nasıl kullanıldı |
|---|---|
| **Claude Code** (Anthropic) | Erişilebilir arayüz yeniden tasarımı ve kurum paneli tasarımı, bulut dağıtımı (Docker, Render), Android APK derlemesi, EAS Update kurulumu, hata ayıklama ve bu README |

Ürünün mimarisi, problem tanımı, özellik kararları, Erzincan ulaşım verileri ve test senaryoları takım tarafından belirlenmiştir.

---

## 9. Kurulum ve çalıştırma

### Hızlı deneme: hazır APK (Android)

1. [`apk/yoldas.apk`](apk/yoldas.apk) dosyasını telefona indirin.
2. Açın ve **Yükle**'ye basın. "Bilinmeyen kaynak" izni istenirse verin.
3. Kamera ve konum izinlerini verin. Uygulama bulut sunucuya bağlanır ve **herhangi bir ağda** (Wi-Fi ya da mobil veri) çalışır.

> Sunucu ücretsiz planda çalıştığı için 15 dakika kullanılmazsa uyur. İlk açılışta "Sunucuya ulaşılamıyor" görünürse yaklaşık 1 dakika bekleyin.

### Yerel geliştirme ortamı

**Gereksinimler:** Python 3.10+, Node.js 20+, bir Gemini API anahtarı ([Google AI Studio](https://aistudio.google.com/apikey)).

```bash
# 1. Ortam değişkenleri
cp .env.example .env            # Windows: copy .env.example .env
#    .env içinde GEMINI_API_KEY=... doldurun

# 2. Python bağımlılıkları
pip install -r backend/requirements.txt -r vlm_service/requirements.txt

# 3. Mobil bağımlılıklar
cd mobile && npm install && cd ..
```

**Servisleri başlatma.** Windows'ta tek komut: `.\start.ps1`. Ya da proje kökünden üç ayrı terminalde:

```bash
# Görüntü servisi (port 8001)
python -m uvicorn vlm_service.app.main:app --host 0.0.0.0 --port 8001

# Backend API + kurum paneli + sesli anlatım (port 8000)
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000

# Mobil uygulama (Expo Go ya da tarayıcı)
cd mobile
EXPO_PUBLIC_API_URL=http://<BILGISAYAR_IP>:8000 npx expo start
```

| Adres | İçerik |
|---|---|
| http://localhost:8000/dashboard/ | Kurum paneli |
| http://localhost:8000/dashboard/map.html | Ortak risk haritası |
| http://localhost:8000/docs | API dokümantasyonu (Swagger) |
| http://localhost:8001/health | Görüntü servisi sağlık kontrolü |

**Testler:**

```bash
pip install -r backend/requirements-dev.txt
python -m pytest backend/tests -q
```

### Bulut dağıtımı (Docker / Render)

Depo kökündeki `Dockerfile` içindeki `cloud` aşaması, API'yi, paneli ve görüntü servisini **tek konteynerde** çalıştırır. Render bu depoya her push'ta kendiliğinden yeniden derler. Ayarlar [`render.yaml`](render.yaml) dosyasında.

```bash
docker build -t yoldas .                          # varsayılan hedef: cloud
docker run -p 8000:8000 -e GEMINI_API_KEY=... yoldas
```

Ayrı servisler için `docker compose up -d --build` komutunu kullanın. Ayrıntılar: [`docs/MOBIL_DAGITIM.md`](docs/MOBIL_DAGITIM.md).

### Mobil uygulama derleme ve güncelleme

- **APK (EAS bulut derlemesi):** `cd mobile && npx eas-cli build --platform android --profile preview`
- **Arayüz güncellemesi (yeni APK gerekmez):** `main` dalında `mobile/` değişince GitHub Actions `eas update --channel preview` komutunu çalıştırır. Telefon güncellemeyi bir sonraki açılışta indirir.

### Yapay zekâ modelini değiştirme (`.env`)

| Amaç | Ayar |
|---|---|
| Fotoğraf ve video | `VLM_PROVIDER=gemini`, `VLM_MODEL=gemini-3.5-flash-lite` |
| Canlı mod | `VLM_LIVE_MODEL=gemini-4-live` (bağlanamazsa kare kare analiz) |
| Birden çok anahtar | `GEMINI_API_KEY=a,b,c` ya da `GEMINI_API_KEY_1..N` (sırayla kullanılır) |
| Yerel veya kendi modelimiz | `VLM_PROVIDER=openai_compat`, `OPENAI_BASE_URL=http://localhost:11434/v1`, `VLM_MODEL=qwen2.5vl` |
| İnternetsiz sunum | `VLM_PROVIDER=mock` (gerçek analiz yapmaz, hazır senaryolar döner; yedek olarak asla devreye girmez) |

---

## 10. Proje yapısı

```text
Hackathon-26-STNM/
├── mobile/            Yoldaş mobil uygulaması (Expo SDK 58, React Native, TypeScript)
│   └── src/
│       ├── screens/   Çevre analizi · Harita · Otobüs · SOS · Ayarlar
│       ├── components/ Erişilebilir arayüz bileşenleri ve simgeler
│       ├── services/  Ses (TTS), titreşim, konum ve pusula, kimlik
│       ├── state/     Uygulama durumu, sunucu bağlantısı
│       └── theme/     Renk ve ölçü tokenları, yüksek kontrast, yazı boyutu
├── backend/           FastAPI API + WebSocket + sesli anlatım (port 8000)
│   └── app/modules/   vision · risks · sos · users · transit · tts · events
├── vlm_service/       Bağımsız görüntü analiz servisi (port 8001)
│   └── app/providers/ gemini · openai_compat · mock
├── dashboard/         Kurum paneli ve ortak risk haritası (Leaflet)
├── deploy/            Bulut başlatma betiği
├── apk/               Kurulabilir Android uygulaması
├── docs/              Mimari, dağıtım rehberi, ekran görüntüleri
├── Dockerfile · compose.yaml · render.yaml
└── .github/workflows/ Otomatik uygulama güncellemesi (EAS Update)
```

Ayrıntılı mimari ve tasarım kararları: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 11. Dürüstlük notları ve sınırlar

- **Toplu taşıma verisi:** Erzincan Belediyesi'nin resmi GTFS ya da canlı otobüs verisine açık kaynaklardan ulaşılamadı. `backend/app/modules/transit/data/` altındaki güzergâhlar ve durak noktaları tahmini veya demo verisidir ve uygulamada kullanıcıya açıkça belirtilir. Resmi veri geldiğinde kod değişmeden aynı biçimde JSON eklemek yeterlidir. Otobüsün canlı konumu şu an simülasyondur.
- **Yapay zekâ hata yapabilir:** Model mesafeyi tahmin eder, ölçmez. Yoldaş beyaz bastonun ve rehber köpeğin **yerine değil, yanına** tasarlanmıştır.
- **Ücretsiz bulut planı:** Sunucu kalıcı disk kullanmaz. Yeniden başladığında ortak risk ve SOS kayıtları sıfırlanır. Üretim için PostgreSQL ve PostGIS'e geçiş, kod değişmeden yalnızca `DATABASE_URL` ile yapılabilir.
- **Mahremiyet:** Fotoğraflar sunucuda saklanmaz; yalnızca yapılandırılmış analiz sonucu tutulur.

---

<div align="center">

**Yoldaş**, Takım 07 STNM tarafından Hackathon'26 için geliştirildi.
Talha Zincirkıran · Büşra Erdem · Muhammet Enes Aydın

</div>
