import multipart from "@fastify/multipart";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/guards.js";
import type { EventStore } from "../events/event-store.js";
import type { PhotographerStore } from "../photographers/photographer-store.js";
import type { FileStorage } from "../storage/file-storage.js";
import type { PhotoRecord, PhotoStore } from "./photo-store.js";
import { InvalidImageError, inspectImage, makePreview } from "./preview.js";
import "../auth/jwt-types.js";

const MAX_FILES_PER_REQUEST = 20;

/** O arquivo passou do limite de tamanho e foi cortado pelo servidor. */
class FileTooLargeError extends Error {}

const idParams = z.object({ id: z.string().min(1) });
const slugParams = z.object({ slug: z.string().min(1) });
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(60),
});

export interface PhotoRoutesOptions {
  photos: PhotoStore;
  events: EventStore;
  photographers: PhotographerStore;
  storage: FileStorage;
  watermarkText: string;
  maxUploadBytes: number;
  /** Chamado depois que a foto é gravada. Não pode atrasar nem derrubar o upload. */
  onPhotoReady?: (photoId: string) => void;
}

/** O que o público vê de uma foto: só a prévia. Nunca a chave do original. */
const publicPhoto = (p: PhotoRecord) => ({
  id: p.id,
  previewUrl: `/photos/${p.id}/preview`,
  createdAt: p.createdAt,
});

const staffPhoto = (p: PhotoRecord) => ({
  ...publicPhoto(p),
  status: p.status,
  photographerId: p.photographerId,
});

