import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { buildApp } from "../../app.js";
import { fakeEmbedding, memoryFaces } from "../../test-utils/memory-faces.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import { memoryEvents, memoryPhotographers, memoryPhotos, memoryUsers } from "../../test-utils/memory-stores.js";
import { hashPassword } from "../auth/password.js";
import { FaceServiceError, type FaceService } from "./face-service.js";

const selfie = () =>
  sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 200, g: 150, b: 120 } } })
    .jpeg()
    .toBuffer();

async function send(app: FastifyInstance, slug: string, files: { field?: string; data: Buffer }[], headers = {}) {
  const fd = new FormData();
  for (const f of files) fd.append(f.field ?? "selfie", new Blob([new Uint8Array(f.data)], { type: "image/jpeg" }), "s.jpg");
  const res = new Response(fd);
  return app.inject({
    method: "POST",
    url: `/events/${slug}/search-by-selfie`,
    payload: Buffer.from(await res.arrayBuffer()),
    headers: { "content-type": res.headers.get("content-type")!, ...headers },
  });
}

interface Ctx {
  app: FastifyInstance;
  faces: ReturnType<typeof memoryFaces>;
  photos: ReturnType<typeof memoryPhotos>;
  storage: ReturnType<typeof memoryStorage>;
  slug: string;
  draftSlug: string;
  behavior: { error?: Error; embedded: number };
}

async function setup(opts: { withService?: boolean; rate?: number; maxSelfieBytes?: number } = {}): Promise<Ctx> {
  const users = memoryUsers();
  const photographers = memoryPhotographers(users);
  const events = memoryEvents(photographers);
  const photos = memoryPhotos();
  const storage = memoryStorage();
  const faces = memoryFaces(photos);
  const behavior: Ctx["behavior"] = { embedded: 0 };
  const service: FaceService = {
    async detect() {
      return [];
    },
    async embedSelfie() {
      behavior.embedded++;
      if (behavior.error) throw behavior.error;
      return fakeEmbedding(1);
    },
  };
  const app = await buildApp({
    jwtSecret: "segredo-de-teste-1234",
    logger: false,
    users,
    photographers,
    events,
    photos,
    storage,
    faces,
    faceService: opts.withService === false ? undefined : service,
    faceSearch: { ratePerMinute: opts.rate ?? 1000, maxSelfieBytes: opts.maxSelfieBytes ?? 5_000_000 },
  });
  users.all.push({ id: "adm", name: "Admin", email: "a@t.com", passwordHash: await hashPassword("senha-admin-123"), role: "ADMIN" });
  const token = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: "a@t.com", password: "senha-admin-123" } })).json().token;
  const mk = async (name: string, published: boolean) =>
    (await app.inject({ method: "POST", url: "/admin/events", headers: { authorization: `Bearer ${token}` }, payload: { name, date: "2026-12-20T20:00:00Z", pricePerPhoto: 1000, published } })).json().event as { id: string; slug: string };
  const ev = await mk("Evento Publicado", true);
  const draft = await mk("Evento Rascunho", false);
  for (const id of ["p1", "p2", "p3"]) {
    await photos.create({ id, eventId: ev.id, photographerId: null, originalKey: id, previewKey: id, status: "READY", uploadedById: "adm" });
  }
  return { app, faces, photos, storage, slug: ev.slug, draftSlug: draft.slug, behavior };
}

