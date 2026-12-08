import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { buildApp } from "../../app.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import { memoryEvents, memoryPhotographers, memoryPhotos, memoryUsers } from "../../test-utils/memory-stores.js";
import { hashPassword } from "../auth/password.js";

const MAX_UPLOAD = 200_000; // 200 KB, para conseguir testar "arquivo grande demais"

// ---------- Helpers ----------

const solid = (width: number, height: number, c = { r: 20, g: 120, b: 200 }) =>
  sharp({ create: { width, height, channels: 3, background: c } });

const jpeg = (w = 1200, h = 800) => solid(w, h).jpeg().toBuffer();
const png = (w = 600, h = 400) => solid(w, h).png().toBuffer();
/** PNG de ruído: não comprime, então passa de 200 KB. */
const bigNoise = () =>
  sharp(randomBytes(400 * 400 * 3), { raw: { width: 400, height: 400, channels: 3 } })
    .png({ compressionLevel: 0 })
    .toBuffer();

interface UploadFile {
  name: string;
  data: Buffer;
  type: string;
}

async function multipart(files: UploadFile[], extraField = false) {
  const fd = new FormData();
  if (extraField) fd.append("legenda", "oi");
  for (const f of files) fd.append("file", new Blob([new Uint8Array(f.data)], { type: f.type }), f.name);
  const res = new Response(fd);
  return {
    payload: Buffer.from(await res.arrayBuffer()),
    headers: { "content-type": res.headers.get("content-type")! },
  };
}

const f = (name: string, data: Buffer, type = "image/jpeg"): UploadFile => ({ name, data, type });

// ---------- Testes ----------

