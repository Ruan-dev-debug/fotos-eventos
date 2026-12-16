import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createFaceStore, EMBEDDING_DIM, InvalidEmbeddingError, type FaceInput } from "./face-store.js";
import type { SqlRunner, SqlStatement } from "./sql-runner.js";

const vec = (fill = 0.1) => Array.from({ length: EMBEDDING_DIM }, () => fill);
const face = (fill = 0.1): FaceInput => ({
  embedding: vec(fill),
  box: { x: 10, y: 20, width: 100, height: 120, score: 0.99 },
});

function recordingRunner() {
  const calls = { transactions: [] as SqlStatement[][], queries: [] as { sql: string; params?: unknown[] }[] };
  const runner: SqlRunner = {
    async query(sql, params) {
      calls.queries.push({ sql, params });
      return [];
    },
    async transaction(statements) {
      calls.transactions.push(statements);
    },
  };
  return { runner, calls };
}

describe("face-store (sem banco)", () => {
  it("replaceFaces: apaga os antigos, insere os novos e marca como indexada, tudo numa transação", async () => {
    const { runner, calls } = recordingRunner();
    await createFaceStore(runner).replaceFaces("foto1", [face(0.1), face(0.2)]);

    assert.equal(calls.transactions.length, 1);
    const [tx] = calls.transactions;
    assert.equal(tx.length, 4);
    assert.match(tx[0].sql, /DELETE FROM "FaceEmbedding"/);
    assert.match(tx[1].sql, /INSERT INTO "FaceEmbedding"/);
    assert.match(tx[2].sql, /INSERT INTO "FaceEmbedding"/);
    assert.match(tx[3].sql, /UPDATE "Photo" SET "facesIndexedAt"/);

    // vetor no formato do pgvector e caixa em JSON
    const [, photoId, vector, box] = tx[1].params as string[];
    assert.equal(photoId, "foto1");
    assert.ok(vector.startsWith("[0.1,") && vector.endsWith("]"));
    assert.deepEqual(JSON.parse(box), { x: 10, y: 20, width: 100, height: 120, score: 0.99 });
  });

  it("replaceFaces com lista vazia ainda marca a foto como indexada", async () => {
    const { runner, calls } = recordingRunner();
    await createFaceStore(runner).replaceFaces("foto-sem-rosto", []);
    const [tx] = calls.transactions;
    assert.equal(tx.length, 2); // apaga + marca
    assert.match(tx[1].sql, /facesIndexedAt/);
  });

  it("recusa vetor com tamanho errado ou valores inválidos, sem tocar no banco", async () => {
    const { runner, calls } = recordingRunner();
    const store = createFaceStore(runner);
    const bad = [
      vec().slice(0, 10),
      [...vec().slice(0, EMBEDDING_DIM - 1), Number.NaN],
      [...vec().slice(0, EMBEDDING_DIM - 1), Number.POSITIVE_INFINITY],
      [...vec().slice(0, EMBEDDING_DIM - 1), "0.5" as unknown as number],
    ];
    for (const embedding of bad) {
      await assert.rejects(() => store.replaceFaces("f", [{ ...face(), embedding }]), InvalidEmbeddingError);
      await assert.rejects(() => store.searchByEmbedding("e", embedding, { maxDistance: 0.6, limit: 10 }), InvalidEmbeddingError);
    }
    assert.equal(calls.transactions.length, 0);
    assert.equal(calls.queries.length, 0);
  });

  it("um rosto inválido no meio do lote impede a gravação de todos", async () => {
    const { runner, calls } = recordingRunner();
    await assert.rejects(
      () => createFaceStore(runner).replaceFaces("f", [face(), { ...face(), embedding: [1, 2, 3] }]),
      InvalidEmbeddingError,
    );
    assert.equal(calls.transactions.length, 0);
  });

  it("a busca usa parâmetros (nunca concatena valores no SQL)", async () => {
    const { runner, calls } = recordingRunner();
    await createFaceStore(runner).searchByEmbedding("evento'; DROP TABLE \"Photo\"; --", vec(), {
      maxDistance: 0.6,
      limit: 50,
    });
    const [q] = calls.queries;
    assert.equal(q.sql.includes("DROP TABLE"), false);
    assert.equal((q.params as unknown[])[1], "evento'; DROP TABLE \"Photo\"; --");
    assert.deepEqual((q.params as unknown[]).slice(2), [0.6, 50]);
  });
});
