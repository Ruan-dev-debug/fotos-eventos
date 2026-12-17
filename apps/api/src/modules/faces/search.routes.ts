import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { z } from "zod";
import type { EventStore } from "../events/event-store.js";
import { FaceServiceError, type FaceService } from "./face-service.js";
import type { FaceStore } from "./face-store.js";

const slugParams = z.object({ slug: z.string().min(1) });
/** Lado maior da selfie enviada à IA (o rosto continua grande o bastante). */
const SELFIE_MAX_SIDE = 1600;

export interface FaceSearchOptions {
  /** Similaridade mínima (0 a 1) para uma foto contar como "é você". */
  minSimilarity: number;
  /** Máximo de fotos devolvidas. */
  limit: number;
  maxSelfieBytes: number;
  /** Buscas por minuto por IP. */
  ratePerMinute: number;
}

export const defaultFaceSearch: FaceSearchOptions = {
  minSimilarity: 0.4,
  limit: 100,
  maxSelfieBytes: 10 * 1024 * 1024,
  ratePerMinute: 10,
};

export interface SearchRoutesOptions {
  faces: FaceStore;
  events: EventStore;
  /** Ausente quando o serviço de IA não está configurado (a busca responde 503). */
  service?: FaceService;
  search: FaceSearchOptions;
}

/** Mensagens que o cliente final entende, por código de erro da IA. */
const SELFIE_PROBLEMS: Record<string, string> = {
  no_face: "Não encontramos um rosto na selfie. Tente com mais luz e o rosto de frente.",
  multiple_faces: "Há mais de uma pessoa na selfie. Envie uma foto só sua.",
  face_too_small: "O rosto ficou pequeno demais. Chegue mais perto da câmera.",
  invalid_image: "Não conseguimos ler essa imagem. Envie outra selfie.",
  unsupported_format: "Formato não suportado. Use JPEG, PNG ou WebP.",
};

export async function searchRoutes(app: FastifyInstance, opts: SearchRoutesOptions) {
  const { faces, events, service, search } = opts;

  await app.register(multipart, {
    limits: { fileSize: search.maxSelfieBytes, files: 1, fields: 2 },
    throwFileSizeLimit: false,
  });
  await app.register(rateLimit, { global: false });

  /**
   * Rota pública (o cliente ainda não tem conta). A selfie só existe em memória durante a requisição:
   * não é gravada em disco/storage nem registrada em log.
   */
  app.post(
    "/events/:slug/search-by-selfie",
    {
      config: {
        rateLimit: {
          max: search.ratePerMinute,
          timeWindow: "1 minute",
          // Precisa ser um Error: o tratador de erros do app só responde com o status certo para erros.
          errorResponseBuilder: () =>
            Object.assign(new Error("Muitas tentativas. Aguarde um minuto e tente de novo."), { statusCode: 429 }),
        },
      },
    },
    async (req, reply) => {
      reply.header("Cache-Control", "no-store"); // resposta é pessoal (as fotos de uma pessoa)

      const { slug } = slugParams.parse(req.params);
      const event = await events.findBySlug(slug);
      if (!event || !event.published) return reply.code(404).send({ error: "Evento não encontrado" });
      if (!service) return reply.code(503).send({ error: "Busca por rosto indisponível no momento" });
      if (!req.isMultipart()) {
        return reply.code(400).send({ error: "Envie a selfie como multipart/form-data (campo 'selfie')" });
      }

      const part = await req.file();
      if (!part) return reply.code(400).send({ error: "Nenhuma selfie enviada" });
      const raw = await part.toBuffer();
      if (part.file.truncated) {
        return reply
          .code(413)
          .send({ error: `Selfie maior que ${Math.round(search.maxSelfieBytes / 1024 / 1024)} MB` });
      }

      let image: Buffer;
      try {
        // .rotate() aplica a orientação do celular; o re-encode também descarta metadados (GPS etc.)
        image = await sharp(raw)
          .rotate()
          .resize({ width: SELFIE_MAX_SIDE, height: SELFIE_MAX_SIDE, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 90 })
          .toBuffer();
      } catch {
        return reply.code(422).send({ error: SELFIE_PROBLEMS.invalid_image, code: "invalid_image" });
      }

      let embedding: number[];
      try {
        embedding = await service.embedSelfie(image);
      } catch (err) {
        if (err instanceof FaceServiceError && err.code && SELFIE_PROBLEMS[err.code]) {
          return reply.code(422).send({ error: SELFIE_PROBLEMS[err.code], code: err.code });
        }
        req.log.error({ err }, "falha ao ler a selfie na IA"); // sem dados da imagem
        return reply.code(503).send({ error: "Busca por rosto indisponível no momento" });
      }

      const [found, stats] = await Promise.all([
        faces.searchByEmbedding(event.id, embedding, {
          maxDistance: 1 - search.minSimilarity,
          limit: search.limit,
        }),
        faces.stats(event.id),
      ]);

      return {
        matches: found.map((m) => ({
          photoId: m.photoId,
          previewUrl: `/photos/${m.photoId}/preview`,
          similarity: Math.round((1 - m.distance) * 100) / 100,
        })),
        // Se ainda há fotos sendo lidas pela IA, o resultado pode estar incompleto
        indexing: { photos: stats.photos, indexed: stats.indexed, complete: stats.indexed >= stats.photos },
      };
    },
  );
}
