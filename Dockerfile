FROM python:3.11-slim AS base
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN groupadd --gid 10001 yolgozu \
    && useradd --uid 10001 --gid 10001 --no-create-home yolgozu

FROM base AS backend
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt \
    && install -d -o yolgozu -g yolgozu /data
COPY backend/app ./backend/app
COPY dashboard ./dashboard
USER yolgozu
EXPOSE 8000
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM base AS vlm
COPY vlm_service/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY vlm_service/app ./vlm_service/app
USER yolgozu
EXPOSE 8001
CMD ["uvicorn", "vlm_service.app.main:app", "--host", "0.0.0.0", "--port", "8001"]
