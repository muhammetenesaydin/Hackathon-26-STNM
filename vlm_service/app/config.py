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
    # ollama | gemini | openai_compat | mock
    VLM_PROVIDER = os.getenv("VLM_PROVIDER", "ollama")
    VLM_MODEL = os.getenv("VLM_MODEL", "qwen2.5vl:3b")
    # Birden fazla anahtar virgülle verilebilir (rotasyon)
    GEMINI_API_KEYS = [k.strip() for k in os.getenv("GEMINI_API_KEY", "").split(",") if k.strip()]
    OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "http://127.0.0.1:11434/v1")
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    OLLAMA_KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "60m")
    # Tek bir analiz için üst süre; aşılırsa istemciye hata döner (sessizce beklemez)
    VLM_TIMEOUT_S = float(os.getenv("VLM_TIMEOUT_S", "20"))
    # Ana sağlayıcı hata verirse kullanılacak GERÇEK yedek (boş = yedek yok).
    # Güvenlik: "mock" asla yedek olarak kullanılmaz; uydurma tehlike okunmasına yol açar.
    VLM_FALLBACK_PROVIDER = os.getenv("VLM_FALLBACK_PROVIDER", "")
    # Küçük model için 768 px yeterli ve daha hızlı
    MAX_IMAGE_SIZE = (768, 768)
    JPEG_QUALITY = 80
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")


settings = Settings()
