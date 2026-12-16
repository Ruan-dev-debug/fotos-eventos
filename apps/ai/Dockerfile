FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NO_ALBUMENTATIONS_UPDATE=1 \
    MODEL_DIR=/models

WORKDIR /srv

# libgomp1/libglib2.0-0: exigidas pelo onnxruntime/opencv. build-essential só para compilar o insightface.
COPY requirements.txt .
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential libgomp1 libglib2.0-0 \
 && pip install cython==3.0.11 wheel \
 && pip install -r requirements.txt \
 && pip install --no-deps --no-build-isolation insightface==0.7.3 \
 && apt-get purge -y build-essential \
 && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*

# Baixa o modelo na construção da imagem (o container não precisa de internet para subir)
RUN python -c "from insightface.app import FaceAnalysis; FaceAnalysis(name='buffalo_l', root='/models', allowed_modules=['detection','recognition'], providers=['CPUExecutionProvider'])" \
 && rm -f /models/models/buffalo_l.zip /models/buffalo_l.zip

COPY app ./app

RUN useradd --system --uid 10001 ai && chown -R ai /models
USER ai

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status==200 else 1)"

# Um worker só: o modelo ocupa memória e a concorrência é limitada por MAX_CONCURRENCY
CMD ["uvicorn", "app.main:create_app_from_env", "--factory", "--host", "0.0.0.0", "--port", "8000"]
