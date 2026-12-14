# YolGözü

**Görme engelli bireyler için çevresini anlayan, tehlikeleri sesli bildiren ve tek kişinin tespitini tüm şehrin ortak risk haritasına dönüştüren yapay zekâ destekli şehir asistanı.** (Hackathon'26 Erzincan)

| Değer | Ne yapıyor |
|---|---|
| **Bireysel güvenlik** | Kamera görüntüsü / video / canlı akış → sunucudaki VLM → yapılandırılmış risk listesi → öncelikli sesli uyarı + seviyeye göre titreşim |
| **Kolektif erişilebilirlik** | Tespit edilen kalıcı riskler ortak haritaya düşer, yakın bildirimler birleşir, eskiyenler arşivlenir. Başka bir kullanıcı o noktaya yaklaşınca *"Ortak harita uyarısı: 15 metre yakınınızda 2 bildirimle doğrulanmış yol çalışması var"* diye uyarılır |
| **Bağımsız hareketlilik** | Otobüs hattı ve ineceği durak seçilir; GPS hat güzergâhıyla karşılaştırılır, yaklaşan duraklar ve iniş anı sesli + titreşimli bildirilir |
| **Kurum paneli** | Canlı SOS çağrıları (bekliyor → müdahale → çözüldü), aktif kullanıcılar, risk haritası, seviye/durum filtreleri, insan onayı, bildirim geçmişi |

## Mimari

Ayrıntı ve diyagram: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

```
yolgozu/
├── vlm_service/          Bağımsız VLM servisi (port 8001)
│   └── app/providers/    gemini · openai_compat (Ollama/vLLM/OpenAI) · mock
├── backend/              FastAPI API + WebSocket (port 8000)
│   ├── app/core/         yapılandırma, realtime hub, geo
│   ├── app/db/           SQLAlchemy modelleri
│   ├── app/modules/      vision · risks · sos · users · transit · events
│   └── tests/            pytest
├── dashboard/            Yönetim paneli + herkese açık ortak harita (backend servis eder)
├── mobile/               Expo (React Native) — iOS, Android, Web
│   └── src/              api · services (speech, haptics, geo, identity) · state · screens
└── docs/                 mimari, teknik durum raporu
```

## Kurulum

Gereksinimler: Python 3.11+, Node 20+.

```powershell
copy .env.example .env          # GEMINI_API_KEY'i doldurun (internetsiz demo için VLM_PROVIDER=mock)
pip install -r backend/requirements.txt -r vlm_service/requirements.txt
cd mobile; npm install; cd ..
```

## Çalıştırma

Tek komut (üç pencere açar): `.\start.ps1`

Ya da ayrı ayrı, proje kökünden:

```powershell
python -m uvicorn vlm_service.app.main:app --host 0.0.0.0 --port 8001
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
cd mobile; npx expo start        # telefonda Expo Go ile QR, tarayıcı için "w"
```

- Panel: http://localhost:8000/dashboard/
- Ortak harita: http://localhost:8000/dashboard/map.html
- API dokümanı: http://localhost:8000/docs

**Telefonda test:** telefon ve bilgisayar aynı ağda olmalı. Mobil uygulamaya bilgisayarın IP'sini verin:
`$env:EXPO_PUBLIC_API_URL="http://192.168.x.x:8000"; npx expo start`

**Testler:** `pip install -r backend/requirements-dev.txt; python -m pytest backend/tests -q`

## VLM modelini değiştirme

`.env`:

| Amaç | Ayar |
|---|---|
| Gemini | `VLM_PROVIDER=gemini`, `VLM_MODEL=gemini-2.5-flash`, `GEMINI_API_KEY=...` (virgülle birden çok anahtar) |
| Yerel model (Ollama) | `VLM_PROVIDER=openai_compat`, `OPENAI_BASE_URL=http://localhost:11434/v1`, `VLM_MODEL=qwen2.5vl` |
| Kendi ince ayarlı modelimiz (vLLM) | `VLM_PROVIDER=openai_compat`, `OPENAI_BASE_URL=http://gpu-sunucu:8000/v1`, `VLM_MODEL=<model>` |
| İnternetsiz demo | `VLM_PROVIDER=mock` — **gerçek analiz yapmaz**, sabit senaryolar döner ve arayüzde "mock" olarak işaretlenir |

## Uçtan uca demo senaryosu

1. Panel ekranda açık (`/dashboard/`), telefon uygulaması bağlı.
2. **Çevre** sekmesi → "Önümde ne var?" → telefon *"Dikkat! Önünüzde yaklaşık 8 metre yol çalışması var. Sağdan dolaşın."* der, titrer.
3. Panelde risk anında haritaya ve listeye düşer; ikinci bir telefon aynı noktayı analiz edince kayıt **birleşir** (2 bildirim).
4. Operatör paneldeki **Doğrula** ile insan onayı verir.
5. Üçüncü kullanıcı o noktaya yaklaşınca, kamera açmadan, ortak haritadan sesli ön uyarı alır.
6. **Otobüs** → D1 → "Ordu Caddesi Merkez" → **Simülasyon**: yaklaşan duraklar, "iki durak kaldı", "hazırlanın", "şimdi inin" duyuruları.
7. **SOS** → 3 sn geri sayım → panelde alarm + konum; operatör "Müdahaleye al" deyince telefon *"Çağrınız alındı, … ilgileniyor"* der.

## Erzincan toplu taşıma verisi — dürüstlük notu

Erzincan Belediyesi'nin resmi hat/durak verisine (açık veri, GTFS veya API) ulaşılamadı; OpenStreetMap'te de Erzincan otobüs hattı kaydı yok. Bu yüzden `backend/app/modules/transit/data/erzincan_lines.json` içindeki **D1 hattı doğrulanmamış bir demo hattıdır**:

- Uç noktalar (Gar, Ordu Caddesi, Erzincan Park AVM, Otogar) OSM/Nominatim'deki gerçek konumlardır.
- Güzergâh OSRM ile gerçek sokaklar üzerinden çizildi.
- Ara durakların yerleri ve adları **temsilidir**.
- Dosyada `"verified": false` yazar; uygulama ve panel bunu kullanıcıya gösterir.

Resmi veri geldiğinde aynı biçimde yeni bir JSON dosyası koymak yeterlidir; kod değişmez. Kamuya açık kaynaklarda EBYÜ Yalnızbağ Kampüsü için 14 / 14-A hatlarından söz ediliyor, ancak bu hatların durak ve güzergâh bilgisi bulunamadı.

## Kullanılan kaynaklar

- **Önceki çalışmamızdan yeniden kullanılanlar** (VoiceGuide AI): görüntü ön işleme (`vlm_service/app/image_utils.py`), Gemini istemcisi ve anahtar rotasyonu deseni, veritabanı bağlantı deseni, kerteriz/saat yönü hesapları (`mobile/src/services/geo.ts`). Ayrıntı: [docs/TEKNIK_DURUM_RAPORU.md](docs/TEKNIK_DURUM_RAPORU.md)
- FastAPI, SQLAlchemy, Pydantic, httpx, Pillow, OpenCV, google-genai
- Expo SDK 58 (expo-camera, expo-location, expo-speech, expo-haptics, expo-image-picker), react-native-webview, AsyncStorage
- Leaflet, OpenStreetMap karoları, Nominatim, OSRM
- Google Gemini API (VLM)

## Bilinen sınırlar / sonraki adımlar

- MVP'de kimlik doğrulama yok (kimlik = cihazda üretilen id). Panel uçları üretim öncesi yetkilendirilmelidir.
- Riskin konumu pusula yönü ve modelin mesafe tahminine dayanır; GPS hatası 5–15 m olabilir.
- Kendi ince ayarlı modelimiz için `openai_compat` bağlantısı hazır; model ve metrikler eklenecek.
- Mobil uygulama basit sekme yapısı kullanıyor; büyüdükçe Expo Router'a geçilebilir.