describe("busca por selfie", () => {
  let t: Ctx;
  before(async () => {
    t = await setup();
  });

  it("é pública e devolve as fotos parecidas, da mais para a menos parecida", async () => {
    t.faces.matches = [
      { photoId: "p1", distance: 0.1 },
      { photoId: "p3", distance: 0.5 },
    ];
    for (const id of ["p1", "p2", "p3"]) t.faces.indexed.add(id);
    const res = await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["cache-control"], "no-store");
    const body = res.json();
    assert.deepEqual(body.matches, [
      { photoId: "p1", previewUrl: "/photos/p1/preview", similarity: 0.9 },
      { photoId: "p3", previewUrl: "/photos/p3/preview", similarity: 0.5 },
    ]);
    assert.deepEqual(body.indexing, { photos: 3, indexed: 3, complete: true });
    // limiar padrão 0,40 de similaridade = distância máxima 0,60; sempre dentro de UM evento
    assert.ok(Math.abs(t.faces.searches.at(-1)!.maxDistance - 0.6) < 1e-9);
  });

  it("não devolve nada abaixo do limiar de similaridade", async () => {
    t.faces.matches = [{ photoId: "p1", distance: 0.7 }];
    const res = await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.deepEqual(res.json().matches, []);
  });

  it("avisa quando ainda há fotos sendo lidas pela IA", async () => {
    t.faces.indexed.delete("p2");
    const res = await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.deepEqual(res.json().indexing, { photos: 3, indexed: 2, complete: false });
  });

  it("a selfie não é gravada em nenhum armazenamento", async () => {
    const before = t.storage.files.size;
    await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.equal(t.storage.files.size, before);
  });

  it("a resposta nunca expõe a chave do original nem embeddings", async () => {
    t.faces.matches = [{ photoId: "p1", distance: 0.1 }];
    const text = (await send(t.app, t.slug, [{ data: await selfie() }])).body;
    assert.ok(!/originalKey|embedding|originals/i.test(text));
  });

  it("evento inexistente ou não publicado: 404 (e a IA nem é chamada)", async () => {
    const n = t.behavior.embedded;
    assert.equal((await send(t.app, "nao-existe", [{ data: await selfie() }])).statusCode, 404);
    assert.equal((await send(t.app, t.draftSlug, [{ data: await selfie() }])).statusCode, 404);
    assert.equal(t.behavior.embedded, n);
  });

  it("selfie sem rosto / com várias pessoas / pequena: 422 com mensagem clara", async () => {
    for (const code of ["no_face", "multiple_faces", "face_too_small"]) {
      t.behavior.error = new FaceServiceError("x", false, code);
      const res = await send(t.app, t.slug, [{ data: await selfie() }]);
      assert.equal(res.statusCode, 422, code);
      assert.equal(res.json().code, code);
      assert.ok(res.json().error.length > 10);
    }
    t.behavior.error = undefined;
  });

  it("IA fora do ar: 503 sem detalhes internos", async () => {
    t.behavior.error = new FaceServiceError("connect ECONNREFUSED 10.0.0.5:8000", true);
    const res = await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.equal(res.statusCode, 503);
    assert.ok(!res.body.includes("10.0.0.5"));
    t.behavior.error = undefined;
  });

  it("arquivo que não é imagem: 422; sem arquivo ou sem multipart: 400", async () => {
    assert.equal((await send(t.app, t.slug, [{ data: Buffer.from("texto qualquer") }])).statusCode, 422);
    const empty = await t.app.inject({
      method: "POST",
      url: `/events/${t.slug}/search-by-selfie`,
      payload: { a: 1 },
    });
    assert.equal(empty.statusCode, 400);
  });
});

describe("busca por selfie: limites e configuração", () => {
  it("selfie grande demais: 413", async () => {
    const t = await setup({ maxSelfieBytes: 1000 });
    const res = await send(t.app, t.slug, [{ data: await selfie() }]);
    assert.equal(res.statusCode, 413);
    assert.equal(t.behavior.embedded, 0);
  });

  it("limita tentativas por IP: 429 depois do máximo", async () => {
    const t = await setup({ rate: 3 });
    const img = await selfie();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await send(t.app, t.slug, [{ data: img }])).statusCode);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    assert.equal(t.behavior.embedded, 3);
    const blocked = await send(t.app, t.slug, [{ data: img }]);
    assert.match(blocked.json().error, /Muitas tentativas/);
  });

  it("sem serviço de IA configurado: 503", async () => {
    const t = await setup({ withService: false });
    assert.equal((await send(t.app, t.slug, [{ data: await selfie() }])).statusCode, 503);
  });
});
