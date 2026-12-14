"""Backend iş kuralları testleri. Çalıştırma (proje kökünden):  python -m pytest backend/tests -q"""
import os
import tempfile
from datetime import timedelta

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db".replace("\\", "/")

import asyncio  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from backend.app.db.database import SessionLocal  # noqa: E402
from backend.app.db.models import Risk, utcnow  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.modules.risks import service as risks  # noqa: E402
from backend.app.modules.vision import router as vision  # noqa: E402

FAKE = {
    "summary": "test", "speech": "Dikkat", "max_severity": "high", "provider": "test", "model": "t",
    "latency_ms": 1, "frames_analyzed": 1,
    "hazards": [
        {"type": "construction", "label": "Yol çalışması", "severity": "high", "direction": "front",
         "distance_m": None, "confidence": 0.9, "advice": ""},
        {"type": "vehicle", "label": "Araç", "severity": "critical", "direction": "front",
         "distance_m": 3, "confidence": 0.9, "advice": ""},  # geçici: haritaya girmemeli
        {"type": "obstacle", "label": "Belirsiz", "severity": "high", "direction": "front",
         "distance_m": 3, "confidence": 0.2, "advice": ""},  # düşük güven: haritaya girmemeli
    ],
}


@pytest.fixture()
def client(monkeypatch):
    async def fake_vlm(*a, **k):
        return FAKE
    monkeypatch.setattr(vision, "call_vlm", fake_vlm)
    with TestClient(app) as c:
        yield c


def analyze(c, user, lat, lng):
    return c.post("/api/vision/analyze", files={"file": ("f.jpg", b"x", "image/jpeg")},
                  data={"user_id": user, "lat": lat, "lng": lng}).json()


def test_filters_and_merges_reports(client):
    r1 = analyze(client, "a", 39.70, 39.40)
    assert [m["type"] for m in r1["mapped_risks"]] == ["construction"]  # araç ve düşük güven elendi
    r2 = analyze(client, "b", 39.70005, 39.40003)  # ~6 m ötede, başka kullanıcı
    assert r2["mapped_risks"][0]["merged"] is True
    assert r2["mapped_risks"][0]["report_count"] == 2
    far = analyze(client, "c", 39.71, 39.40)  # ~1 km ötede: yeni kayıt
    assert far["mapped_risks"][0]["merged"] is False


def test_nearby_and_heartbeat(client):
    analyze(client, "a", 39.60, 39.30)
    hb = client.post("/api/users/heartbeat", json={"user_id": "z", "lat": 39.6005, "lng": 39.30, "mode": "idle"}).json()
    assert hb["nearby_risks"] and hb["nearby_risks"][0]["distance_m"] < 100
    assert any(u["id"] == "z" for u in client.get("/api/users/active").json())


def test_expiry_archives_old_risks(client):
    rid = analyze(client, "a", 39.50, 39.20)["mapped_risks"][0]["id"]
    db = SessionLocal()
    db.get(Risk, rid).expires_at = utcnow() - timedelta(minutes=1)
    db.commit()
    assert asyncio.run(risks.expire_sweep(db)) >= 1
    db.close()
    assert client.get(f"/api/risks?status=expired").json()[0]["id"] == rid


def test_sos_lifecycle(client):
    s = client.post("/api/sos", json={"user_id": "u", "name": "Test", "lat": 39.7, "lng": 39.5}).json()
    assert s["status"] == "pending"
    s = client.patch(f"/api/sos/{s['id']}", json={"status": "in_progress", "handled_by": "Op"}).json()
    assert s["status_tr"] == "Müdahale ediliyor"
    kinds = [e["kind"] for e in client.get("/api/events?kind=sos").json()]
    assert "sos.created" in kinds and "sos.status" in kinds


def test_transit_progress(client):
    line = client.get("/api/transit/lines/D1").json()
    target = line["stops"][6]
    before = line["stops"][5]
    p = client.post("/api/transit/track", json={"line_id": "D1", "lat": before["lat"], "lng": before["lng"],
                                                "target_stop_id": target["id"]}).json()
    assert p["on_route"] and p["target"]["id"] == target["id"] and not p["arrived"]
    p = client.post("/api/transit/track", json={"line_id": "D1", "lat": target["lat"], "lng": target["lng"],
                                                "target_stop_id": target["id"]}).json()
    assert p["arrived"]


def test_transit_estimated_points_are_numbered_and_only_announce_proximity(client):
    lines = client.get("/api/transit/lines").json()
    plans = {line["ref"]: line for line in lines if line.get("estimated")}
    assert plans.keys() == {"1", "2", "3", "4", "6", "7", "9", "10", "14-B"}
    assert all(plan["tracking_available"] and not plan["verified"] for plan in plans.values())
    assert sum(plan["stop_count"] for plan in plans.values()) == 177
    matched = 0
    for summary in plans.values():
        plan = client.get(f"/api/transit/lines/{summary['id']}").json()
        assert len(plan["shape"]) > 2
        assert [s["code"] for s in plan["stops"]] == [str(i) for i in range(1, summary["stop_count"] + 1)]
        for stop in plan["stops"]:
            if stop["kind"] == "map_candidate":
                assert stop["map_reference_url"] and stop["distance_to_estimated_shape_m"] <= 55
                matched += 1
            progress = client.post("/api/transit/track", json={
                "line_id": plan["id"], "target_stop_id": stop["id"], "lat": stop["lat"], "lng": stop["lng"],
            }).json()
            assert progress["target"]["id"] == stop["id"]
            assert progress["near_estimated_target"] and not progress["arrived"]
    assert matched == 14


def test_transit_campus_estimate_warns_before_reaching_reference_point(client):
    plan = client.get("/api/transit/lines/erzincan-14-b").json()
    assert plan["published_stops"] == ["KYK", "Dörtyol", "ULA KYK", "Yalnızbağ Yerleşkesi"]
    campus = plan["stops"][-1]
    assert campus["kind"] == "estimate_off_shape"
    query = {"line_id": plan["id"], "target_stop_id": campus["id"], "lng": campus["lng"]}
    near = client.post("/api/transit/track", json={**query, "lat": campus["lat"] - 0.0018}).json()
    assert 190 < near["target"]["direct_m"] < 220
    assert near["near_estimated_target"] and not near["arrived"]
    far = client.post("/api/transit/track", json={**query, "lat": campus["lat"] - 0.004}).json()
    assert not far["near_estimated_target"] and not far["arrived"]
