import { config } from "./config.js";
import { buildApp } from "./app.js";
import { prismaPhotoStore } from "./modules/photos/photo-store.js";
import { createHttpFaceService } from "./modules/faces/face-service.js";
import { createFaceStore } from "./modules/faces/face-store.js";
import { createPhotoIndexer, type Logger } from "./modules/faces/photo-indexer.js";
import { prismaSqlRunner } from "./modules/faces/sql-runner.js";
import { createStorage } from "./modules/storage/create-storage.js";

const storage = createStorage(config);
const photos = prismaPhotoStore();
const faces = createFaceStore(prismaSqlRunner());

// O indexador é criado antes do app (o app precisa dele), mas registra logs no logger do app.
let appLog: Pick<Logger, "info" | "warn" | "error"> | undefined;
const logger: Logger = {
  info: (o, m) => (appLog ?? console).info(o, m),
  warn: (o, m) => (appLog ?? console).warn(o, m),
  error: (o, m) => (appLog ?? console).error(o, m),
};

// Sem AI_SERVICE_URL o sistema funciona, só não indexa rostos.
const faceService =
  config.AI_SERVICE_URL && config.AI_SERVICE_TOKEN
    ? createHttpFaceService({
        baseUrl: config.AI_SERVICE_URL,
        token: config.AI_SERVICE_TOKEN,
        timeoutMs: config.AI_TIMEOUT_MS,
      })
    : undefined;
const indexer = faceService
  ? createPhotoIndexer({
        photos,
        faces,
        storage,
        service: faceService,
        concurrency: config.FACE_INDEX_CONCURRENCY,
        logger,
      })
  : undefined;

const app = await buildApp({
  jwtSecret: config.JWT_SECRET,
  jwtExpiresIn: config.JWT_EXPIRES_IN,
  storage,
  watermarkText: config.WATERMARK_TEXT,
  maxUploadBytes: config.MAX_UPLOAD_MB * 1024 * 1024,
  photos,
  faces,
  indexer,
  faceService,
  faceSearch: {
    minSimilarity: config.FACE_MATCH_MIN_SIMILARITY,
    limit: config.FACE_SEARCH_LIMIT,
    maxSelfieBytes: config.SELFIE_MAX_MB * 1024 * 1024,
    ratePerMinute: config.SELFIE_RATE_LIMIT_PER_MIN,
  },
});
appLog = app.log;

if (indexer) {
  // Recupera fotos que ficaram sem indexar (IA fora do ar, servidor reiniciado no meio do trabalho)
  indexer.reindex({ limit: 500 }).then(
    (n) => app.log.info({ queued: n }, "fotos pendentes de indexação enviadas à fila"),
    (err) => app.log.error({ err }, "falha ao buscar fotos pendentes de indexação"),
  );
} else {
  app.log.warn("AI_SERVICE_URL não definido: rostos das fotos NÃO serão indexados");
}

await app.listen({ port: config.PORT, host: "0.0.0.0" });
