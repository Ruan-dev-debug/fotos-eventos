import io

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.engine import DetectedFace
from app.main import create_app

TOKEN = "token-de-teste-1234567890"
IMG_W, IMG_H = 400, 300


def make_settings(**overrides) -> Settings:
    base = dict(token=TOKEN, max_image_bytes=200_000, max_concurrency=2)
    base.update(overrides)
    return Settings(**base)


def make_image(width=IMG_W, height=IMG_H, color=(200, 100, 50), fmt="PNG", exif_orientation=None) -> bytes:
    img = Image.new("RGB", (width, height), color)
    buf = io.BytesIO()
    kwargs = {}
    if exif_orientation is not None:
        exif = Image.Exif()
        exif[0x0112] = exif_orientation
        kwargs["exif"] = exif
    img.save(buf, fmt, **kwargs)
    return buf.getvalue()


def make_noise_image(side=500) -> bytes:
    """PNG de ruído: não comprime, serve para passar do limite de tamanho."""
    arr = np.random.default_rng(1).integers(0, 255, (side, side, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "PNG")
    return buf.getvalue()


def fake_face(px_width: int, x=0.1, y=0.1, score=0.99) -> DetectedFace:
    """Rosto de mentira numa imagem IMG_W x IMG_H, com a largura pedida em pixels."""
    width = px_width / IMG_W
    height = (px_width * 1.25) / IMG_H
    embedding = [1.0] + [0.0] * 511
    return DetectedFace(x=x, y=y, width=width, height=height, score=score, embedding=embedding, px_width=px_width)


class FakeEngine:
    """Motor falso: devolve os rostos que o teste mandar, sem carregar modelo nenhum."""

    model_name = "fake"

    def __init__(self) -> None:
        self.faces: list[DetectedFace] = []
        self.loaded = False
        self.seen_shapes: list[tuple] = []
        self.seen_images: list[np.ndarray] = []

    def load(self) -> None:
        self.loaded = True

    def detect(self, image_bgr):
        self.seen_shapes.append(image_bgr.shape)
        self.seen_images.append(image_bgr)
        return list(self.faces)


@pytest.fixture
def engine() -> FakeEngine:
    return FakeEngine()


@pytest.fixture
def client(engine):
    # `with` dispara o carregamento do motor (lifespan), como acontece de verdade.
    with TestClient(create_app(make_settings(), engine)) as c:
        yield c


@pytest.fixture
def auth():
    return {"x-ai-token": TOKEN}