export async function photoRoutes(app: FastifyInstance, opts: PhotoRoutesOptions) {
  const { photos, events, photographers, storage, watermarkText, maxUploadBytes, onPhotoReady } = opts;

  await app.register(multipart, {
    limits: { fileSize: maxUploadBytes, files: MAX_FILES_PER_REQUEST, fields: 5 },
    // Sem isto, um arquivo grande derruba o lote inteiro com 413 no fim do envio.
    // Em vez disso, conferimos `file.truncated` e recusamos só aquele arquivo.
    throwFileSizeLimit: false,
  });

  const staff = { preHandler: requireRole("ADMIN", "PHOTOGRAPHER") };

  /** Admin gerencia qualquer evento; fotógrafo só os eventos em que está vinculado. */
  const canManageEvent = async (user: { sub: string; role: string }, eventId: string) =>
    user.role === "ADMIN" || (user.role === "PHOTOGRAPHER" && (await events.isUserLinked(eventId, user.sub)));

  /** Usuário logado, se houver token válido (rotas públicas que aceitam equipe logada). */
  const optionalUser = async (req: FastifyRequest) => {
    if (!req.headers.authorization) return null;
    try {
      await req.jwtVerify();
      return req.user;
    } catch {
      return null;
    }
  };

  // ---------- Upload (admin ou fotógrafo vinculado) ----------

  app.post("/manage/events/:id/photos", staff, async (req, reply) => {
    const { id: eventId } = idParams.parse(req.params);
    const event = await events.findById(eventId);
    if (!event) return reply.code(404).send({ error: "Evento não encontrado" });
    if (!(await canManageEvent(req.user, eventId))) {
      return reply.code(403).send({ error: "Você não está vinculado a este evento" });
    }
    if (!req.isMultipart()) {
      return reply.code(400).send({ error: "Envie os arquivos como multipart/form-data" });
    }

    const photographerId =
      req.user.role === "PHOTOGRAPHER" ? ((await photographers.findByUserId(req.user.sub))?.id ?? null) : null;

    const uploaded: ReturnType<typeof staffPhoto>[] = [];
    const failed: { filename: string; error: string }[] = [];
    let tooManyFiles = false;

    try {
      for await (const part of req.parts()) {
        if (part.type !== "file") continue;
        const filename = part.filename || "arquivo";

        try {
          const original = await part.toBuffer();
          if (part.file.truncated) throw new FileTooLargeError();
          const info = await inspectImage(original);

          const id = randomUUID();
          const ext = info.format === "jpeg" ? "jpg" : info.format;
          const originalKey = `${eventId}/${id}.${ext}`;
          const previewKey = `${eventId}/${id}.jpg`;

          const preview = await makePreview(original, { watermarkText });

          await storage.put("originals", originalKey, original, `image/${info.format}`);
          try {
            await storage.put("previews", previewKey, preview, "image/jpeg");
            const record = await photos.create({
              id,
              eventId,
              photographerId,
              originalKey,
              previewKey,
              status: "READY",
              uploadedById: req.user.sub,
            });
            uploaded.push(staffPhoto(record));
            try {
              onPhotoReady?.(record.id);
            } catch (err) {
              req.log.error({ err, photoId: record.id }, "falha ao enfileirar indexação de rostos");
            }
          } catch (err) {
            // Não deixa arquivo órfão se algo falhar depois de gravar
            await Promise.allSettled([storage.delete("originals", originalKey), storage.delete("previews", previewKey)]);
            throw err;
          }
        } catch (err) {
          if (err instanceof FileTooLargeError) {
            failed.push({ filename, error: `Arquivo maior que ${Math.round(maxUploadBytes / 1024 / 1024)} MB` });
          } else if (err instanceof InvalidImageError) {
            failed.push({ filename, error: err.message });
          } else {
            req.log.error({ err, filename }, "falha ao processar foto enviada");
            failed.push({ filename, error: "Falha ao processar o arquivo" });
          }
        }
      }
    } catch (err) {
      if ((err as { code?: string }).code !== "FST_FILES_LIMIT") throw err;
      tooManyFiles = true;
    }

    if (tooManyFiles) {
      failed.push({
        filename: "(excedentes)",
        error: `Máximo de ${MAX_FILES_PER_REQUEST} arquivos por envio; envie o restante em outro lote`,
      });
    }
    if (uploaded.length === 0 && failed.length === 0) {
      return reply.code(400).send({ error: "Nenhum arquivo enviado" });
    }
    return reply.code(uploaded.length > 0 ? 201 : 400).send({ uploaded, failed });
  });

  // ---------- Listagem para a equipe (todas as fotos do evento) ----------

  app.get("/manage/events/:id/photos", staff, async (req, reply) => {
    const { id: eventId } = idParams.parse(req.params);
    const { page, pageSize } = pageQuery.parse(req.query);
    if (!(await events.findById(eventId))) return reply.code(404).send({ error: "Evento não encontrado" });
    if (!(await canManageEvent(req.user, eventId))) {
      return reply.code(403).send({ error: "Você não está vinculado a este evento" });
    }
    const { photos: list, total } = await photos.listByEvent(eventId, { onlyReady: false, page, pageSize });
    return { photos: list.map(staffPhoto), page, pageSize, total };
  });

  // ---------- Listagem pública (evento publicado, fotos prontas) ----------

  app.get("/events/:slug/photos", async (req, reply) => {
    const { slug } = slugParams.parse(req.params);
    const { page, pageSize } = pageQuery.parse(req.query);
    const event = await events.findBySlug(slug);
    if (!event || !event.published) return reply.code(404).send({ error: "Evento não encontrado" });

    const { photos: list, total } = await photos.listByEvent(event.id, { onlyReady: true, page, pageSize });
    return { photos: list.map(publicPhoto), page, pageSize, total };
  });

  // ---------- Prévia (com marca d'água) ----------

  app.get("/photos/:id/preview", async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const notFound = () => reply.code(404).send({ error: "Foto não encontrada" });

    const photo = await photos.findById(id);
    if (!photo || !photo.previewKey) return notFound();
    const event = await events.findById(photo.eventId);
    if (!event) return notFound();

    // Evento não publicado: só a equipe do evento enxerga.
    if (!event.published) {
      const user = await optionalUser(req);
      if (!user || !(await canManageEvent(user, event.id))) return notFound();
    } else if (photo.status !== "READY") {
      return notFound();
    }

    const file = await storage.get("previews", photo.previewKey);
    if (!file) return notFound();

    reply
      .header("Content-Type", file.contentType ?? "image/jpeg")
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", event.published ? "public, max-age=3600" : "private, no-store");
    if (file.size !== undefined) reply.header("Content-Length", file.size);
    return reply.send(file.stream);
  });

  // ---------- Exclusão ----------

  app.delete("/manage/photos/:id", staff, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const photo = await photos.findById(id);
    if (!photo) return reply.code(404).send({ error: "Foto não encontrada" });

    if (!(await canManageEvent(req.user, photo.eventId))) {
      return reply.code(403).send({ error: "Sem permissão para esta foto" });
    }
    // Fotógrafo só apaga as próprias fotos; admin apaga qualquer uma.
    if (req.user.role === "PHOTOGRAPHER") {
      const me = await photographers.findByUserId(req.user.sub);
      if (!me || photo.photographerId !== me.id) {
        return reply.code(403).send({ error: "Você só pode apagar as suas próprias fotos" });
      }
    }
    if (await photos.hasSales(id)) {
      return reply.code(409).send({ error: "Esta foto já foi vendida e não pode ser apagada" });
    }

    // Banco primeiro: se a remoção do arquivo falhar, sobra um arquivo solto, nunca uma foto sem arquivo.
    await photos.delete(id);
    const results = await Promise.allSettled([
      storage.delete("originals", photo.originalKey),
      photo.previewKey ? storage.delete("previews", photo.previewKey) : Promise.resolve(),
    ]);
    for (const r of results) {
      if (r.status === "rejected") req.log.error({ err: r.reason, photoId: id }, "falha ao remover arquivo da foto");
    }
    return reply.code(204).send();
  });
}
