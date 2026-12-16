import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createHttpFaceService, FaceServiceError } from "./face-service.js";
import { fakeEmbedding } from "../../test-utils/memory-faces.js";

const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4, score: 0.9 };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function service(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const requests: { url: string; init: RequestInit }[] = [];
  const svc = createHttpFaceService({
    baseUrl: "http://ai:8000/",
    token: "token-de-teste-1234",
    timeoutMs: 1000,
    fetchImpl: (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return handler(url, init);
    }) as unknown as typeof fetch,
  });
  return { svc, requests };
}

describe("cliente do serviço de IA", () => {
  it("detect: envia token e imagem, devolve os rostos", async () => {
    const { svc, requests } = service(() => json({ faces: [{ box, embedding: fakeEmbedding() }] }));
    const faces = await svc.detect(Buffer.from("img"));
    assert.equal(faces.length, 1);
    assert.equal(requests[0]!.url, "http://ai:8000/v1/faces/detect");
    assert.equal((requests[0]!.init.headers as Record<string, string>)["x-ai-token"], "token-de-teste-1234");
    assert.ok(requests[0]!.init.body instanceof FormData);
  });

  it("detect: foto sem rostos devolve lista vazia", async () => {
    const { svc } = service(() => json({ faces: [] }));
    assert.deepEqual(await svc.detect(Buffer.from("img")), []);
  });

  it("embedSelfie: devolve o vetor", async () => {
    const { svc } = service(() => json({ face: { box, embedding: fakeEmbedding() } }));
    assert.equal((await svc.embedSelfie(Buffer.from("img"))).length, 512);
  });

  it("erro 5xx e rede fora do ar são 'retryable'", async () => {
    const a = service(() => json({ error: "internal" }, 500));
    await assert.rejects(a.svc.detect(Buffer.from("x")), (e: FaceServiceError) => e.retryable === true);
    const b = service(() => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(b.svc.detect(Buffer.from("x")), (e: FaceServiceError) => e.retryable === true);
  });

  it("erro 4xx não é retryable e traz o código da IA", async () => {
    const { svc } = service(() => json({ error: "no_face", message: "x" }, 422));
    await assert.rejects(
      svc.embedSelfie(Buffer.from("x")),
      (e: FaceServiceError) => e.retryable === false && e.code === "no_face",
    );
  });

  it("resposta fora do formato esperado é recusada", async () => {
    const { svc } = service(() => json({ faces: [{ box, embedding: [1, 2, 3] }] }));
    await assert.rejects(svc.detect(Buffer.from("x")), FaceServiceError);
  });
});
