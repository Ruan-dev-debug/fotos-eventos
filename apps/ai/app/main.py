from __future__ import annotations

import hmac
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .config import Settings
from .engine import DetectedFace, FaceEngine, InsightFaceEngine
from .images import ImageError, decode_image
from .schemas import Box, DetectResponse, Face, HealthResponse, ImageSize, SelfieResponse

log = logging.getLogger("fotos-ai")

#: A selfie é ambígua se o 2º maior rosto tiver pelo menos esta fração da área do maior.
AMBIGUOUS_SECOND_FACE_RATIO = 0.5


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def to_face(f: DetectedFace) -> Face:
    return Face(
        box=Box(x=f.x, y=f.y, width=f.width, height=f.height, score=f.score),
        embedding=f.embedding,
    )


def pick_selfie_face(faces: list[DetectedFace], min_face_px: int) -> DetectedFace:
    """Escolhe o rosto da selfie ou explica por que não dá (mensagens podem ir direto ao cliente)."""
    if not faces:
        raise ApiError(422, "no_face", "Não encontramos um rosto na foto. Tente de novo com o rosto bem visível.")

    faces = sorted(faces, key=lambda f: f.area, reverse=True)
    main = faces[0]
    if len(faces) > 1 and faces[1].area >= AMBIGUOUS_SECOND_FACE_RATIO * main.area:
        raise ApiError(422, "multiple_faces", "Apareceu mais de um rosto na foto. Tire a selfie sozinho(a).")
    if main.px_width < min_face_px:
        raise ApiError(422, "face_too_small", "O rosto ficou pequeno demais. Aproxime o celular e tente de novo.")
    return main


def create_app(settings: Settings, engine: FaceEngine) -> FastAPI:
    limiter = threading.BoundedSemaphore(settings.max_concurrency)
    state = {"ready": False}

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await run_in_threadpool(engine.load)  # falha rápido se o modelo não carregar
        state["ready"] = True
        log.info("Modelo %s carregado", engine.model_name)
        yield

    app = FastAPI(title="Fotos — serviço de IA", version="0.1.0", lifespan=lifespan)

    # ---------- Erros no mesmo formato: {"error": "codigo", "message": "texto"} ----------

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return JSONResponse({"error": exc.code, "message": exc.message}, status_code=exc.status)

    @app.exception_handler(ImageError)
    async def _image_error(_: Request, exc: ImageError):
        status = 413 if exc.code == "image_too_large" else 422
        return JSONResponse({"error": exc.code, "message": exc.message}, status_code=status)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, __: RequestValidationError):
        return JSONResponse(
            {"error": "invalid_request", "message": "Envie a imagem no campo 'image' (multipart/form-data)"},
            status_code=422,
        )

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception):
        log.exception("erro inesperado", exc_info=exc)
        return JSONResponse({"error": "internal", "message": "Erro interno"}, status_code=500)

    # ---------- Segurança e utilidades ----------

    def require_token(x_ai_token: str | None = Header(default=None)) -> None:
        if x_ai_token is None or not hmac.compare_digest(x_ai_token.encode(), settings.token.encode()):
            raise ApiError(401, "unauthorized", "Token inválido")

    def read_image(upload: UploadFile) -> tuple:
        data = upload.file.read(settings.max_image_bytes + 1)
        if len(data) > settings.max_image_bytes:
            mb = settings.max_image_bytes // (1024 * 1024)
            raise ApiError(413, "file_too_large", f"Imagem maior que {mb} MB")
        image = decode_image(data, settings.max_image_side)
        return image, image.shape[1], image.shape[0]

    def analyze(image) -> list[DetectedFace]:
        with limiter:  # no máximo `max_concurrency` análises ao mesmo tempo
            return engine.detect(image)

    # ---------- Rotas ----------

    @app.get("/health", response_model=HealthResponse)
    def health():
        return HealthResponse(status="ok", model=engine.model_name, ready=state["ready"])

    @app.post("/v1/faces/detect", response_model=DetectResponse, dependencies=[Depends(require_token)])
    def detect(image: UploadFile = File(...)):
        """Foto de evento: devolve TODOS os rostos (exceto os pequenos demais para serem confiáveis)."""
        pixels, width, height = read_image(image)
        faces = [f for f in analyze(pixels) if f.px_width >= settings.detect_min_face_px]
        return DetectResponse(
            model=engine.model_name,
            image=ImageSize(width=width, height=height),
            faces=[to_face(f) for f in faces],
        )

    @app.post("/v1/faces/embed-selfie", response_model=SelfieResponse, dependencies=[Depends(require_token)])
    def embed_selfie(image: UploadFile = File(...)):
        """Selfie do cliente: exige exatamente um rosto claro e devolve o vetor dele."""
        pixels, _, _ = read_image(image)
        face = pick_selfie_face(analyze(pixels), settings.selfie_min_face_px)
        return SelfieResponse(model=engine.model_name, face=to_face(face))

    return app


def create_app_from_env() -> FastAPI:
    """Ponto de entrada do uvicorn (`--factory`): lê o ambiente e usa o motor real."""
    logging.basicConfig(level=logging.INFO)
    settings = Settings.from_env()
    return create_app(settings, InsightFaceEngine(settings))
