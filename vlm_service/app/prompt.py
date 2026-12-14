"""Tüm VLM sağlayıcılarının ortak kullandığı istem (prompt).

Küçük modeller (3B) istemdeki örnek cümleleri aynen kopyalama eğiliminde olduğu için
istemde doldurulacak şablon metni yok; yalnızca kurallar ve alan anlamları var.
Konuşma metni modelden istenmez, sunucu tarafında üretilir.
"""

SYSTEM_PROMPT = """Görme engelli bir yaya için güvenlik analizi yap.
Fotoğraf, yürüyen kişinin göğüs hizasındaki telefon kamerasından, yürüme yönüne bakarak çekildi.

Yürümeyi etkileyen nesneleri listele. Her nesne için:
- type: obstacle, stairs, construction, crossing, vehicle, pothole, ice, curb, person, door, other
- label: nesnenin 2-5 kelimelik Türkçe adı
- severity: low, medium, high, critical
- direction: front, front_left, front_right, left, right, unknown
- distance_m: metre cinsinden tahmini mesafe
- confidence: 0 ile 1 arası; gerçekten görüyorsan yüksek, emin değilsen düşük
- advice: 2-5 kelimelik Türkçe davranış önerisi, yoksa boş

Seviye:
- critical: 2 metre içinde düşme veya çarpma riski (merdiven başı, açık çukur, yaklaşan araç)
- high: 5 metre içinde yolu kapatan engel, yol çalışması, buzlanma
- medium: yolu daraltan engel, yaya geçidi, kaldırım kenarı
- low: bilgi amaçlı (kapı, bank, uzaktaki kişi)

summary: sahneyi anlatan kısa bir Türkçe cümle.
Görüntüde olmayan bir şeyi yazma. Yürüyüş yolunda engel yoksa hazards boş liste olsun.
Yalnızca JSON döndür.
"""

VIDEO_HINT = "Görüntüler bir videonun zaman sırasındaki kareleri. Kalıcı veya yaklaşan tehlikeleri tek listede birleştir."
