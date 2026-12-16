from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Protocol

import numpy as np

from .config import Settings


@dataclass(frozen=True)
class DetectedFace:
    """Um rosto encontrado. A caixa é NORMALIZADA (0 a 1), independe do tamanho da imagem."""

    x: float
    y: float
    width: float
    height: float
    score: float
    #: Vetor de 512 valores de comprimento 1 (distância de cosseno entre dois rostos = 1 - produto escalar).
    embedding: list[float]
    #: Largura do rosto em pixels, na imagem que foi analisada.
    px_width: int

    @property
    def area(self) -> float:
        return self.width * self.height


class FaceEngine(Protocol):
    model_name: str

    def load(self) -> None: ...

    def detect(self, image_bgr: np.ndarray) -> list[DetectedFace]:
        """Todos os rostos da imagem, do maior para o menor."""
        ...


class InsightFaceEngine:
    """Motor real, baseado no InsightFace (detector + reconhecedor ArcFace)."""

    def __init__(self, settings: Settings) -> None:
        self.model_name = settings.model
        self._settings = settings
        self._app = None

    def load(self) -> None:
        # A biblioteca albumentations (usada pelo insightface) tenta checar atualização na internet.
        os.environ.setdefault("NO_ALBUMENTATIONS_UPDATE", "1")
        # Import tardio: a biblioteca é pesada e os testes com motor falso não precisam dela.
        from insightface.app import FaceAnalysis

        s = self._settings
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if s.use_gpu else ["CPUExecutionProvider"]
        app = FaceAnalysis(
            name=s.model,
            root=s.model_dir,
            providers=providers,
            # Só detecção + reconhecimento: dispensa os modelos de idade/gênero/pontos 3D.
            allowed_modules=["detection", "recognition"],
        )
        app.prepare(ctx_id=0 if s.use_gpu else -1, det_size=(s.det_size, s.det_size), det_thresh=s.det_thresh)
        self._app = app

    def detect(self, image_bgr: np.ndarray) -> list[DetectedFace]:
        if self._app is None:
            raise RuntimeError("Modelo ainda não foi carregado")

        height, width = image_bgr.shape[:2]
        faces: list[DetectedFace] = []
        for f in self._app.get(image_bgr):
            x1, y1, x2, y2 = (float(v) for v in f.bbox)
            x1, y1, x2, y2 = max(0.0, x1), max(0.0, y1), min(float(width), x2), min(float(height), y2)
            if x2 <= x1 or y2 <= y1:
                continue
            faces.append(
                DetectedFace(
                    x=x1 / width,
                    y=y1 / height,
                    width=(x2 - x1) / width,
                    height=(y2 - y1) / height,
                    score=float(f.det_score),
                    embedding=[round(float(v), 6) for v in f.normed_embedding],
                    px_width=int(round(x2 - x1)),
                )
            )
        faces.sort(key=lambda face: face.area, reverse=True)
        return faces
