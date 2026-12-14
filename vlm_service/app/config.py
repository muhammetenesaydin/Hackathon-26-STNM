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


class Settings:
    # gemini | openai_compat | mock
    VLM_PROVIDER = os.getenv("VLM_PROVIDER", "gemini")
    VLM_MODEL = os.getenv("VLM_MODEL", "gemini-2.5-flash")
    # Birden fazla anahtar virgülle verilebilir (rotasyon)
    GEMINI_API_KEYS = [k.strip() for k in os.getenv("GEMINI_API_KEY", "").split(",") if k.strip()]
    OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    # Ana sağlayıcı hata verirse kullanılacak yedek (boş = yedek yok)
    VLM_FALLBACK_PROVIDER = os.getenv("VLM_FALLBACK_PROVIDER", "mock")
    MAX_IMAGE_SIZE = (1024, 1024)
    JPEG_QUALITY = 85
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")


settings = Settings()