describe("fotos", () => {
  let app: FastifyInstance;
  const storage = memoryStorage();
  const sales = new Set<string>();
  const photos = memoryPhotos(sales);

  let admin: string;
  let customer: string;
  let photographerA: string; // vinculado ao evento
  let photographerB: string; // sem vínculo
  let eventId: string;
  let eventSlug: string;
  let adminPhotoId: string;
  let photoOfAId: string;
  let originalAdminBytes: Buffer;

  const bearer = (t?: string) => (t ? { authorization: `Bearer ${t}` } : {});
  const json = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, token?: string, payload?: object) =>
    app.inject({ method, url, headers: bearer(token), payload });
  const upload = async (url: string, token: string | undefined, files: UploadFile[], extraField = false) => {
    const body = await multipart(files, extraField);
    return app.inject({ method: "POST", url, payload: body.payload, headers: { ...body.headers, ...bearer(token) } });
  };
  const uploadUrl = () => `/manage/events/${eventId}/photos`;
  const login = async (email: string, password: string) =>
    (await json("POST", "/auth/login", undefined, { email, password })).json().token as string;

  before(async () => {
    const users = memoryUsers();
    const photographers = memoryPhotographers(users);
    const events = memoryEvents(photographers);
    app = await buildApp({
      jwtSecret: "segredo-de-teste-1234",
      logger: false,
      users,
      photographers,
      events,
      photos,
      storage,
      watermarkText: "TESTE",
      maxUploadBytes: MAX_UPLOAD,
    });

    users.all.push({
      id: "admin1",
      name: "Admin",
      email: "admin@teste.com",
      passwordHash: await hashPassword("senha-admin-123"),
      role: "ADMIN",
    });
    admin = await login("admin@teste.com", "senha-admin-123");
    customer = (
      await json("POST", "/auth/register", undefined, { name: "Cliente", email: "c@teste.com", password: "12345678" })
    ).json().token;

    for (const [name, email] of [["Foto A", "a@teste.com"], ["Foto B", "b@teste.com"]]) {
      await json("POST", "/admin/photographers", admin, { name, email, password: "senha-foto-123" });
    }
    photographerA = await login("a@teste.com", "senha-foto-123");
    photographerB = await login("b@teste.com", "senha-foto-123");

    const ev = await json("POST", "/admin/events", admin, {
      name: "Festa de Teste",
      date: "2026-12-20T20:00:00Z",
      pricePerPhoto: 1500,
    });
    eventId = ev.json().event.id;
    eventSlug = ev.json().event.slug;

    const list = (await json("GET", "/admin/photographers", admin)).json().photographers as { id: string; email: string }[];
    const idA = list.find((p) => p.email === "a@teste.com")!.id;
    await json("PUT", `/admin/events/${eventId}/photographers/${idA}`, admin);
  });

  describe("upload", () => {
    it("exige login e papel de equipe (anônimo 401, cliente 403)", async () => {
      const files = [f("a.jpg", await jpeg())];
      assert.equal((await upload(uploadUrl(), undefined, files)).statusCode, 401);
      assert.equal((await upload(uploadUrl(), customer, files)).statusCode, 403);
    });

    it("fotógrafo sem vínculo recebe 403; evento inexistente é 404", async () => {
      const files = [f("a.jpg", await jpeg())];
      assert.equal((await upload(uploadUrl(), photographerB, files)).statusCode, 403);
      assert.equal((await upload("/manage/events/nao-existe/photos", admin, files)).statusCode, 404);
    });

    it("admin envia JPEG e PNG: grava original intacto e prévia, sem vazar a chave do original", async () => {
      originalAdminBytes = await jpeg(3000, 2000);
      const res = await upload(uploadUrl(), admin, [f("grande.jpg", originalAdminBytes), f("logo.png", await png(), "image/png")]);

      assert.equal(res.statusCode, 201);
      const { uploaded, failed } = res.json();
      assert.equal(uploaded.length, 2);
      assert.equal(failed.length, 0);
      assert.equal(uploaded[0].status, "READY");
      assert.equal(uploaded[0].photographerId, null);
      assert.equal(JSON.stringify(res.json()).includes("originalKey"), false);
      adminPhotoId = uploaded[0].id;

      // original idêntico ao enviado, na área privada
      const stored = photos.all.find((p) => p.id === adminPhotoId)!;
      assert.ok(stored.originalKey.endsWith(".jpg"));
      assert.deepEqual(storage.files.get(`originals/${stored.originalKey}`), originalAdminBytes);
      assert.ok(storage.files.has(`previews/${stored.previewKey}`));
    });

    it("aceita campos extras no formulário junto com os arquivos", async () => {
      const res = await upload(uploadUrl(), admin, [f("c.jpg", await jpeg(200, 100))], true);
      assert.equal(res.statusCode, 201);
      assert.equal(res.json().uploaded.length, 1);
    });

    it("lote misto: aceita as boas, recusa não-imagem e arquivo grande, sem deixar arquivo órfão", async () => {
      const before = { photos: photos.all.length, files: storage.files.size };
      const res = await upload(uploadUrl(), admin, [
        f("ok.jpg", await jpeg(300, 200)),
        f("documento.jpg", Buffer.from("isto não é uma imagem"), "image/jpeg"), // nome engana, conteúdo não
        f("enorme.png", await bigNoise(), "image/png"),
      ]);

      assert.equal(res.statusCode, 201);
      const { uploaded, failed } = res.json();
      assert.equal(uploaded.length, 1);
      assert.equal(failed.length, 2);
      assert.match(failed.find((x: { filename: string }) => x.filename === "documento.jpg").error, /imagem válida/);
      assert.match(failed.find((x: { filename: string }) => x.filename === "enorme.png").error, /maior que/);

      assert.equal(photos.all.length, before.photos + 1);
      assert.equal(storage.files.size, before.files + 2); // 1 original + 1 prévia
    });

    it("só arquivos inválidos: 400", async () => {
      const res = await upload(uploadUrl(), admin, [f("x.gif", Buffer.from("GIF89a-falso"), "image/gif")]);
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().uploaded.length, 0);
    });

    it("sem arquivos ou sem multipart: 400", async () => {
      const onlyField = await multipart([], true);
      const none = await app.inject({ method: "POST", url: uploadUrl(), payload: onlyField.payload, headers: { ...onlyField.headers, ...bearer(admin) } });
      assert.equal(none.statusCode, 400);

      const notMultipart = await json("POST", uploadUrl(), admin, { oi: 1 });
      assert.equal(notMultipart.statusCode, 400);
    });

    it("fotógrafo vinculado envia e a foto fica com o autor dele", async () => {
      const res = await upload(uploadUrl(), photographerA, [f("minha.jpg", await jpeg(400, 300))]);
      assert.equal(res.statusCode, 201);
      const photo = res.json().uploaded[0];
      assert.ok(photo.photographerId);
      photoOfAId = photo.id;
    });

    it("limita a quantidade de arquivos por envio", async () => {
      const tiny = await jpeg(10, 10);
      const files = Array.from({ length: 22 }, (_, i) => f(`t${i}.jpg`, tiny));
      const res = await upload(uploadUrl(), admin, files);
      assert.equal(res.statusCode, 201);
      assert.equal(res.json().uploaded.length, 20);
      assert.ok(res.json().failed.some((x: { filename: string }) => x.filename === "(excedentes)"));
    });
  });

  describe("prévia e listagens", () => {
    it("prévia de evento NÃO publicado: só a equipe do evento enxerga", async () => {
      const url = `/photos/${adminPhotoId}/preview`;
      assert.equal((await json("GET", url)).statusCode, 404);
      assert.equal((await json("GET", url, customer)).statusCode, 404);
      assert.equal((await json("GET", url, photographerB)).statusCode, 404);
      assert.equal((await json("GET", url, photographerA)).statusCode, 200);

      const adminRes = await json("GET", url, admin);
      assert.equal(adminRes.statusCode, 200);
      assert.equal(adminRes.headers["content-type"], "image/jpeg");
      assert.match(String(adminRes.headers["cache-control"]), /no-store/);
    });

    it("a prévia é uma imagem reduzida e diferente do original", async () => {
      const res = await json("GET", `/photos/${adminPhotoId}/preview`, admin);
      const preview = res.rawPayload;
      const meta = await sharp(preview).metadata();
      assert.equal(meta.format, "jpeg");
      assert.ok(Math.max(meta.width!, meta.height!) <= 1600);
      assert.ok(!preview.equals(originalAdminBytes));
      assert.ok(preview.length < originalAdminBytes.length + 1_000_000);
    });

    it("evento não publicado: lista pública é 404, lista da equipe funciona", async () => {
      assert.equal((await json("GET", `/events/${eventSlug}/photos`)).statusCode, 404);
      assert.equal((await json("GET", `/manage/events/${eventId}/photos`, customer)).statusCode, 403);
      assert.equal((await json("GET", `/manage/events/${eventId}/photos`, photographerB)).statusCode, 403);

      const res = await json("GET", `/manage/events/${eventId}/photos?pageSize=5`, admin);
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().photos.length, 5);
      assert.ok(res.json().total > 5);
      assert.equal(res.json().photos[0].status, "READY");
    });

    it("depois de publicar: público vê só prévias (sem chave do original) e a prévia fica pública", async () => {
      const pub = await json("PATCH", `/admin/events/${eventId}`, admin, { published: true });
      assert.equal(pub.statusCode, 200);

      const res = await json("GET", `/events/${eventSlug}/photos?pageSize=3&page=2`);
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.photos.length, 3);
      assert.equal(body.page, 2);
      assert.ok(body.total >= 20);
      assert.equal(JSON.stringify(body).includes("originalKey"), false);
      assert.equal("status" in body.photos[0], false);

      const img = await json("GET", body.photos[0].previewUrl);
      assert.equal(img.statusCode, 200);
      assert.match(String(img.headers["cache-control"]), /public/);
    });

    it("não existe rota pública para o original", async () => {
      const stored = photos.all.find((p) => p.id === adminPhotoId)!;
      for (const url of [`/photos/${adminPhotoId}/original`, `/photos/${adminPhotoId}`, `/originals/${stored.originalKey}`]) {
        assert.equal((await json("GET", url)).statusCode, 404, url);
      }
    });

    it("foto inexistente e paginação inválida", async () => {
      assert.equal((await json("GET", "/photos/nao-existe/preview")).statusCode, 404);
      assert.equal((await json("GET", `/events/${eventSlug}/photos?pageSize=1000`)).statusCode, 400);
    });
  });

  describe("exclusão", () => {
    it("cliente não apaga; fotógrafo não apaga foto de outra pessoa", async () => {
      assert.equal((await json("DELETE", `/manage/photos/${adminPhotoId}`, customer)).statusCode, 403);
      assert.equal((await json("DELETE", `/manage/photos/${adminPhotoId}`, photographerA)).statusCode, 403);
      assert.equal((await json("DELETE", `/manage/photos/${photoOfAId}`, photographerB)).statusCode, 403);
    });

    it("foto vendida não pode ser apagada (409)", async () => {
      sales.add(photoOfAId);
      assert.equal((await json("DELETE", `/manage/photos/${photoOfAId}`, admin)).statusCode, 409);
      sales.delete(photoOfAId);
    });

    it("fotógrafo apaga a própria foto e os dois arquivos somem", async () => {
      const stored = photos.all.find((p) => p.id === photoOfAId)!;
      const res = await json("DELETE", `/manage/photos/${photoOfAId}`, photographerA);
      assert.equal(res.statusCode, 204);
      assert.equal(storage.files.has(`originals/${stored.originalKey}`), false);
      assert.equal(storage.files.has(`previews/${stored.previewKey}`), false);
      assert.equal((await json("GET", `/photos/${photoOfAId}/preview`)).statusCode, 404);
    });

    it("admin apaga qualquer foto; apagar de novo dá 404", async () => {
      assert.equal((await json("DELETE", `/manage/photos/${adminPhotoId}`, admin)).statusCode, 204);
      assert.equal((await json("DELETE", `/manage/photos/${adminPhotoId}`, admin)).statusCode, 404);
    });
  });
});
