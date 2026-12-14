# Mimari

```mermaid
flowchart LR
  subgraph Istemciler
    M["Mobil uygulama<br/>Expo (iOS / Android / Web)"]
    P["Yönetim paneli<br/>dashboard/index.html"]
  end
  subgraph Sunucu
    A["Backend API<br/>FastAPI :8000"]
    V["VLM servisi<br/>FastAPI :8001"]
    D[("SQLite / PostgreSQL")]
    WS(("WebSocket /ws"))
  end
  G["VLM sağlayıcısı<br/>Ollama qwen2.5vl:3b (varsayılan) · Gemini · OpenAI uyumlu · mock"]

  M -- "görüntü / video, konum" --> A
  A -- "HTTP /v1/analyze" --> V --> G
  A --> D
  A --> WS
  WS -- "risk, SOS, kullanıcı olayları" --> P
  WS --> M
  P -- "doğrula / reddet / SOS durumu" --> A
```

## Katmanlar

| Katman | Klasör | Sorumluluk |
|---|---|---|
| İstemci | `mobile/` | Kamera, GPS, pusula, sesli uyarı (`expo-speech`), titreşim (`expo-haptics`), SOS, durak takibi |
| İstemci | `dashboard/` | Kurum paneli ve herkese açık ortak harita (`map.html`, mobilde de gömülü) |
| API | `backend/app/modules/*` | Her alan ayrı modül: `vision`, `risks`, `sos`, `users`, `transit`, `events` |
| Çekirdek | `backend/app/core` | Merkezi yapılandırma (`.env`), WebSocket yayın merkezi, coğrafi hesaplar |
| Veri | `backend/app/db` | SQLAlchemy modelleri: `User`, `Risk`, `RiskReport`, `SosCall`, `Event` |
| Yapay zekâ | `vlm_service/` | Bağımsız servis; sağlayıcı arayüzü + ortak çıktı şeması |

## Önemli kararlar

- **VLM ayrı servis**: GPU'lu ayrı makineye taşınabilir, bağımsız ölçeklenir. Backend yalnızca `AnalysisResult` sözleşmesini bilir.
- **Model değişimi = yapılandırma**: `.env` içinde `VLM_PROVIDER` / `VLM_MODEL`. Yeni model = `VLMProvider`'dan türeyen tek dosya + `registry.py`'de bir satır. İnce ayarlı kendi modelimiz vLLM ile sunulursa `openai_compat` sağlayıcısıyla kod değişmeden bağlanır.
- **Yedek sağlayıcı**: Ana model hata verirse `VLM_FALLBACK_PROVIDER` ile tanımlı gerçek bir model devreye girer. `mock` yedek olarak kabul edilmez, çünkü uydurma tehlikeler okunurdu.
- **Canlı mod güvenliği**: Model çıktısı şemaya zorlanır ve doğrulanır, konuşma metni sunucuda kurulur, tehlikeler ardışık karelerde teyit edilir (`vision/live_filter.py`), kesinti sesle bildirilir.
- **Ortak harita kuralları** (`modules/risks/service.py`):
  - Haritaya yalnızca kalıcı türler girer (araç/yaya gibi geçici nesneler girmez), seviye ≥ orta, güven ≥ 0,5.
  - Tehlike, pusula yönü ve tahmini mesafeyle kullanıcının önüne yerleştirilir.
  - 30 m içindeki aynı türden bildirimler birleşir: konum ağırlıklı ortalanır, bildirim sayısı artar, en yüksek seviye korunur.
  - Türe göre geçerlilik süresi (buzlanma 12 sa, engel 6 sa, yol çalışması 3 gün, merdiven 30 gün). Süresi dolan kayıtlar arka plan görevinde `expired` olarak arşivlenir; silinmez.
  - İnsan onayı: panel operatörü riski doğrular / reddeder / arşivler.
- **Mahremiyet**: Görüntüler sunucuda saklanmaz; yalnızca yapılandırılmış sonuç tutulur. Kullanıcı ortak haritaya katkıyı kapatabilir.
- **Gerçek zamanlılık**: Tek `/ws` kanalı; olay tipleri `risk.created`, `risk.updated`, `sos.created`, `sos.updated`, `user.presence`, `event`.

## Ölçek notu

1000 kat kullanıcıda: SQLite → PostgreSQL + PostGIS (yakınlık sorguları), WebSocket hub → Redis pub/sub ile çok sunucu, VLM servisi yatay ölçeklenir / kuyruk (ör. Redis + worker) arkasına alınır. Modül sınırları değişmez.
