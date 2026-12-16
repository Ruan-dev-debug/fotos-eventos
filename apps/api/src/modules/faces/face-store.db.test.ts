/**
 * Testes contra um Postgres REAL com pgvector.
 *
 * Só rodam se TEST_DATABASE_URL estiver definida (senão aparecem como "skipped").
 * É seguro apontar para o banco de desenvolvimento: tudo acontece num schema temporário
 * que é apagado no final, sem tocar nas suas tabelas.
 *
 *   PowerShell:  $env:TEST_DATABASE_URL="postgresql://fotos:SENHA@localhost:5432/fotos"; npm test -w apps/api
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createFaceStore, EMBEDDING_DIM, type FaceInput, type FaceStore } from "./face-store.js";
import type { SqlRunner } from "./sql-runner.js";

const url = process.env.TEST_DATABASE_URL;
const migrationsDir = fileURLToPath(new URL("../../../prisma/migrations", import.meta.url));

// ---------- Vetores de teste determinísticos ----------

/** Gerador pseudo-aleatório com semente (resultados repetíveis). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}
const normalize = (v: number[]) => {
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
  return v.map((x) => x / n);
};
/** "Rosto" de uma pessoa, identificada pela semente. */
const person = (seed: number) => normalize(Array.from({ length: EMBEDDING_DIM }, rng(seed)));
/** A mesma pessoa em outra foto: o vetor base com um pouco de ruído (k maior = menos parecido). */
const sameAs = (base: number[], k: number, seed = 999) => {
  const noise = rng(seed);
  return normalize(base.map((x) => x + k * noise() * Math.sqrt(1 / EMBEDDING_DIM) * 3.46));
};
const faceOf = (embedding: number[]): FaceInput => ({
  embedding,
  box: { x: 1, y: 2, width: 3, height: 4, score: 0.95 },
});

