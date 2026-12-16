"""
Testes com o modelo REAL (InsightFace). Ficam "skipped" por padrão porque baixam ~300 MB na primeira vez.

    AI_REAL_TESTS=1 pytest tests/test_real_engine.py

(no Docker: docker compose --profile ai run --rm -e AI_REAL_TESTS=1 ai python -m pytest ... — veja o README)
"""
import io
import os

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.engine import InsightFaceEngine
from app.images import decode_image
from app.main import create_app

pytestmark = pytest.mark.skipif(os.environ.get("AI_REAL_TESTS") != "1", reason="defina AI_REAL_TESTS=1 para usar o modelo real")

TOKEN = "token-de-teste-1234567890"


def to_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "JPEG", quality=92)
    return buf.getvalue()


@pytest.fixture(scope="module")
def settings():
    env = {"AI_SERVICE_TOKEN": TOKEN}
    if os.environ.get("MODEL_DIR"):
        env["MODEL_DIR"] = os.environ["MODEL_DIR"]
    return Settings.from_env(env)


@pytest.fixture(scope="module")
def engine(settings):
    e = InsightFaceEngine(settings)
    e.load()
    return e


@pytest.fixture(scope="module")
def astronaut():
    skimage_data = pytest.importorskip("skimage.data")
    return skimage_data.astronaut()  # foto de uma pessoa, 512x512 RGB


def test_acha_o_rosto_e_gera_vetor_normalizado(engine, astronaut):
    faces = engine.detect(decode_image(to_bytes(astronaut), 2560))
    assert len(faces) == 1
    f = faces[0]
    assert len(f.embedding) == 512
    assert abs(np.linalg.norm(f.embedding) - 1.0) < 1e-3
    assert 0 <= f.x < 1 and 0 <= f.y < 1 and f.x + f.width <= 1.0001 and f.y + f.height <= 1.0001
    assert f.score > 0.5 and f.px_width > 60


def test_reconhece_a_mesma_pessoa_em_outra_foto(engine, astronaut):
    base = engine.detect(decode_image(to_bytes(astronaut), 2560))[0]
    variant = (
        Image.fromarray(astronaut).resize((300, 300)).point(lambda v: int(v * 0.8)).transpose(Image.FLIP_LEFT_RIGHT)
    )
    other = engine.detect(decode_image(to_bytes(np.asarray(variant)), 2560))[0]
    similarity = float(np.dot(base.embedding, other.embedding))
    assert similarity > 0.7, f"mesma pessoa deveria ter similaridade alta, deu {similarity:.3f}"


def test_imagem_sem_rosto_devolve_lista_vazia(engine):
    skimage_data = pytest.importorskip("skimage.data")
    assert engine.detect(decode_image(to_bytes(skimage_data.cat()), 2560)) == []
    noise = (np.random.default_rng(1).random((480, 640, 3)) * 255).astype("uint8")
    assert engine.detect(decode_image(to_bytes(noise), 2560)) == []


def test_fluxo_completo_pela_api(settings, engine, astronaut):
    headers = {"x-ai-token": TOKEN}
    with TestClient(create_app(settings, engine)) as client:
        files = {"image": ("foto.jpg", to_bytes(astronaut), "image/jpeg")}
        detect = client.post("/v1/faces/detect", files=files, headers=headers)
        assert detect.status_code == 200 and len(detect.json()["faces"]) == 1

        selfie = client.post("/v1/faces/embed-selfie", files=files, headers=headers)
        assert selfie.status_code == 200
        assert selfie.json()["face"]["embedding"] == detect.json()["faces"][0]["embedding"]
