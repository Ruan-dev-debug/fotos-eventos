import io

import pytest
from PIL import Image

from app.images import MAX_PIXELS, ImageError, decode_image

from .conftest import make_image


def test_converte_para_bgr():
    # vermelho puro em RGB (255,0,0) deve virar (0,0,255) em BGR
    pixels = decode_image(make_image(10, 10, color=(255, 0, 0)), max_side=1000)
    assert tuple(pixels[0, 0]) == (0, 0, 255)
    assert pixels.shape == (10, 10, 3)
    assert pixels.flags["C_CONTIGUOUS"]


def test_aplica_orientacao_do_exif():
    # foto 200 (largura) x 100 (altura) marcada como "girar 90°" deve sair em pé: 100 x 200
    data = make_image(200, 100, fmt="JPEG", exif_orientation=6)
    pixels = decode_image(data, max_side=1000)
    assert pixels.shape[:2] == (200, 100)


def test_reduz_imagem_grande_mantendo_proporcao():
    pixels = decode_image(make_image(4000, 1000), max_side=1000)
    assert pixels.shape[:2] == (250, 1000)


def test_nao_aumenta_imagem_pequena():
    assert decode_image(make_image(120, 80), max_side=1000).shape[:2] == (80, 120)


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_aceita_os_tres_formatos(fmt):
    assert decode_image(make_image(30, 20, fmt=fmt), max_side=100).shape[:2] == (20, 30)


def test_recusa_formato_nao_suportado_mesmo_com_conteudo_valido():
    buf = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buf, "GIF")
    with pytest.raises(ImageError) as e:
        decode_image(buf.getvalue(), max_side=100)
    assert e.value.code == "unsupported_format"


@pytest.mark.parametrize("data", [b"", b"isto nao e imagem", b"\x89PNG\r\n\x1a\n-cortado"])
def test_recusa_lixo_e_arquivo_vazio(data):
    with pytest.raises(ImageError) as e:
        decode_image(data, max_side=100)
    assert e.value.code == "invalid_image"


def test_recusa_resolucao_absurda(monkeypatch):
    monkeypatch.setattr("app.images.MAX_PIXELS", 100)
    with pytest.raises(ImageError) as e:
        decode_image(make_image(20, 20), max_side=100)
    assert e.value.code == "image_too_large"
    assert MAX_PIXELS == 80_000_000
