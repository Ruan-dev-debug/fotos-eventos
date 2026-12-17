import { EMBEDDING_DIM, type FaceInput, type FaceStore } from "../modules/faces/face-store.js";
import type { FaceService } from "../modules/faces/face-service.js";
import type { PhotoStore } from "../modules/photos/photo-store.js";

/** Banco de rostos em memória, só para testes (a busca real por vetor é testada contra o Postgres). */
export function memoryFaces(photos: PhotoStore & { all: { id: string; eventId: string; status: string }[] }) {
  const byPhoto = new Map<string, FaceInput[]>();
  const indexed = new Set<string>();
  const store: FaceStore & {
    byPhoto: typeof byPhoto;
    indexed: typeof indexed;
    matches: { photoId: string; distance: number }[];
    searches: { eventId: string; maxDistance: number; limit: number }[];
  } = {
    matches: [],
    searches: [],
    byPhoto,
    indexed,
    async replaceFaces(photoId, faces) {
      byPhoto.set(photoId, faces);
      indexed.add(photoId);
    },
    async listUnindexed({ eventId, limit }) {
      return photos.all
        .filter((p) => p.status === "READY" && !indexed.has(p.id) && (!eventId || p.eventId === eventId))
        .slice(0, limit)
        .map((p) => ({ id: p.id, eventId: p.eventId }));
    },
    async stats(eventId) {
      const ready = photos.all.filter((p) => p.eventId === eventId && p.status === "READY");
      return {
        photos: ready.length,
        indexed: ready.filter((p) => indexed.has(p.id)).length,
        faces: ready.reduce((n, p) => n + (byPhoto.get(p.id)?.length ?? 0), 0),
      };
    },
    async searchByEmbedding(eventId, _embedding, o) {
      store.searches.push({ eventId, ...o });
      return store.matches.filter((m) => m.distance <= o.maxDistance).slice(0, o.limit);
    },
  };
  return store;
}

export const fakeEmbedding = (seed = 1) => Array.from({ length: EMBEDDING_DIM }, (_, i) => Math.sin(seed * (i + 1)));

/** IA falsa: devolve `faces` rostos para qualquer foto, ou lança o erro configurado. */
export function fakeFaceService(opts: { faces?: number } = {}) {
  const calls: Buffer[] = [];
  const state: { failWith?: Error; failTimes: number; delayMs: number; active: number; maxActive: number } = {
    failTimes: 0,
    delayMs: 0,
    active: 0,
    maxActive: 0,
  };
  const service: FaceService = {
    async detect(image) {
      calls.push(image);
      state.active++;
      state.maxActive = Math.max(state.maxActive, state.active);
      try {
        if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
        if (state.failWith && state.failTimes > 0) {
          state.failTimes--;
          throw state.failWith;
        }
        return Array.from({ length: opts.faces ?? 1 }, (_, i) => ({
          embedding: fakeEmbedding(i + 1),
          box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, score: 0.9 },
        }));
      } finally {
        state.active--;
      }
    },
    async embedSelfie() {
      return fakeEmbedding(1);
    },
  };
  return { service, calls, state };
}
