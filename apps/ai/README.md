# apps/ai

Serviço de IA (Python 3.11 + FastAPI + InsightFace `buffalo_l`). **Etapa 05, parte 2.**

O serviço é **sem estado**: só detecta rostos e gera embeddings (512 números).
Quem guarda e busca é a API (Postgres + pgvector). A selfie **nunca é gravada** aqui.

## Contrato
Todas as rotas (exceto `/health`) exigem o header `x-ai-token: <AI_SERVICE_TOKEN>`.
Coordenadas das caixas são normalizadas (0–1).

- `GET /health` → `{status, model, ...}`
- `POST /v1/faces/detect` (multipart, campo `image`) → rostos da foto: `{faces:[{box, score, embedding}], image:{width,height}}`
- `POST /v1/faces/embed-selfie` (multipart, campo `image`) → embedding do único rosto da selfie.
  Erros 422: `no_face`, `multiple_faces`, `face_too_small`, `invalid_image`, `unsupported_format`.

Erros têm o formato `{"error": "codigo", "message": "texto"}`. Arquivo grande demais → 413.

## Variáveis de ambiente
`AI_SERVICE_TOKEN` (obrigatória, ≥16 caracteres), `FACE_MODEL`, `MODEL_DIR`, `DET_SIZE`, `DET_THRESH`,
`MAX_IMAGE_MB`, `MAX_IMAGE_SIDE`, `MAX_CONCURRENCY`, `SELFIE_MIN_FACE_PX`, `DETECT_MIN_FACE_PX`, `AI_USE_GPU`.

## Testes (sem baixar modelo)
```
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements-dev.txt
pip install cython==3.0.11 wheel && pip install --no-deps --no-build-isolation insightface==0.7.3
pytest -q
```
Com o modelo real (baixa ~300 MB na primeira vez): `AI_REAL_TESTS=1 pytest -q tests/test_real_engine.py`

## Docker
Na raiz do projeto: `docker compose --profile ai up -d --build ai`
A primeira construção é demorada (baixa dependências e o modelo, imagem de ~2 GB). Depois: `http://localhost:8000/health`.
GPU: não habilitada por padrão (CPU atende o início).
