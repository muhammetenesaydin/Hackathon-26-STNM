# STNM

**Hackathon'26 · Takım 07 · GDG on Campus Erzincan Binali Yıldırım Üniversitesi · 14 Aralık 2026**

---

## Proje

### YolGözü — Yapay Zekâ Destekli Erişilebilir Şehir Asistanı

**YolGözü**, görme engelli ve yaşlı bireylerin şehir içinde bağımsız, güvenli ve konforlu şekilde hareket edebilmesi için geliştirilmiş; **canlı görüntü işleme**, **kitle kaynaklı ortak risk haritası**, **iki yönlü akıllı otobüs asistanı** ve **canlı kurum destek panelini** birleştiren yapay zekâ destekli şehir asistanıdır.

| Değer | Ne yapıyor |
|---|---|
| **Bireysel güvenlik (Canlı & Anlık)** | Kamera görüntüsü, video veya canlı WebSocket akışı (`gemini-4-live` / `gemini-3.5-flash-lite`) → doğal Türkçe kadın sesi (`Edge-TTS tr-TR-EmelNeural`) ile kısa telsiz uyarıları + seviyeye göre titreşim |
| **Kolektif erişilebilirlik (Ortak Risk Haritası)** | Yalnızca sonradan/günlük değişebilen **9 dinamik yol riski** (yol çalışması, çukur, buzlanma, kaldırım işgali, su birikintisi, kar yığını, açık rögar, bozuk kılavuz şerit, devrilmiş/sarkan engel) otomatik haritaya işlenir; 30 m içindeki bildirimler birleşir, süresi dolanlar arşivlenir |
| **Bağımsız hareketlilik (Otobüs Asistanı)** | **Otobüse Bineceğim** (sadece hat numarası girilir; araç kullanıcının konumuna yaklaşırken kademeli ses + güçlü titreşim) ve **Otobüsten İneceğim** (hedef durak yaklaşma ve iniş uyarısı). Haritada **Tel Ali** (kullanıcı/durak) ve **Sarı Otobüs** ikonları canlı takip edilir |
| **Kurum & belediye paneli** | Canlı SOS çağrıları (bekliyor → müdahale → çözüldü), aktif kullanıcılar, ortak risk haritası, seviye/durum filtreleri, insan onayı ve olay geçmişi |

---

## Takım

**Takım 07 — STNM** *(GDG on Campus Erzincan Binali Yıldırım Üniversitesi)*

- Muhammet Enes Aydın
- Büşra Erdem
- Talha *(soyad eklenebilir)*

---

## Çalıştırma

**Gereksinimler:** Python 3.10+, Node 20+.

### 1. Kurulum

**Linux / macOS:**
```bash
cp .env.example .env          # GEMINI_API_KEY'i doldurun (internetsiz demo için VLM_PROVIDER=mock)
pip install -r backend/requirements.txt -r vlm_service/requirements.txt
cd mobile && npm install && cd ..
```

**Windows (PowerShell):**
```powershell
copy .env.example .env
pip install -r backend/requirements.txt -r vlm_service/requirements.txt
cd mobile; npm install; cd ..
```

### 2. Servisleri Başlatma

Windows'ta tek komut (3 pencere açar): `.\start.ps1`

Ayrı ayrı (proje kökünden, 3 terminalde):

```bash
# 1. Terminal — VLM Servisi (Port 8001)
python3 -m uvicorn vlm_service.app.main:app --host 0.0.0.0 --port 8001

# 2. Terminal — Backend + Dashboard + TTS (Port 8000)
python3 -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000

# 3. Terminal — Mobil Uygulama (Expo Go / Web)
cd mobile
EXPO_PUBLIC_API_URL=http://<BILGISAYAR_IP>:8000 npx expo start
```

> **Not:** Telefonda **Expo Go** ile test etmek için telefon ve bilgisayar aynı Wi-Fi ağında olmalıdır. Bilgisayarda tarayıcıdan denemek için Expo terminalinde `w` tuşuna basabilirsiniz.

### 3. Erişim Adresleri
* **Yönetim Paneli:** http://localhost:8000/dashboard/
* **Ortak Risk Haritası:** http://localhost:8000/dashboard/map.html
* **API Dokümantasyonu (Swagger):** http://localhost:8000/docs
* **VLM Sağlık Kontrolü:** http://localhost:8001/health

### 4. Testler
```bash
pip install -r backend/requirements-dev.txt
python3 -m pytest backend/tests -q
```

---

## Mimari

Ayrıntılı diyagram: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

```text
Hackathon-26-STNM/
├── vlm_service/          Bağımsız VLM & Live servisi (port 8001)
│   └── app/              live.py (gemini-4-live WS) · providers/ (gemini · openai_compat · mock)
├── backend/              FastAPI API + WebSocket + Edge-TTS (port 8000)
│   ├── app/core/         yapılandırma, realtime hub, geo
│   ├── app/db/           SQLAlchemy modelleri
│   ├── app/modules/      vision · risks · sos · users · transit · tts · events
│   └── tests/            pytest
├── dashboard/            Yönetim paneli + herkese açık ortak harita (Leaflet)
├── mobile/               Expo SDK 58 (React Native) — iOS, Android, Web
│   └── src/              api · services (speech, haptics, geo, identity) · state · screens
└── docs/                 mimari dokümanı ve ekran görüntüleri
```

---

## VLM Model Yapılandırması (`.env`)

| Amaç | Ayar |
|---|---|
| **Tek Fotoğraf / Video** | `VLM_PROVIDER=gemini`, `VLM_MODEL=gemini-3.5-flash-lite`, `GEMINI_API_KEY=...` |
| **Canlı Mod (WebSocket)** | `VLM_LIVE_MODEL=gemini-4-live` *(otomatik yedek: `gemini-3.1-flash-live-preview` → `gemini-2.5-flash-native-audio-latest`)* |
| **Çoklu API Anahtarı** | `GEMINI_API_KEY` virgülle veya `GEMINI_API_KEY_1..N` satırlarıyla round-robin rotasyon |
| **Yerel / Özel Model** | `VLM_PROVIDER=openai_compat`, `OPENAI_BASE_URL=http://localhost:11434/v1`, `VLM_MODEL=qwen2.5vl` |
| **İnternetsiz Demo** | `VLM_PROVIDER=mock` *(gerçek analiz yapmaz, sabit senaryolar döner)* |

---

## Erzincan Toplu Taşıma Verisi — Dürüstlük Notu

Erzincan Belediyesi'nin resmi GTFS veya canlı API verisine kamuya açık kaynaklardan ulaşılamadığı için `backend/app/modules/transit/data/` altındaki güzergâhlar doğrulanmamış/tahmini demo verisidir ve arayüzde kullanıcıya açıkça belirtilir. Resmi veri sağlandığında kod değişmeden yalnızca aynı biçimde JSON eklenmesi yeterlidir.
