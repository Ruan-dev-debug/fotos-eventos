from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass


class ConfigError(RuntimeError):
    """Configuração inválida: o serviço se recusa a subir."""


def _int(env: Mapping[str, str], key: str, default: int, minimum: int, maximum: int) -> int:
    raw = env.get(key, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ConfigError(f"{key} deve ser um número inteiro (recebido: {raw!r})") from exc
    if not minimum <= value <= maximum:
        raise ConfigError(f"{key} deve estar entre {minimum} e {maximum} (recebido: {value})")
    return value


def _float(env: Mapping[str, str], key: str, default: float, minimum: float, maximum: float) -> float:
    raw = env.get(key, "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ConfigError(f"{key} deve ser um número (recebido: {raw!r})") from exc
    if not minimum <= value <= maximum:
        raise ConfigError(f"{key} deve estar entre {minimum} e {maximum} (recebido: {value})")
    return value


@dataclass(frozen=True)
class Settings:
    #: Senha que a API do projeto envia no cabeçalho `x-ai-token`.
    token: str
    #: Modelo do InsightFace. "buffalo_l" (preciso) ou "buffalo_s" (mais leve e rápido).
    model: str = "buffalo_l"
    #: Pasta onde o modelo fica guardado.
    model_dir: str = "~/.insightface"
    #: Tamanho (px) da imagem que o detector enxerga. Maior acha rostos menores, porém é mais lento.
    det_size: int = 640
    #: Confiança mínima para considerar que algo é um rosto.
    det_thresh: float = 0.5
    max_image_bytes: int = 15 * 1024 * 1024
    #: Imagens maiores que isso (no maior lado) são reduzidas antes de analisar.
    max_image_side: int = 2560
    #: Quantas imagens são analisadas ao mesmo tempo (o resto espera na fila).
    max_concurrency: int = 2
    #: Selfie: largura mínima do rosto, em pixels.
    selfie_min_face_px: int = 80
    #: Fotos de evento: rostos mais estreitos que isso são ignorados (geram vetores pouco confiáveis).
    detect_min_face_px: int = 40
    #: Use GPU NVIDIA (exige a biblioteca onnxruntime-gpu).
    use_gpu: bool = False

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env

        token = env.get("AI_SERVICE_TOKEN", "").strip()
        if len(token) < 16:
            raise ConfigError(
                "Defina AI_SERVICE_TOKEN com ao menos 16 caracteres "
                "(o serviço não sobe sem senha para não ficar aberto)."
            )

        return cls(
            token=token,
            model=env.get("FACE_MODEL", "").strip() or cls.model,
            model_dir=env.get("MODEL_DIR", "").strip() or cls.model_dir,
            det_size=_int(env, "DET_SIZE", cls.det_size, 160, 1280),
            det_thresh=_float(env, "DET_THRESH", cls.det_thresh, 0.1, 0.99),
            max_image_bytes=_int(env, "MAX_IMAGE_MB", 15, 1, 100) * 1024 * 1024,
            max_image_side=_int(env, "MAX_IMAGE_SIDE", cls.max_image_side, 320, 8000),
            max_concurrency=_int(env, "MAX_CONCURRENCY", cls.max_concurrency, 1, 32),
            selfie_min_face_px=_int(env, "SELFIE_MIN_FACE_PX", cls.selfie_min_face_px, 16, 1000),
            detect_min_face_px=_int(env, "DETECT_MIN_FACE_PX", cls.detect_min_face_px, 8, 1000),
            use_gpu=env.get("AI_USE_GPU", "").strip().lower() in {"1", "true", "yes"},
        )
