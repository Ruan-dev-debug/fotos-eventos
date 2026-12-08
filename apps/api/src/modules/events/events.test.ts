import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../app.js";
import { memoryStorage } from "../../test-utils/memory-storage.js";
import { hashPassword } from "../auth/password.js";
import { memoryEvents, memoryPhotographers, memoryUsers } from "../../test-utils/memory-stores.js";

// ---------- Testes ----------

describe("eventos e fotógrafos", () => {
  let app: FastifyInstance;
  let adminToken: string;
  let customerToken: string;
  let photographerToken: string;
  let photographerId: string;
  let eventId: string;
  let eventSlug: string;

  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const call = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, token?: string, payload?: object) =>
    app.inject({ method, url, headers: token ? auth(token) : {}, payload });
  const login = async (email: string, password: string) =>
    (await call("POST", "/auth/login", undefined, { email, password })).json().token as string;

  before(async () => {
    const users = memoryUsers();
    const photographers = memoryPhotographers(users);
    const events = memoryEvents(photographers);
    app = await buildApp({ jwtSecret: "segredo-de-teste-1234", logger: false, users, photographers, events, storage: memoryStorage() });

    users.all.push({
      id: "admin1",
      name: "Admin",
      email: "admin@teste.com",
      passwordHash: await hashPassword("senha-admin-123"),
      role: "ADMIN",
    });
    adminToken = await login("admin@teste.com", "senha-admin-123");

    const reg = await call("POST", "/auth/register", undefined, {
      name: "Cliente",
      email: "cliente@teste.com",
      password: "12345678",
    });
    customerToken = reg.json().token;
  });

  describe("fotógrafos", () => {
    it("só admin cria fotógrafo (anônimo 401, cliente 403)", async () => {
      const body = { name: "Fulano", email: "fulano@teste.com", password: "12345678" };
      assert.equal((await call("POST", "/admin/photographers", undefined, body)).statusCode, 401);
      assert.equal((await call("POST", "/admin/photographers", customerToken, body)).statusCode, 403);
    });

    it("admin cria fotógrafo, que consegue logar com papel PHOTOGRAPHER", async () => {
      const res = await call("POST", "/admin/photographers", adminToken, {
        name: "Fulano Foto",
        email: "Fulano@Teste.com",
        password: "senha-foto-123",
        pixKey: "fulano@pix.com",
      });
      assert.equal(res.statusCode, 201);
      const { photographer } = res.json();
      assert.equal(photographer.email, "fulano@teste.com");
      assert.equal("passwordHash" in photographer, false);
      photographerId = photographer.id;

      const loginRes = await call("POST", "/auth/login", undefined, {
        email: "fulano@teste.com",
        password: "senha-foto-123",
      });
      assert.equal(loginRes.json().user.role, "PHOTOGRAPHER");
      photographerToken = loginRes.json().token;
    });

    it("rejeita e-mail repetido e senha curta", async () => {
      const dup = await call("POST", "/admin/photographers", adminToken, {
        name: "Outro",
        email: "fulano@teste.com",
        password: "12345678",
      });
      assert.equal(dup.statusCode, 409);
      const weak = await call("POST", "/admin/photographers", adminToken, {
        name: "Outro",
        email: "outro@teste.com",
        password: "123",
      });
      assert.equal(weak.statusCode, 400);
    });

    it("lista fotógrafos só para admin", async () => {
      const ok = await call("GET", "/admin/photographers", adminToken);
      assert.equal(ok.statusCode, 200);
      assert.equal(ok.json().photographers.length, 1);
      assert.equal((await call("GET", "/admin/photographers", customerToken)).statusCode, 403);
    });
  });

  describe("eventos", () => {
    it("só admin cria evento", async () => {
      const body = { name: "Formatura Medicina", date: "2026-12-20T20:00:00Z", pricePerPhoto: 1500 };
      assert.equal((await call("POST", "/admin/events", customerToken, body)).statusCode, 403);
      assert.equal((await call("POST", "/admin/events", photographerToken, body)).statusCode, 403);
    });

    it("cria evento (não publicado) com slug gerado do nome", async () => {
      const res = await call("POST", "/admin/events", adminToken, {
        name: "Formatura Medicina 2026",
        date: "2026-12-20T20:00:00Z",
        location: "Clube Central",
        pricePerPhoto: 1500,
      });
      assert.equal(res.statusCode, 201);
      const { event } = res.json();
      assert.equal(event.slug, "formatura-medicina-2026");
      assert.equal(event.published, false);
      assert.equal(event.pricePerPhoto, 1500);
      eventId = event.id;
      eventSlug = event.slug;
    });

    it("nome repetido ganha slug com sufixo", async () => {
      const res = await call("POST", "/admin/events", adminToken, {
        name: "Formatura Medicina 2026",
        date: "2026-12-21T20:00:00Z",
        pricePerPhoto: 1000,
      });
      assert.equal(res.json().event.slug, "formatura-medicina-2026-2");
    });

    it("valida os dados (preço em centavos, inteiro e positivo)", async () => {
      const base = { name: "Evento X", date: "2026-12-20T20:00:00Z" };
      for (const pricePerPhoto of [0, -5, 10.5]) {
        const res = await call("POST", "/admin/events", adminToken, { ...base, pricePerPhoto });
        assert.equal(res.statusCode, 400, `preço ${pricePerPhoto} deveria ser rejeitado`);
      }
      assert.equal((await call("POST", "/admin/events", adminToken, { ...base, pricePerPhoto: 100, date: "ontem" })).statusCode, 400);
    });

    it("evento não publicado fica invisível ao público", async () => {
      assert.equal((await call("GET", "/events")).json().events.length, 0);
      assert.equal((await call("GET", `/events/${eventSlug}`)).statusCode, 404);
    });

    it("admin publica e o público passa a ver (sem campos internos)", async () => {
      const patch = await call("PATCH", `/admin/events/${eventId}`, adminToken, { published: true });
      assert.equal(patch.statusCode, 200);

      const list = (await call("GET", "/events")).json().events;
      assert.equal(list.length, 1);
      assert.equal("published" in list[0], false);

      const one = await call("GET", `/events/${eventSlug}`);
      assert.equal(one.statusCode, 200);
      assert.equal(one.json().event.name, "Formatura Medicina 2026");
    });

    it("editar o nome não muda o slug", async () => {
      const res = await call("PATCH", `/admin/events/${eventId}`, adminToken, { name: "Nome Novo" });
      assert.equal(res.json().event.slug, eventSlug);
    });

    it("PATCH vazio é 400 e evento inexistente é 404", async () => {
      assert.equal((await call("PATCH", `/admin/events/${eventId}`, adminToken, {})).statusCode, 400);
      assert.equal((await call("PATCH", "/admin/events/nao-existe", adminToken, { published: true })).statusCode, 404);
      assert.equal((await call("GET", "/admin/events/nao-existe", adminToken)).statusCode, 404);
    });

    it("admin vê todos os eventos, incluindo os não publicados", async () => {
      const res = await call("GET", "/admin/events", adminToken);
      assert.equal(res.json().events.length, 2);
    });
  });

  describe("vínculo evento ↔ fotógrafo", () => {
    it("fotógrafo sem vínculo não vê nenhum evento", async () => {
      const res = await call("GET", "/photographer/events", photographerToken);
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().events.length, 0);
    });

    it("admin vincula (e repetir não dá erro)", async () => {
      const url = `/admin/events/${eventId}/photographers/${photographerId}`;
      assert.equal((await call("PUT", url, adminToken)).statusCode, 204);
      assert.equal((await call("PUT", url, adminToken)).statusCode, 204);

      const detail = (await call("GET", `/admin/events/${eventId}`, adminToken)).json();
      assert.equal(detail.photographers.length, 1);
      assert.equal(detail.photographers[0].id, photographerId);
    });

    it("não vincula evento ou fotógrafo inexistente; cliente não pode vincular", async () => {
      assert.equal((await call("PUT", `/admin/events/nao-existe/photographers/${photographerId}`, adminToken)).statusCode, 404);
      assert.equal((await call("PUT", `/admin/events/${eventId}/photographers/nao-existe`, adminToken)).statusCode, 404);
      assert.equal((await call("PUT", `/admin/events/${eventId}/photographers/${photographerId}`, customerToken)).statusCode, 403);
    });

    it("fotógrafo vinculado vê o evento; cliente não acessa essa rota", async () => {
      const res = await call("GET", "/photographer/events", photographerToken);
      assert.equal(res.json().events.length, 1);
      assert.equal(res.json().events[0].id, eventId);
      assert.equal((await call("GET", "/photographer/events", customerToken)).statusCode, 403);
    });

    it("desvincular remove o acesso; desvincular de novo dá 404", async () => {
      const url = `/admin/events/${eventId}/photographers/${photographerId}`;
      assert.equal((await call("DELETE", url, adminToken)).statusCode, 204);
      assert.equal((await call("DELETE", url, adminToken)).statusCode, 404);
      assert.equal((await call("GET", "/photographer/events", photographerToken)).json().events.length, 0);
    });
  });
});
