import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { buildApp } from "../../app.js";
import { fakeFaceService, memoryFaces } from "../../test-utils/memory-faces.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import { memoryEvents, memoryPhotographers, memoryPhotos, memoryUsers } from "../../test-utils/memory-stores.js";
import { hashPassword } from "../auth/password.js";
import { createPhotoIndexer } from "./photo-indexer.js";

const jpeg = () =>
  sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 9, g: 9, b: 9 } } })
    .jpeg()
    .toBuffer();

async function upload(app: FastifyInstance, url: string, token: string, files: Buffer[]) {
  const fd = new FormData();
  files.forEach((b, i) => fd.append("file", new Blob([new Uint8Array(b)], { type: "image/jpeg" }), `f${i}.jpg`));
  const res = new Response(fd);
  return app.inject({
    method: "POST",
    url,
    payload: Buffer.from(await res.arrayBuffer()),
    headers: { "content-type": res.headers.get("content-type")!, authorization: `Bearer ${token}` },
  });
}

describe("rostos: upload aciona a IA e rotas de apoio", () => {
  let app: FastifyInstance;
  let admin: string;
  let photographerB: string; // sem vínculo
  let customer: string;
  let eventId: string;
  const photos = memoryPhotos();
  const storage = memoryStorage();
  const faces = memoryFaces(photos);
  const ai = fakeFaceService({ faces: 1 });
  const indexer = createPhotoIndexer({ photos, faces, storage, service: ai.service, retryDelayMs: 1 });

  const call = (method: "GET" | "POST", url: string, token?: string) =>
    app.inject({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const login = async (email: string, password: string) =>
    (await app.inject({ method: "POST", url: "/auth/login", payload: { email, password } })).json().token as string;

  before(async () => {
    const users = memoryUsers();
    const photographers = memoryPhotographers(users);
    const events = memoryEvents(photographers);
    app = await buildApp({ jwtSecret: "segredo-de-teste-1234", logger: false, users, photographers, events, photos, storage, faces, indexer });
    users.all.push({ id: "admin1", name: "Admin", email: "admin@teste.com", passwordHash: await hashPassword("senha-admin-123"), role: "ADMIN" });
    admin = await login("admin@teste.com", "senha-admin-123");
    customer = (await app.inject({ method: "POST", url: "/auth/register", payload: { name: "Cliente Teste", email: "c@teste.com", password: "12345678" } })).json().token;
    await app.inject({ method: "POST", url: "/admin/photographers", headers: { authorization: `Bearer ${admin}` }, payload: { name: "Fotografo B", email: "b@teste.com", password: "senha-foto-123" } });
    photographerB = await login("b@teste.com", "senha-foto-123");
    const ev = await app.inject({ method: "POST", url: "/admin/events", headers: { authorization: `Bearer ${admin}` }, payload: { name: "Festa de Teste", date: "2026-12-20T20:00:00Z", pricePerPhoto: 1500 } });
    eventId = ev.json().event.id;
  });

  it("depois do upload, a foto é indexada em segundo plano (resposta não espera a IA)", async () => {
    ai.state.delayMs = 400;
    const res = await upload(app, `/manage/events/${eventId}/photos`, admin, [await jpeg(), await jpeg()]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().uploaded.length, 2);
    assert.equal(faces.indexed.size, 0, "a resposta deve voltar antes da IA terminar");
    await indexer.idle();
    assert.equal(faces.indexed.size, 2);
  });

  it("upload funciona mesmo se a IA estiver fora do ar", async () => {
    const { FaceServiceError } = await import("./face-service.js");
    ai.state.delayMs = 0;
    ai.state.failWith = new FaceServiceError("fora", true);
    ai.state.failTimes = 99;
    const before = faces.indexed.size;
    const res = await upload(app, `/manage/events/${eventId}/photos`, admin, [await jpeg()]);
    assert.equal(res.statusCode, 201);
    await indexer.idle();
    assert.equal(faces.indexed.size, before);
    ai.state.failWith = undefined;
  });

  it("GET /manage/events/:id/faces mostra o andamento", async () => {
    const res = await call("GET", `/manage/events/${eventId}/faces`, admin);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { photos: 3, indexed: 2, faces: 2, aiEnabled: true, queued: 0 });
  });

  it("reindex manda a foto pendente para a IA", async () => {
    const res = await call("POST", `/manage/events/${eventId}/faces/reindex`, admin);
    assert.equal(res.statusCode, 202);
    assert.equal(res.json().queued, 1);
    await indexer.idle();
    assert.equal((await call("GET", `/manage/events/${eventId}/faces`, admin)).json().indexed, 3);
    assert.equal((await call("POST", `/manage/events/${eventId}/faces/reindex`, admin)).json().queued, 0);
  });

  it("permissões: anônimo 401, cliente 403, fotógrafo sem vínculo 403, evento inexistente 404", async () => {
    const url = `/manage/events/${eventId}/faces`;
    assert.equal((await call("GET", url)).statusCode, 401);
    assert.equal((await call("GET", url, customer)).statusCode, 403);
    assert.equal((await call("GET", url, photographerB)).statusCode, 403);
    assert.equal((await call("POST", `${url}/reindex`, photographerB)).statusCode, 403);
    assert.equal((await call("GET", "/manage/events/nao-existe/faces", admin)).statusCode, 404);
  });

  it("sem serviço de IA configurado: upload normal e reindex responde 503", async () => {
    const users = memoryUsers();
    const photographers = memoryPhotographers(users);
    const events = memoryEvents(photographers);
    const p2 = memoryPhotos();
    const app2 = await buildApp({ jwtSecret: "segredo-de-teste-1234", logger: false, users, photographers, events, photos: p2, storage, faces: memoryFaces(p2) });
    users.all.push({ id: "a", name: "Admin Dois", email: "a@t.com", passwordHash: await hashPassword("senha-admin-123"), role: "ADMIN" });
    const tk = (await app2.inject({ method: "POST", url: "/auth/login", payload: { email: "a@t.com", password: "senha-admin-123" } })).json().token;
    const ev = (await app2.inject({ method: "POST", url: "/admin/events", headers: { authorization: `Bearer ${tk}` }, payload: { name: "Evento Sem IA", date: "2026-12-20T20:00:00Z", pricePerPhoto: 1000 } })).json().event.id;
    assert.equal((await upload(app2, `/manage/events/${ev}/photos`, tk, [await jpeg()])).statusCode, 201);
    const r = await app2.inject({ method: "POST", url: `/manage/events/${ev}/faces/reindex`, headers: { authorization: `Bearer ${tk}` } });
    assert.equal(r.statusCode, 503);
    const s = await app2.inject({ method: "GET", url: `/manage/events/${ev}/faces`, headers: { authorization: `Bearer ${tk}` } });
    assert.equal(s.json().aiEnabled, false);
  });
});
