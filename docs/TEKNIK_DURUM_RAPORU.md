# Teknik Durum Raporu — Eski Proje (VoiceGuide AI)

Kaynak: `C:\Users\erdem\.gemini\antigravity\scratch` (salt okunur incelendi, hiçbir dosyası değiştirilmedi).

## 1. Mevcut mimari

| Parça | Teknoloji | Durum |
|---|---|---|
| `voiceguide_backend/` | FastAPI + SQLAlchemy (SQLite) + Alembic + JWT auth + Gemini (`google-genai`) + edge-tts | Çalışır durumda; ama tek klasörde düz yapı, tur rehberi odaklı |
| `voiceguide_flutter/` | Flutter (camera, geolocator, flutter_map, flutter_tts) | Yeni hedef Expo olduğu için taşınmıyor |
| `voiceguide_web/` | Statik HTML/JSX + Leaflet admin paneli | Tasarım fikri olarak kullanıldı, kod taşınmadı |
| Kök dizindeki `compare_*.py`, `sync_*.py`, `check_*.py`, `temp_served.html` | Tek seferlik yardımcı scriptler | Gereksiz, taşınmadı |

## 2. Yeniden kullanılan parçalar

| Eski dosya | Yeni yer | Not |
|---|---|---|
| `image_utils.py` (`process_image_sync`) | `vlm_service/app/image_utils.py` | Yeniden boyutlandırma/JPEG sıkıştırma aynen korundu |
| `ai_service.py` (Gemini istemcisi + anahtar rotasyonu) | `vlm_service/app/providers/gemini.py` | Rotasyon deseni korundu; çıktı artık yapılandırılmış risk şeması |
| `ai_service.analyze_environment_obstacles` istemi | `vlm_service/app/prompt.py` | Serbest metin yerine JSON şemalı istem |
| `database.py` | `backend/app/db/database.py` | Aynı SQLite/engine deseni |
| `navigation_service.dart` (kerteriz + saat yönü) | `mobile/src/services/geo.ts` | TypeScript'e çevrildi |
| `admin.html` görsel dili (koyu tema, Leaflet) | `dashboard/index.html` | Sıfırdan, gerçek API'ye bağlı yazıldı |

## 3. Taşınmayanlar ve nedenleri

- **`.git` geçmişi** — talimat gereği.
- **`config.py` içindeki gömülü Gemini API anahtarları** — kaynak kodda açık anahtar var ve git geçmişine girmiş. Yeni projede anahtarlar yalnızca `.env` içinde. **Eski anahtarların iptal edilip yenilenmesi önerilir.**
- **`auth.py`** — gömülü `SECRET_KEY`; MVP'de giriş akışı demo süresini yer, kimlik cihaz kimliğiyle tutuluyor. Gerekirse sonradan eklenebilir.
- Turistik yer / wishlist / kalabalık modelleri — yeni problemle ilgisiz.
- `static/audio`, `static/images`, `voiceguide.db` — eski çalışma verisi.
- Flutter projesi — hedef platform Expo (React Native, mobil + web).

## 4. Eksikler (eski projede)

- VLM çıktısı serbest metin; risk türü/seviyesi/yönü yok.
- Model sağlayıcısı koda gömülü (yalnızca Gemini).
- Gerçek zamanlı kanal (WebSocket) yok.
- SOS, ortak risk haritası, toplu taşıma modülü yok.
- Merkezi yapılandırma ve loglama yok; testler elle çalıştırılan scriptler.

## 5. Hackathon kuralı notu

Kılavuz "önceden hazırlanmış proje" kullanımını diskalifiye sebebi sayıyor. Yeni repo ilk commit'ini etkinlik başladıktan sonra almalı ve yukarıdaki yeniden kullanım tablosu README'de açıkça belirtilmelidir (README'nin "Kullanılan kaynaklar" bölümünde var).
