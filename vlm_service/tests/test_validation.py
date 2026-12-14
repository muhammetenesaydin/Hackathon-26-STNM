"""Model çıktısı doğrulama testleri. Çalıştırma: python -m pytest vlm_service/tests -q"""
from vlm_service.app.providers.base import to_result


def test_model_speech_is_never_used():
    r = to_result({"summary": "", "speech": "Kullanıcıya okunacak en fazla 2 kısa cümle", "hazards": []}, "t", "m")
    assert r.speech == "Önünüzde belirgin bir engel görünmüyor."


def test_template_and_context_leaks_are_dropped():
    r = to_result({
        "summary": "Görüntü telefon kamerasından yürüme yönüne bakarak çekildi.",
        "hazards": [
            {"type": "obstacle", "label": "Kısa Türkçe ad", "severity": "high", "direction": "front", "confidence": 0.9},
            {"type": "person", "label": "yürüyen", "severity": "low", "direction": "front", "confidence": 0.8,
             "advice": "Göğüs hizasındaki telefon kamerasından çekildiğini unutmayın."},
        ],
    }, "t", "m")
    assert r.summary == ""
    assert [h.label for h in r.hazards] == ["yürüyen"]
    assert r.hazards[0].advice == ""


def test_real_obstacle_named_with_context_word_is_kept():
    r = to_result({"hazards": [{"type": "obstacle", "label": "Telefon direği", "severity": "medium",
                                "direction": "front_right", "confidence": 0.7}]}, "t", "m")
    assert r.hazards and r.hazards[0].label == "Telefon direği"


def test_values_are_normalized_and_duplicates_merged():
    r = to_result({"hazards": [
        {"type": "stairs", "label": "Merdiven", "severity": "medium", "direction": "front",
         "confidence": 85, "distance_m": 0},
        {"type": "stairs", "label": "Merdiven başı", "severity": "critical", "direction": "front",
         "confidence": 0.9, "distance_m": 2},
        {"type": "bogus", "label": "x", "severity": "high", "direction": "front", "confidence": 0.9},
    ]}, "t", "m")
    assert len(r.hazards) == 1
    h = r.hazards[0]
    assert h.severity == "critical" and h.distance_m == 2
    assert r.max_severity == "critical" and r.speech.startswith("Dikkat!")
