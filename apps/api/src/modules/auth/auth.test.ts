import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../app.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import type { NewUser, UserRecord, UserStore } from "../users/user-store.js";
import { requireRole } from "./guards.js";
import { hashPassword } from "./password.js";

function memoryStore(): UserStore & { all: UserRecord[] } {
  const all: UserRecord[] = [];
  return {
    all,
    async findByEmail(email) {
      return all.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return all.find((u) => u.id === id) ?? null;
    },
    async create(data: NewUser) {
      const user = { id: `u${all.length + 1}`, ...data };
      all.push(user);
      return user;
    },
  };
}

describe("auth", () => {
  let app: FastifyInstance;
  const store = memoryStore();

  before(async () => {
    app = await buildApp({ jwtSecret: "segredo-de-teste-1234", logger: false, users: store, storage: memoryStorage() });
    app.get("/_admin", { preHandler: requireRole("ADMIN") }, async () => ({ ok: true }));
    store.all.push({
      id: "admin1",
      name: "Admin",
      email: "admin@teste.com",
      passwordHash: await hashPassword("senha-admin-123"),
      role: "ADMIN",
    });
  });

  const post = (url: string, payload: unknown) => app.inject({ method: "POST", url, payload: payload as object });

  it("cadastra cliente, devolve token e nunca expõe o hash", async () => {
    const res = await post("/auth/register", { name: "Maria", email: "Maria@Teste.com", password: "12345678" });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.user.role, "CUSTOMER");
    assert.equal(body.user.email, "maria@teste.com");
    assert.ok(body.token);
    assert.equal("passwordHash" in body.user, false);
  });

  it("ignora tentativa de se cadastrar como ADMIN", async () => {
    const res = await post("/auth/register", {
      name: "Espertinho",
      email: "esperto@teste.com",
      password: "12345678",
      role: "ADMIN",
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().user.role, "CUSTOMER");
  });

  it("rejeita e-mail duplicado (sem diferenciar maiúsculas)", async () => {
    const res = await post("/auth/register", { name: "Maria 2", email: "MARIA@teste.com", password: "12345678" });
    assert.equal(res.statusCode, 409);
  });

  it("rejeita senha curta e e-mail inválido", async () => {
    assert.equal((await post("/auth/register", { name: "Ana", email: "ana@teste.com", password: "123" })).statusCode, 400);
    assert.equal((await post("/auth/register", { name: "Ana", email: "nao-e-email", password: "12345678" })).statusCode, 400);
  });

  it("faz login e usa o token em /auth/me", async () => {
    const login = await post("/auth/login", { email: "maria@teste.com", password: "12345678" });
    assert.equal(login.statusCode, 200);
    const me = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: { authorization: `Bearer ${login.json().token}` },
    });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.email, "maria@teste.com");
  });

  it("devolve a mesma mensagem para senha errada e e-mail inexistente", async () => {
    const wrongPass = await post("/auth/login", { email: "maria@teste.com", password: "errada-errada" });
    const noUser = await post("/auth/login", { email: "ninguem@teste.com", password: "12345678" });
    assert.equal(wrongPass.statusCode, 401);
    assert.equal(noUser.statusCode, 401);
    assert.deepEqual(wrongPass.json(), noUser.json());
  });

  it("bloqueia /auth/me sem token ou com token inválido", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/auth/me" })).statusCode, 401);
    const bad = await app.inject({ method: "GET", url: "/auth/me", headers: { authorization: "Bearer lixo" } });
    assert.equal(bad.statusCode, 401);
  });

  it("guard por papel: cliente recebe 403, admin passa, anônimo recebe 401", async () => {
    const customer = (await post("/auth/login", { email: "maria@teste.com", password: "12345678" })).json().token;
    const admin = (await post("/auth/login", { email: "admin@teste.com", password: "senha-admin-123" })).json().token;
    const get = (token?: string) =>
      app.inject({ method: "GET", url: "/_admin", headers: token ? { authorization: `Bearer ${token}` } : {} });

    assert.equal((await get()).statusCode, 401);
    assert.equal((await get(customer)).statusCode, 403);
    assert.equal((await get(admin)).statusCode, 200);
  });
});
