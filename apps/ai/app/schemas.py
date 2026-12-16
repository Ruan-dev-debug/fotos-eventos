from __future__ import annotations

from pydantic import BaseModel


class Box(BaseModel):
    """Posição do rosto na imagem, em proporção (0 a 1) do tamanho dela."""

    x: float
    y: float
    width: float
    height: float
    #: Confiança da detecção (0 a 1).
    score: float


class Face(BaseModel):
    box: Box
    #: 512 números. Guarde-os como estão; a comparação é feita no banco (pgvector).
    embedding: list[float]


class ImageSize(BaseModel):
    """Tamanho da imagem que foi de fato analisada (já reduzida, se era muito grande)."""

    width: int
    height: int


class DetectResponse(BaseModel):
    model: str
    image: ImageSize
    faces: list[Face]


class SelfieResponse(BaseModel):
    model: str
    face: Face


class HealthResponse(BaseModel):
    status: str
    model: str
    ready: bool
