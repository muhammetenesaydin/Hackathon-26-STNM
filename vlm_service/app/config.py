"""VLM servisi yapılandırması — tüm değerler ortam değişkeninden / kök .env dosyasından okunur."""
import os
from pathlib import Path


def load_env_file(path: Path) -> None:
    """python-dotenv'e bağımlı olmamak için minimal .env yükleyici."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


ROOT = Path(__file__).resolve().parents[2]
load_env_file(ROOT / ".env")


def _collect_gemini_keys() -> list[str]:
    """GEMINI_API_KEY (virgüllü) ve GEMINI_API_KEY_1, _2, ... değişkenlerinden tüm anahtarları toplar."""
    raw: list[str] = []
    base = os.getenv("GEMINI_API_KEY", "")
    if base:
        raw.extend(k.strip() for k in base.split(",") if k.strip())

    numbered = []
    for k, v in os.environ.items():
        if k.startswith("GEMINI_API_KEY_") and v.strip():
            suffix = k[len("GEMINI_API_KEY_"):]
            order = (0, int(suffix)) if suffix.isdigit() else (1, suffix)
            numbered.append((order, v.strip()))
    numbered.sort(key=lambda item: item[0])
    for _, val in numbered:
        raw.extend(part.strip() for part in val.split(",") if part.strip())

    # Tekrarlanan anahtarları sırayı bozmadan ele
    seen: set[str] = set()
    unique: list[str] = []
    for key in raw:
        if key not in seen:
            seen.add(key)
            unique.append(key)
    return unique


class Settings:
    # gemini | openai_compat | mock
    VLM_PROVIDER = os.getenv("VLM_PROVIDER", "gemini")
    VLM_MODEL = os.getenv("VLM_MODEL", "gemini-3.5-flash-lite")
    # Gemini Live API (WebSocket) modeli
    VLM_LIVE_MODEL = os.getenv("VLM_LIVE_MODEL", "gemini-4-live")
    # Birden fazla anahtar GEMINI_API_KEY=k1,k2 veya GEMINI_API_KEY_1..N ile verilebilir (rotasyon)
    GEMINI_API_KEYS = _collect_gemini_keys()
    OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    # Ana sağlayıcı hata verirse kullanılacak yedek (boş = yedek yok)
    VLM_FALLBACK_PROVIDER = os.getenv("VLM_FALLBACK_PROVIDER", "mock")
    MAX_IMAGE_SIZE = (448, 448)
    JPEG_QUALITY = 55
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")


settings = Settings()
