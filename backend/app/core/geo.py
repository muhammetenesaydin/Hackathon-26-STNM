"""Coğrafi yardımcılar (mesafe, kerteriz, yaklaşık kutu sorgusu)."""
import math

EARTH_R = 6371000.0


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(a))


def bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def bbox(lat: float, lng: float, radius_m: float):
    """Veritabanı ön filtresi için yaklaşık sınır kutusu."""
    dlat = radius_m / 111_320
    dlng = radius_m / (111_320 * max(math.cos(math.radians(lat)), 0.01))
    return lat - dlat, lat + dlat, lng - dlng, lng + dlng


def offset(lat: float, lng: float, bearing: float, dist_m: float):
    """Bir noktadan belirli yön ve mesafedeki noktayı verir (tehlikeyi kullanıcının önüne yerleştirmek için)."""
    b = math.radians(bearing)
    dlat = dist_m * math.cos(b) / 111_320
    dlng = dist_m * math.sin(b) / (111_320 * max(math.cos(math.radians(lat)), 0.01))
    return lat + dlat, lng + dlng