describe("face-store (Postgres + pgvector)", { skip: url ? false : "defina TEST_DATABASE_URL para rodar" }, () => {
  let client: pg.Client;
  let schema: string;
  let store: FaceStore;
  const ev1 = randomUUID();
  const ev2 = randomUUID();

  const runner = (): SqlRunner => ({
    async query<T>(sql: string, params: unknown[] = []) {
      return (await client.query(sql, params)).rows as T[];
    },
    async transaction(statements) {
      await client.query("BEGIN");
      try {
        for (const s of statements) await client.query(s.sql, s.params ?? []);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    },
  });

  const addPhoto = async (eventId: string, status = "READY"): Promise<string> => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO "Photo" ("id","eventId","originalKey","previewKey","status","uploadedById")
       VALUES ($1,$2,$3,$4,$5::"PhotoStatus",'u1')`,
      [id, eventId, `${eventId}/${id}.jpg`, `${eventId}/${id}.jpg`, status],
    );
    await new Promise((r) => setTimeout(r, 5)); // createdAt distinto, para a ordem ser previsível
    return id;
  };

  before(async () => {
    client = new pg.Client({ connectionString: url });
    await client.connect();

    // Schema temporário: aplica TODAS as migrations do projeto nele (isso também as valida).
    schema = `teste_${randomBytes(4).toString("hex")}`;
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}, public`);
    for (const dir of readdirSync(migrationsDir).filter((d) => /^\d+/.test(d)).sort()) {
      await client.query(readFileSync(path.join(migrationsDir, dir, "migration.sql"), "utf8"));
    }

    for (const [id, slug] of [[ev1, "evento-1"], [ev2, "evento-2"]]) {
      await client.query(
        `INSERT INTO "Event" ("id","name","slug","date","pricePerPhoto") VALUES ($1,$2,$3,NOW(),1500)`,
        [id, slug, slug],
      );
    }
    store = createFaceStore(runner());
  });

  after(async () => {
    if (!client) return;
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.end();
  });

  it("a migration cria a coluna facesIndexedAt e a coluna vector(512)", async () => {
    const { rows } = await client.query(
      `SELECT column_name, udt_name FROM information_schema.columns
        WHERE table_schema = $1 AND column_name IN ('facesIndexedAt','embedding')`,
      [schema],
    );
    assert.deepEqual(rows.map((r) => r.column_name).sort(), ["embedding", "facesIndexedAt"]);
  });

  it("foto nova aparece como não indexada; replaceFaces grava e marca como indexada", async () => {
    const photo = await addPhoto(ev1);
    assert.ok((await store.listUnindexed({ eventId: ev1, limit: 100 })).some((p) => p.id === photo));

    await store.replaceFaces(photo, [faceOf(person(1)), faceOf(person(2))]);

    assert.equal((await store.listUnindexed({ eventId: ev1, limit: 100 })).some((p) => p.id === photo), false);
    const { rows } = await client.query(`SELECT bbox FROM "FaceEmbedding" WHERE "photoId" = $1`, [photo]);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0].bbox, { x: 1, y: 2, width: 3, height: 4, score: 0.95 });
  });

  it("foto sem rostos também fica indexada (e não volta para a fila)", async () => {
    const photo = await addPhoto(ev1);
    await store.replaceFaces(photo, []);
    assert.equal((await store.listUnindexed({ eventId: ev1, limit: 100 })).some((p) => p.id === photo), false);
    const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM "FaceEmbedding" WHERE "photoId" = $1`, [photo]);
    assert.equal(rows[0].n, 0);
  });

  it("indexar de novo substitui os rostos, sem duplicar", async () => {
    const photo = await addPhoto(ev1);
    await store.replaceFaces(photo, [faceOf(person(10)), faceOf(person(11)), faceOf(person(12))]);
    await store.replaceFaces(photo, [faceOf(person(10))]);
    const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM "FaceEmbedding" WHERE "photoId" = $1`, [photo]);
    assert.equal(rows[0].n, 1);
  });

  it("falha na gravação desfaz tudo (rostos antigos permanecem, foto não é marcada)", async () => {
    const photo = await addPhoto(ev1);
    await store.replaceFaces(photo, [faceOf(person(20))]);
    const before = await client.query(`SELECT "facesIndexedAt" FROM "Photo" WHERE "id" = $1`, [photo]);

    // foto inexistente: o INSERT viola a chave estrangeira no meio da transação
    await assert.rejects(() => store.replaceFaces(randomUUID(), [faceOf(person(21))]));

    const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM "FaceEmbedding" WHERE "photoId" = $1`, [photo]);
    assert.equal(rows[0].n, 1);
    const after = await client.query(`SELECT "facesIndexedAt" FROM "Photo" WHERE "id" = $1`, [photo]);
    assert.deepEqual(after.rows, before.rows);
  });

  describe("busca por similaridade", () => {
    const alice = person(100);
    const bob = person(200);
    let pAlice: string, pAliceNoisy: string, pBob: string, pGroup: string, pOtherEvent: string, pNotReady: string;

    before(async () => {
      pAlice = await addPhoto(ev2);
      await store.replaceFaces(pAlice, [faceOf(sameAs(alice, 0.2))]);

      pAliceNoisy = await addPhoto(ev2);
      await store.replaceFaces(pAliceNoisy, [faceOf(sameAs(alice, 1.0, 7))]);

      pBob = await addPhoto(ev2);
      await store.replaceFaces(pBob, [faceOf(bob)]);

      // foto de grupo: Bob + Alice no mesmo quadro
      pGroup = await addPhoto(ev2);
      await store.replaceFaces(pGroup, [faceOf(bob), faceOf(sameAs(alice, 0.5, 3))]);

      // Alice em OUTRO evento: nunca pode aparecer na busca do ev2
      pOtherEvent = await addPhoto(ev1);
      await store.replaceFaces(pOtherEvent, [faceOf(sameAs(alice, 0.1, 5))]);

      // Alice em foto ainda não pronta (UPLOADED): não pode aparecer
      pNotReady = await addPhoto(ev2, "UPLOADED");
      await store.replaceFaces(pNotReady, [faceOf(sameAs(alice, 0.1, 6))]);
    });

    it("acha as fotos da pessoa, da mais parecida para a menos, uma vez por foto", async () => {
      const found = await store.searchByEmbedding(ev2, alice, { maxDistance: 0.6, limit: 50 });
      const ids = found.map((m) => m.photoId);

      assert.deepEqual(new Set(ids), new Set([pAlice, pAliceNoisy, pGroup]));
      assert.equal(ids.length, 3, "cada foto aparece uma única vez");
      assert.equal(ids[0], pAlice, "a mais parecida vem primeiro");
      for (let i = 1; i < found.length; i++) assert.ok(found[i].distance >= found[i - 1].distance);
      assert.ok(found[0].distance < 0.1);
    });

    it("não mistura pessoas diferentes", async () => {
      const ids = (await store.searchByEmbedding(ev2, bob, { maxDistance: 0.6, limit: 50 })).map((m) => m.photoId);
      assert.deepEqual(new Set(ids), new Set([pBob, pGroup]));
    });

    it("isola por evento e ignora fotos que não estão prontas", async () => {
      const ids = (await store.searchByEmbedding(ev2, alice, { maxDistance: 0.6, limit: 50 })).map((m) => m.photoId);
      assert.equal(ids.includes(pOtherEvent), false);
      assert.equal(ids.includes(pNotReady), false);

      const other = await store.searchByEmbedding(ev1, alice, { maxDistance: 0.6, limit: 50 });
      assert.ok(other.some((m) => m.photoId === pOtherEvent));
      assert.equal(other.some((m) => m.photoId === pAlice), false);
    });

    it("respeita o limite de distância e o limite de resultados", async () => {
      const strict = await store.searchByEmbedding(ev2, alice, { maxDistance: 0.05, limit: 50 });
      assert.deepEqual(strict.map((m) => m.photoId), [pAlice]);

      const one = await store.searchByEmbedding(ev2, alice, { maxDistance: 0.6, limit: 1 });
      assert.equal(one.length, 1);
    });

    it("uma desconhecida não encontra ninguém", async () => {
      const stranger = person(9999);
      assert.deepEqual(await store.searchByEmbedding(ev2, stranger, { maxDistance: 0.6, limit: 50 }), []);
    });

    it("valor malicioso no id do evento não executa nada (só não acha resultados)", async () => {
      const r = await store.searchByEmbedding(`x'; DROP TABLE "Photo"; --`, alice, { maxDistance: 0.6, limit: 5 });
      assert.deepEqual(r, []);
      const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM "Photo"`);
      assert.ok(rows[0].n > 0);
    });
  });

  it("stats conta fotos prontas, indexadas e rostos do evento", async () => {
    const s = await store.stats(ev2);
    assert.equal(s.photos, 4); // pAlice, pAliceNoisy, pBob, pGroup (a UPLOADED não conta)
    assert.equal(s.indexed, 4);
    assert.equal(s.faces, 5); // 1 + 1 + 1 + 2
    assert.deepEqual(await store.stats(randomUUID()), { photos: 0, indexed: 0, faces: 0 });
  });

  it("listUnindexed respeita limite, filtro de evento e ordem de chegada", async () => {
    const a = await addPhoto(ev1);
    const b = await addPhoto(ev1);
    const c = await addPhoto(ev1);
    const mine = (await store.listUnindexed({ eventId: ev1, limit: 100 })).map((p) => p.id);
    assert.deepEqual(mine.filter((id) => [a, b, c].includes(id)), [a, b, c]);

    assert.equal((await store.listUnindexed({ eventId: ev1, limit: 2 })).length, 2);
    assert.equal((await store.listUnindexed({ limit: 1000 })).every((p) => p.id.length > 0), true);
  });
});
