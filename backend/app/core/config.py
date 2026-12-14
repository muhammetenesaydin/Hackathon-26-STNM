"""Merkezi yapılandırma. Tüm sabitler ve bağlantı bilgileri kök .env dosyasından gelir."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def _load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env(ROOT / ".env")


class Settings:
    DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(ROOT / 'backend' / 'yolgozu.db').as_posix()}")
    VLM_SERVICE_URL = os.getenv("VLM_SERVICE_URL", "http://127.0.0.1:8001")
    VLM_TIMEOUT_S = float(os.getenv("VLM_TIMEOUT_S", "20"))  # VLM servisiyle aynı değer; backend +5 sn bekler
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*").split(",")

    # Ortak risk haritası kuralları
    RISK_MERGE_RADIUS_M = float(os.getenv("RISK_MERGE_RADIUS_M", "30"))
    RISK_MIN_CONFIDENCE = float(os.getenv("RISK_MIN_CONFIDENCE", "0.5"))
    NEARBY_ALERT_RADIUS_M = float(os.getenv("NEARBY_ALERT_RADIUS_M", "150"))
    ACTIVE_USER_WINDOW_S = int(os.getenv("ACTIVE_USER_WINDOW_S", "120"))
    EXPIRY_SWEEP_INTERVAL_S = int(os.getenv("EXPIRY_SWEEP_INTERVAL_S", "60"))

    DASHBOARD_DIR = ROOT / "dashboard"


settings = Settings()
