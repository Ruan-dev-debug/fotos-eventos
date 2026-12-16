import sharp from "sharp";
import type { PhotoStore } from "../photos/photo-store.js";
import type { FileStorage } from "../storage/file-storage.js";
import { FaceServiceError, type FaceService } from "./face-service.js";
import type { FaceStore } from "./face-store.js";

/** Lado maior da imagem enviada à IA. Menor que o original: mais rápido e dentro do limite do serviço. */
const AI_MAX_SIDE = 2000;

export interface Logger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface PhotoIndexerOptions {
  photos: PhotoStore;
  faces: FaceStore;
  service: FaceService;
  storage: FileStorage;
  /** Quantas fotos são enviadas à IA ao mesmo tempo. */
  concurrency?: number;
  /** Tentativas extras quando a IA está indisponível. */
  retries?: number;
  /** Espera inicial entre tentativas (dobra a cada nova tentativa). */
  retryDelayMs?: number;
  logger?: Logger;
}

export type IndexResult = "indexed" | "skipped" | "failed";

export interface PhotoIndexer {
  /** Coloca a foto na fila e volta na hora (não espera a IA). */
  enqueue(photoId: string): void;
  /** Indexa já, esperando o resultado. */
  indexNow(photoId: string): Promise<IndexResult>;
  /** Enfileira fotos que ainda não foram lidas pela IA. Devolve quantas entraram na fila. */
  reindex(opts: { eventId?: string; limit?: number }): Promise<number>;
  /** Espera a fila esvaziar (testes e desligamento do servidor). */
  idle(): Promise<void>;
  /** Quantas fotos estão na fila ou em processamento. */
  pending(): number;
}

const noopLogger: Logger = { info() {}, warn() {}, error() {} };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function readAll(stream: AsyncIterable<Buffer | string>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

export function createPhotoIndexer(opts: PhotoIndexerOptions): PhotoIndexer {
  const { photos, faces, service, storage } = opts;
  const concurrency = Math.max(1, opts.concurrency ?? 2);
  const retries = opts.retries ?? 2;
  const retryDelayMs = opts.retryDelayMs ?? 1000;
  const log = opts.logger ?? noopLogger;

  const queue: string[] = [];
  const queued = new Set<string>(); // ids na fila ou rodando (evita duplicar)
  let running = 0;
  let waiters: (() => void)[] = [];

  async function indexOnce(photoId: string): Promise<IndexResult> {
    const photo = await photos.findById(photoId);
    // Foto apagada, ou ainda não pronta: nada a fazer
    if (!photo || photo.status !== "READY") return "skipped";

    const file = await storage.get("originals", photo.originalKey);
    if (!file) {
      log.warn({ photoId }, "original não encontrado; foto não indexada");
      return "skipped";
    }
    const original = await readAll(file.stream);
    // .rotate() aplica a orientação do EXIF: a IA precisa ver a foto "em pé"
    const forAi = await sharp(original)
      .rotate()
      .resize({ width: AI_MAX_SIDE, height: AI_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const found = await service.detect(forAi);
    // A foto pode ter sido apagada durante a leitura: replaceFaces falharia por chave estrangeira.
    if (!(await photos.findById(photoId))) return "skipped";
    await faces.replaceFaces(photoId, found);
    return "indexed";
  }

  async function indexNow(photoId: string): Promise<IndexResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await indexOnce(photoId);
        if (result === "indexed") log.info({ photoId }, "rostos da foto indexados");
        return result;
      } catch (err) {
        const retryable = err instanceof FaceServiceError ? err.retryable : false;
        if (retryable && attempt < retries) {
          await sleep(retryDelayMs * 2 ** attempt);
          continue;
        }
        // Sem data de indexação: a foto continua "pendente" e entra no próximo reindex.
        log.error({ err, photoId }, "falha ao indexar rostos da foto");
        return "failed";
      }
    }
  }

  function release() {
    if (running === 0 && queue.length === 0) {
      const w = waiters;
      waiters = [];
      w.forEach((fn) => fn());
    }
  }

  function pump() {
    while (running < concurrency && queue.length > 0) {
      const id = queue.shift()!;
      running++;
      void indexNow(id).finally(() => {
        queued.delete(id);
        running--;
        pump();
        release();
      });
    }
  }

  function enqueue(photoId: string) {
    if (queued.has(photoId)) return;
    queued.add(photoId);
    queue.push(photoId);
    pump();
  }

  return {
    enqueue,
    indexNow,
    async reindex({ eventId, limit = 200 }) {
      const list = await faces.listUnindexed({ eventId, limit });
      let added = 0;
      for (const p of list) {
        if (!queued.has(p.id)) {
          enqueue(p.id);
          added++;
        }
      }
      return added;
    },
    idle: () => (running === 0 && queue.length === 0 ? Promise.resolve() : new Promise((r) => waiters.push(r))),
    pending: () => queued.size,
  };
}
