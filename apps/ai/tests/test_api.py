import threading
import time

from fastapi.testclient import TestClient

from app.main import create_app

from .conftest import TOKEN, FakeEngine, fake_face, make_image, make_noise_image, make_settings


def post(client, path, data, headers, name="image", filename="foto.png", mime="image/png"):
    return client.post(path, files={name: (filename, data, mime)}, headers=headers)


# ---------- saúde e segurança ----------

def test_health_nao_exige_token_e_informa_modelo(client, engine):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "model": "fake", "ready": True}
    assert engine.loaded


def test_rotas_exigem_token(client):
    img = make_image()
    for path in ("/v1/faces/detect", "/v1/faces/embed-selfie"):
        assert post(client, path, img, {}).status_code == 401
        assert post(client, path, img, {"x-ai-token": "errado-errado-errado"}).status_code == 401
        body = post(client, path, img, {"x-ai-token": ""}).json()
        assert body["error"] == "unauthorized"


def test_motor_nao_e_chamado_sem_token(client, engine):
    post(client, "/v1/faces/detect", make_image(), {})
    assert engine.seen_shapes == []


# ---------- /v1/faces/detect ----------

def test_detect_devolve_todos_os_rostos_com_caixa_normalizada(client, engine, auth):
    engine.faces = [fake_face(120, x=0.1), fake_face(60, x=0.6)]
    r = post(client, "/v1/faces/detect", make_image(), auth)

    assert r.status_code == 200
    body = r.json()
    assert body["model"] == "fake"
    assert body["image"] == {"width": 400, "height": 300}
    assert len(body["faces"]) == 2
    face = body["faces"][0]
    assert len(face["embedding"]) == 512
    assert set(face["box"]) == {"x", "y", "width", "height", "score"}
    assert all(0 <= face["box"][k] <= 1 for k in ("x", "y", "width", "height", "score"))
    assert face["box"]["width"] == 120 / 400


def test_detect_ignora_rostos_pequenos_demais(client, engine, auth):
    engine.faces = [fake_face(100), fake_face(20)]  # mínimo padrão: 40 px
    faces = post(client, "/v1/faces/detect", make_image(), auth).json()["faces"]
    assert len(faces) == 1
    assert faces[0]["box"]["width"] == 100 / 400


def test_detect_sem_rostos_e_um_resultado_valido(client, engine, auth):
    r = post(client, "/v1/faces/detect", make_image(), auth)
    assert r.status_code == 200
    assert r.json()["faces"] == []


def test_detect_informa_o_tamanho_da_imagem_reduzida(engine, auth):
    settings = make_settings(max_image_side=200, max_image_bytes=5_000_000)
    with TestClient(create_app(settings, engine)) as c:
        r = post(c, "/v1/faces/detect", make_image(1000, 500), auth)
    assert r.json()["image"] == {"width": 200, "height": 100}
    assert engine.seen_shapes[-1][:2] == (100, 200)


# ---------- erros de arquivo ----------

def test_arquivo_que_nao_e_imagem(client, auth):
    r = post(client, "/v1/faces/detect", b"texto qualquer", auth, filename="a.jpg", mime="image/jpeg")
    assert r.status_code == 422
    assert r.json()["error"] == "invalid_image"


def test_formato_nao_suportado(client, auth):
    gif = make_image(fmt="GIF")
    r = post(client, "/v1/faces/detect", gif, auth, filename="a.gif", mime="image/gif")
    assert (r.status_code, r.json()["error"]) == (422, "unsupported_format")


def test_arquivo_grande_demais(client, auth):
    r = post(client, "/v1/faces/detect", make_noise_image(), auth)  # > 200 KB (limite do teste)
    assert (r.status_code, r.json()["error"]) == (413, "file_too_large")


def test_campo_com_nome_errado(client, auth):
    r = post(client, "/v1/faces/detect", make_image(), auth, name="foto")
    assert (r.status_code, r.json()["error"]) == (422, "invalid_request")


def test_requisicao_sem_arquivo(client, auth):
    r = client.post("/v1/faces/detect", headers=auth)
    assert (r.status_code, r.json()["error"]) == (422, "invalid_request")


def test_erro_interno_nao_vaza_detalhes(engine, auth):
    def boom(_):
        raise RuntimeError("segredo interno /caminho/do/servidor")

    engine.detect = boom
    with TestClient(create_app(make_settings(), engine), raise_server_exceptions=False) as c:
        r = post(c, "/v1/faces/detect", make_image(), auth)
    assert r.status_code == 500
    assert r.json() == {"error": "internal", "message": "Erro interno"}


# ---------- /v1/faces/embed-selfie ----------

def test_selfie_com_um_rosto(client, engine, auth):
    engine.faces = [fake_face(150)]
    r = post(client, "/v1/faces/embed-selfie", make_image(), auth)
    assert r.status_code == 200
    body = r.json()
    assert len(body["face"]["embedding"]) == 512
    assert body["model"] == "fake"


def test_selfie_sem_rosto(client, auth):
    r = post(client, "/v1/faces/embed-selfie", make_image(), auth)
    assert (r.status_code, r.json()["error"]) == (422, "no_face")


def test_selfie_com_duas_pessoas_e_recusada(client, engine, auth):
    engine.faces = [fake_face(150), fake_face(130, x=0.6)]  # o segundo tem ~75% da área do primeiro
    r = post(client, "/v1/faces/embed-selfie", make_image(), auth)
    assert (r.status_code, r.json()["error"]) == (422, "multiple_faces")


def test_selfie_ignora_rosto_pequeno_ao_fundo(client, engine, auth):
    engine.faces = [fake_face(90, x=0.6), fake_face(200)]  # fundo com ~20% da área
    r = post(client, "/v1/faces/embed-selfie", make_image(), auth)
    assert r.status_code == 200
    assert r.json()["face"]["box"]["width"] == 200 / 400  # escolheu o maior, mesmo vindo em 2º


def test_selfie_com_rosto_pequeno_demais(client, engine, auth):
    engine.faces = [fake_face(50)]  # mínimo padrão da selfie: 80 px
    r = post(client, "/v1/faces/embed-selfie", make_image(), auth)
    assert (r.status_code, r.json()["error"]) == (422, "face_too_small")


def test_mensagens_de_erro_da_selfie_estao_em_portugues(client, engine, auth):
    msg = post(client, "/v1/faces/embed-selfie", make_image(), auth).json()["message"]
    assert "rosto" in msg.lower()


# ---------- concorrência ----------

def test_limita_analises_simultaneas(auth):
    active = {"now": 0, "max": 0}
    lock = threading.Lock()

    class SlowEngine(FakeEngine):
        def detect(self, image_bgr):
            with lock:
                active["now"] += 1
                active["max"] = max(active["max"], active["now"])
            time.sleep(0.15)
            with lock:
                active["now"] -= 1
            return []

    settings = make_settings(max_concurrency=2)
    with TestClient(create_app(settings, SlowEngine())) as c:
        img = make_image()
        results = []
        threads = [
            threading.Thread(target=lambda: results.append(post(c, "/v1/faces/detect", img, auth).status_code))
            for _ in range(6)
        ]
        [t.start() for t in threads]
        [t.join() for t in threads]

    assert results == [200] * 6
    assert active["max"] <= 2
