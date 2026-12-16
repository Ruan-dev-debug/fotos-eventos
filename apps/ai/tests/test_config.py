import pytest

from app.config import ConfigError, Settings

TOKEN = "token-de-teste-1234567890"


def test_sem_token_o_servico_nao_sobe():
    with pytest.raises(ConfigError, match="AI_SERVICE_TOKEN"):
        Settings.from_env({})


def test_token_curto_demais_nao_sobe():
    with pytest.raises(ConfigError, match="AI_SERVICE_TOKEN"):
        Settings.from_env({"AI_SERVICE_TOKEN": "curto"})


def test_padroes():
    s = Settings.from_env({"AI_SERVICE_TOKEN": TOKEN})
    assert s.model == "buffalo_l"
    assert s.max_image_bytes == 15 * 1024 * 1024
    assert s.max_concurrency == 2
    assert s.use_gpu is False


def test_le_valores_do_ambiente():
    s = Settings.from_env(
        {"AI_SERVICE_TOKEN": TOKEN, "FACE_MODEL": "buffalo_s", "MAX_IMAGE_MB": "5", "AI_USE_GPU": "true",
         "DET_THRESH": "0.7", "SELFIE_MIN_FACE_PX": "120"}
    )
    assert (s.model, s.max_image_bytes, s.use_gpu, s.det_thresh, s.selfie_min_face_px) == (
        "buffalo_s", 5 * 1024 * 1024, True, 0.7, 120)


@pytest.mark.parametrize("env", [{"MAX_CONCURRENCY": "0"}, {"DET_THRESH": "2"}, {"MAX_IMAGE_MB": "abc"}, {"DET_SIZE": "10"}])
def test_valores_invalidos_sao_recusados_com_mensagem_clara(env):
    with pytest.raises(ConfigError):
        Settings.from_env({"AI_SERVICE_TOKEN": TOKEN, **env})
