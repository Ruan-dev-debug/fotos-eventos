import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sharp from "sharp";
import { fakeFaceService, memoryFaces } from "../../test-utils/memory-faces.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import { memoryPhotos } from "../../test-utils/memory-stores.js";
import { FaceServiceError } from "./face-service.js";
import { createPhotoIndexer } from "./photo-indexer.js";

const bigJpeg = (w = 4000, h = 3000) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .jpeg()
    .toBuffer();

async function setup(opts: { faces?: number; retries?: number; concurrency?: number } = {}) {
  const photos = memoryPhotos();
  const storage = memoryStorage();
  const faces = memoryFaces(photos);
  const ai = fakeFaceService({ faces: opts.faces });
  const indexer = createPhotoIndexer({
    photos,
    faces,
    storage,
    service: ai.service,
    retries: opts.retries ?? 2,
    retryDelayMs: 1,
    concurrency: opts.concurrency ?? 2,
  });
  const add = async (id: string, eventId = "ev1", status: "READY" | "PROCESSING" = "READY", data?: Buffer) => {
    const key = `${eventId}/${id}.jpg`;
    await storage.put("originals", key, data ?? (await bigJpeg()), "image/jpeg");
    await photos.create({ id, eventId, photographerId: null, originalKey: key, previewKey: key, status, uploadedById: "u" });
  };
  return { photos, storage, faces, ai, indexer, add };
}

describe("indexador de fotos", () => {
  it("lê o original, reduz para a IA e salva os rostos", async () => {
    const t = await setup({ faces: 2 });
    await t.add("p1");
    assert.equal(await t.indexer.indexNow("p1"), "indexed");
    assert.equal(t.faces.byPhoto.get("p1")!.length, 2);
    const sent = await sharp(t.ai.calls[0]!).metadata();
    assert.equal(sent.format, "jpeg");
    assert.ok(Math.max(sent.width!, sent.height!) <= 2000, "imagem enviada à IA deve ser reduzida");
  });

  it("foto sem rostos também fica marcada como indexada", async () => {
    const t = await setup({ faces: 0 });
    await t.add("p1");
    assert.equal(await t.indexer.indexNow("p1"), "indexed");
    assert.ok(t.faces.indexed.has("p1"));
    assert.equal(t.faces.byPhoto.get("p1")!.length, 0);
  });

  it("ignora foto inexistente, não pronta ou sem arquivo", async () => {
    const t = await setup();
    await t.add("proc", "ev1", "PROCESSING");
    assert.equal(await t.indexer.indexNow("nao-existe"), "skipped");
    assert.equal(await t.indexer.indexNow("proc"), "skipped");
    t.storage.files.clear();
    await t.photos.create({ id: "semarq", eventId: "ev1", photographerId: null, originalKey: "k", previewKey: "k", status: "READY", uploadedById: "u" });
    assert.equal(await t.indexer.indexNow("semarq"), "skipped");
    assert.equal(t.ai.calls.length, 0);
  });

  it("tenta de novo quando a IA está indisponível e depois conclui", async () => {
    const t = await setup();
    await t.add("p1");
    t.ai.state.failWith = new FaceServiceError("fora do ar", true);
    t.ai.state.failTimes = 2;
    assert.equal(await t.indexer.indexNow("p1"), "indexed");
    assert.equal(t.ai.calls.length, 3);
  });

  it("desiste depois das tentativas e deixa a foto pendente", async () => {
    const t = await setup({ retries: 1 });
    await t.add("p1");
    t.ai.state.failWith = new FaceServiceError("fora do ar", true);
    t.ai.state.failTimes = 99;
    assert.equal(await t.indexer.indexNow("p1"), "failed");
    assert.equal(t.ai.calls.length, 2);
    assert.ok(!t.faces.indexed.has("p1"));
    assert.deepEqual((await t.faces.listUnindexed({ limit: 10 })).map((p) => p.id), ["p1"]);
  });

  it("erro que não adianta repetir (4xx) falha na hora", async () => {
    const t = await setup();
    await t.add("p1");
    t.ai.state.failWith = new FaceServiceError("imagem ruim", false, "invalid_image");
    t.ai.state.failTimes = 99;
    assert.equal(await t.indexer.indexNow("p1"), "failed");
    assert.equal(t.ai.calls.length, 1);
  });

  it("fila: respeita a concorrência, não duplica e esvazia", async () => {
    const t = await setup({ concurrency: 2 });
    t.ai.state.delayMs = 15;
    for (const id of ["a", "b", "c", "d", "e"]) await t.add(id);
    for (const id of ["a", "b", "c", "d", "e", "a", "b"]) t.indexer.enqueue(id);
    assert.equal(t.indexer.pending(), 5);
    await t.indexer.idle();
    assert.equal(t.indexer.pending(), 0);
    assert.equal(t.faces.indexed.size, 5);
    assert.equal(t.ai.calls.length, 5);
    assert.equal(t.ai.state.maxActive, 2);
  });

  it("falha de uma foto não trava a fila", async () => {
    const t = await setup({ concurrency: 1 });
    await t.add("ruim", "ev1", "READY", Buffer.from("não é imagem"));
    await t.add("boa");
    t.indexer.enqueue("ruim");
    t.indexer.enqueue("boa");
    await t.indexer.idle();
    assert.ok(t.faces.indexed.has("boa"));
    assert.ok(!t.faces.indexed.has("ruim"));
  });

  it("reindex: só pega fotos pendentes (do evento, se informado)", async () => {
    const t = await setup();
    await t.add("a", "ev1");
    await t.add("b", "ev1");
    await t.add("c", "ev2");
    await t.indexer.indexNow("a");
    assert.equal(await t.indexer.reindex({ eventId: "ev1" }), 1);
    await t.indexer.idle();
    assert.ok(t.faces.indexed.has("b"));
    assert.ok(!t.faces.indexed.has("c"));
    assert.equal(await t.indexer.reindex({}), 1);
    await t.indexer.idle();
    assert.equal(t.faces.indexed.size, 3);
    assert.equal(await t.indexer.reindex({}), 0);
  });
});
