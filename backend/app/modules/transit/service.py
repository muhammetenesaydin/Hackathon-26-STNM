"""Toplu taşıma: hat verisi yükleme ve kullanıcının hat üzerindeki ilerlemesini hesaplama.

Veri kaynağı değiştirilebilir: data/*.json dosyaları aynı biçimde olduğu sürece
(GTFS'ten veya belediye API'sinden üretilmiş) kod değişmeden çalışır.
"""
import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Optional

from ...core.geo import haversine_m

DATA_DIR = Path(__file__).parent / "data"
ESTIMATED_ROUTE_TOLERANCE_M = 170
ESTIMATED_ALERT_RADIUS_M = 260


@lru_cache
def load_lines() -> dict:
    lines = {}
    for f in sorted(DATA_DIR.glob("*.json")):
        payload = json.loads(f.read_text(encoding="utf-8"))
        for line in payload["lines"]:
            line["city"] = payload.get("city")
            lines[line["id"]] = line
    return lines


def can_track(line: dict) -> bool:
    return bool(line["stops"]) and len(line["shape"]) >= 2


def _project(lat, lng, a, b):
    """Noktayı a-b doğru parçasına izdüşürür (küçük mesafelerde düzlem yaklaşımı)."""
    k = math.cos(math.radians(lat))
    ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], lng * k, lat
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), t


def _shape_cum(line: dict):
    if "_cum" not in line:
        cum = [0.0]
        s = line["shape"]
        for i in range(1, len(s)):
            cum.append(cum[-1] + haversine_m(s[i - 1][0], s[i - 1][1], s[i][0], s[i][1]))
        line["_cum"] = cum
    return line["_cum"]


def progress(line_id: str, lat: float, lng: float, target_stop_id: Optional[str] = None) -> dict:
    """Kullanıcının güzergâh üzerindeki konumu, sıradaki durak ve hedef durağa kalan mesafe."""
    line = load_lines()[line_id]
    shape, cum = line["shape"], _shape_cum(line)
    best = (float("inf"), 0.0)
    for i in range(1, len(shape)):
        p, t = _project(lat, lng, shape[i - 1], shape[i])
        d = haversine_m(lat, lng, p[0], p[1])
        if d < best[0]:
            best = (d, cum[i - 1] + t * (cum[i] - cum[i - 1]))
    off_route_m, along = best
    estimated = bool(line.get("estimated"))
    on_route = off_route_m <= (ESTIMATED_ROUTE_TOLERANCE_M if estimated else 60)

    stops = line["stops"]
    route_stops = [s for s in stops if s["dist_from_start_m"] is not None]
    upcoming = [s for s in route_stops if s["dist_from_start_m"] >= along - 25]
    next_stop = upcoming[0] if upcoming else None
    target = next((s for s in stops if s["id"] == target_stop_id), None)

    def info(s):
        if not s:
            return None
        distance_along = s["dist_from_start_m"]
        return {**s, "remaining_m": max(0, round(distance_along - along)) if distance_along is not None else None,
                "direct_m": round(haversine_m(lat, lng, s["lat"], s["lng"]))}

    tgt = info(target)
    stops_left = None
    if target and target["dist_from_start_m"] is not None:
        stops_left = sum(1 for s in upcoming if s["dist_from_start_m"] <= target["dist_from_start_m"])
    near_estimated_target = bool(
        estimated and tgt and tgt["direct_m"] <= ESTIMATED_ALERT_RADIUS_M
        and (on_route or tgt.get("kind") == "estimate_off_shape")
    )
    return {
        "line_id": line_id,
        "along_m": round(along),
        "off_route_m": round(off_route_m),
        "on_route": on_route,
        "next_stop": info(next_stop),
        "after_next": info(upcoming[1]) if len(upcoming) > 1 else None,
        "target": tgt,
        "stops_until_target": stops_left,
        "near_estimated_target": near_estimated_target,
        "arrived": bool(
            not estimated and on_route and tgt and tgt["dist_from_start_m"] is not None
            and -60 <= tgt["dist_from_start_m"] - along <= 30 and tgt["direct_m"] <= 60
        ),
    }
