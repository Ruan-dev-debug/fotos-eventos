import { randomUUID } from "node:crypto";
import type { SqlRunner, SqlStatement } from "./sql-runner.js";

/** Tamanho do vetor que o modelo de rostos (InsightFace) gera. Precisa bater com `vector(512)` no banco. */
export const EMBEDDING_DIM = 512;

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Confiança da detecção (0 a 1). */
  score: number;
}

export interface FaceInput {
  embedding: number[];
  box: FaceBox;
}

export interface FaceMatch {
  photoId: string;
  /**
   * Distância de cosseno (0 = idêntico, 1 = sem relação, 2 = oposto).
   * Similaridade = 1 - distância.
   */
  distance: number;
}

export interface IndexStats {
  /** Fotos prontas do evento. */
  photos: number;
  /** Quantas já passaram pela IA. */
  indexed: number;
  /** Total de rostos encontrados. */
  faces: number;
}

export class InvalidEmbeddingError extends Error {}

export interface FaceStore {
  /**
   * Substitui os rostos da foto pelos informados e marca a foto como indexada
   * (também quando a lista é vazia: "foto sem rostos" é um resultado válido).
   * Tudo numa transação.
   */
  replaceFaces(photoId: string, faces: FaceInput[]): Promise<void>;

  /** Fotos prontas que a IA ainda não leu, da mais antiga para a mais nova. */
  listUnindexed(opts: { eventId?: string; limit: number }): Promise<{ id: string; eventId: string }[]>;

  stats(eventId: string): Promise<IndexStats>;

  /**
   * Fotos do evento que contêm um rosto parecido com `embedding`, das mais parecidas
   * para as menos. Cada foto aparece uma vez (vale o rosto mais parecido dela).
   */
  searchByEmbedding(
    eventId: string,
    embedding: number[],
    opts: { maxDistance: number; limit: number },
  ): Promise<FaceMatch[]>;
}

// ---------- SQL (parâmetros posicionais: serve ao Prisma e ao driver `pg`) ----------

const SQL = {
  deleteFaces: `DELETE FROM "FaceEmbedding" WHERE "photoId" = $1`,

  insertFace: `INSERT INTO "FaceEmbedding" ("id", "photoId", "embedding", "bbox")
               VALUES ($1, $2, $3::vector, $4::jsonb)`,

  markIndexed: `UPDATE "Photo" SET "facesIndexedAt" = NOW() WHERE "id" = $1`,

  listUnindexed: `SELECT "id", "eventId" FROM "Photo"
                  WHERE "status" = 'READY' AND "facesIndexedAt" IS NULL
                    AND ($1::text IS NULL OR "eventId" = $1::text)
                  ORDER BY "createdAt" ASC, "id" ASC
                  LIMIT $2`,

  stats: `SELECT COUNT(*)::int AS "photos",
                 COUNT("facesIndexedAt")::int AS "indexed",
                 (SELECT COUNT(*)::int FROM "FaceEmbedding" f
                    JOIN "Photo" p2 ON p2."id" = f."photoId"
                   WHERE p2."eventId" = $1 AND p2."status" = 'READY') AS "faces"
          FROM "Photo" WHERE "eventId" = $1 AND "status" = 'READY'`,

  search: `SELECT f."photoId" AS "photoId", MIN(f."embedding" <=> $1::vector) AS "distance"
           FROM "FaceEmbedding" f
           JOIN "Photo" p ON p."id" = f."photoId"
           WHERE p."eventId" = $2 AND p."status" = 'READY'
           GROUP BY f."photoId"
           HAVING MIN(f."embedding" <=> $1::vector) <= $3
           ORDER BY "distance" ASC, f."photoId" ASC
           LIMIT $4`,
};

/** Garante um vetor utilizável antes de qualquer acesso ao banco. */
export function assertEmbedding(embedding: unknown): asserts embedding is number[] {
  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIM) {
    throw new InvalidEmbeddingError(`O vetor do rosto deve ter ${EMBEDDING_DIM} valores`);
  }
  if (!embedding.every((v) => typeof v === "number" && Number.isFinite(v))) {
    throw new InvalidEmbeddingError("O vetor do rosto contém valores inválidos");
  }
}

/** pgvector lê vetores no formato texto "[0.1,0.2,...]". */
const toVector = (embedding: number[]) => `[${embedding.join(",")}]`;

export function createFaceStore(db: SqlRunner): FaceStore {
  return {
    async replaceFaces(photoId, faces) {
      faces.forEach((f) => assertEmbedding(f.embedding));

      const statements: SqlStatement[] = [
        { sql: SQL.deleteFaces, params: [photoId] },
        ...faces.map((f) => ({
          sql: SQL.insertFace,
          params: [randomUUID(), photoId, toVector(f.embedding), JSON.stringify(f.box)],
        })),
        { sql: SQL.markIndexed, params: [photoId] },
      ];
      await db.transaction(statements);
    },

    listUnindexed: ({ eventId, limit }) =>
      db.query<{ id: string; eventId: string }>(SQL.listUnindexed, [eventId ?? null, limit]),

    async stats(eventId) {
      const [row] = await db.query<IndexStats>(SQL.stats, [eventId]);
      return row ?? { photos: 0, indexed: 0, faces: 0 };
    },

    async searchByEmbedding(eventId, embedding, { maxDistance, limit }) {
      assertEmbedding(embedding);
      const rows = await db.query<{ photoId: string; distance: number }>(SQL.search, [
        toVector(embedding),
        eventId,
        maxDistance,
        limit,
      ]);
      return rows.map((r) => ({ photoId: r.photoId, distance: Number(r.distance) }));
    },
  };
}
