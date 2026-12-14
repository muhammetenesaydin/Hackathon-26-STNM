#!/bin/sh
# Tek konteynerde iki servis: görüntü servisi yalnızca içeriden (127.0.0.1),
# API dışarıya, barındırma servisinin verdiği $PORT üzerinden açılır.
set -e
export FORWARDED_ALLOW_IPS="${FORWARDED_ALLOW_IPS:-*}"
uvicorn vlm_service.app.main:app --host 127.0.0.1 --port "${VLM_PORT:-8001}" &
exec uvicorn backend.app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers
