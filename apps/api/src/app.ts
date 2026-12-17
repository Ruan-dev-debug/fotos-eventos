import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { getPrisma } from "./db.js";
import { ZodError } from "zod";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { eventRoutes } from "./modules/events/events.routes.js";
import { prismaEventStore, type EventStore } from "./modules/events/event-store.js";
import { photographerRoutes } from "./modules/photographers/photographers.routes.js";
import {
  prismaPhotographerStore,
  type PhotographerStore,
} from "./modules/photographers/photographer-store.js";
import { faceRoutes } from "./modules/faces/faces.routes.js";
import type { FaceService } from "./modules/faces/face-service.js";
import { defaultFaceSearch, searchRoutes, type FaceSearchOptions } from "./modules/faces/search.routes.js";
import type { FaceStore } from "./modules/faces/face-store.js";
import type { PhotoIndexer } from "./modules/faces/photo-indexer.js";
import { photoRoutes } from "./modules/photos/photos.routes.js";
import { prismaPhotoStore, type PhotoStore } from "./modules/photos/photo-store.js";
import type { FileStorage } from "./modules/storage/file-storage.js";
import { prismaUserStore, type UserStore } from "./modules/users/user-store.js";

export interface AppOptions {
  jwtSecret: string;
  /** Validade do token (ex.: "7d", "12h"). */
  jwtExpiresIn?: string;
  logger?: boolean;
  /** Onde ficam as fotos (disco em desenvolvimento, S3 em produção). */
  storage: FileStorage;
  /** Texto da marca d'água das prévias. */
  watermarkText?: string;
  /** Tamanho máximo de cada foto enviada, em bytes. */
  maxUploadBytes?: number;
  /** Troque nos testes para não depender do banco. */
  users?: UserStore;
  events?: EventStore;
  photographers?: PhotographerStore;
  photos?: PhotoStore;
  /** Banco de rostos. Sem ele, as rotas de rostos não são registradas. */
  faces?: FaceStore;
  /** Indexa rostos em segundo plano após o upload. Sem ele, o upload não aciona a IA. */
  indexer?: PhotoIndexer;
  /** Cliente da IA usado na busca por selfie. */
  faceService?: FaceService;
  /** Ajustes da busca por selfie (limiar, limite de fotos, tamanho e taxa). */
  faceSearch?: Partial<FaceSearchOptions>;
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({ logger: opts.logger ?? true });

  // Parâmetros de rota inválidos (zod) viram 400 em vez de 500.
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: "Dados inválidos", details: err.flatten().fieldErrors });
    }
    if ((err as { statusCode?: number }).statusCode === 429) {
      return reply.code(429).send({ error: (err as Error).message });
    }
    return reply.send(err);
  });

  await app.register(cors, { origin: true });
  await app.register(jwt, {
    secret: opts.jwtSecret,
    sign: { expiresIn: opts.jwtExpiresIn ?? "7d" },
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/health/db", async (_req, reply) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      return { status: "ok", db: "up" };
    } catch {
      return reply.code(503).send({ status: "error", db: "down" });
    }
  });

  const photographers = opts.photographers ?? prismaPhotographerStore();

  await app.register(authRoutes, { users: opts.users ?? prismaUserStore() });
  await app.register(photographerRoutes, { photographers });
  const events = opts.events ?? prismaEventStore();
  await app.register(eventRoutes, { events, photographers });
  await app.register(photoRoutes, {
    photos: opts.photos ?? prismaPhotoStore(),
    events,
    photographers,
    storage: opts.storage,
    watermarkText: opts.watermarkText ?? "PREVIEW",
    maxUploadBytes: opts.maxUploadBytes ?? 25 * 1024 * 1024,
    onPhotoReady: opts.indexer ? (id) => opts.indexer!.enqueue(id) : undefined,
  });
  if (opts.faces) {
    await app.register(faceRoutes, { faces: opts.faces, events, indexer: opts.indexer });
    await app.register(searchRoutes, {
      faces: opts.faces,
      events,
      service: opts.faceService,
      search: { ...defaultFaceSearch, ...opts.faceSearch },
    });
  }

  return app;
}
