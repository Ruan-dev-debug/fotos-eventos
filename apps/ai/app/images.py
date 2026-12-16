from __future__ import annotations

import io

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
#: Limite de pixels (proteção contra "bombas de descompressão": arquivo pequeno que vira imagem gigante).
MAX_PIXELS = 80_000_000


class ImageError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def decode_image(data: bytes, max_side: int) -> np.ndarray:
    """
    Converte os bytes de uma foto em matriz BGR (formato que o InsightFace/OpenCV espera).

    - confere o formato pelo CONTEÚDO (JPEG, PNG ou WebP);
    - aplica a orientação do EXIF (foto de celular deitada fica em pé);
    - reduz se o maior lado passar de `max_side`.
    """
    if not data:
        raise ImageError("invalid_image", "Arquivo vazio")

    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in ALLOWED_FORMATS:
            raise ImageError("unsupported_format", "Formato não suportado (use JPEG, PNG ou WebP)")
        if img.width * img.height > MAX_PIXELS:
            raise ImageError("image_too_large", "Imagem com resolução grande demais")
        img.load()
    except ImageError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise ImageError("invalid_image", "Arquivo não é uma imagem válida") from exc

    img = ImageOps.exif_transpose(img).convert("RGB")
    if max(img.size) > max_side:
        img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)  # mantém a proporção

    rgb = np.asarray(img)
    return np.ascontiguousarray(rgb[:, :, ::-1])  # RGB -> BGR
