import { describe, expect, it } from "vitest";
import { api, ApiError, assetUrl } from "./client";
import { event, mockApi, photos } from "../test/helpers";

describe("cliente da API", () => {
  it("lista eventos, busca um evento e pagina fotos", async () => {
    const m = mockApi({
      "GET /events": () => ({ events: [event()] }),
      "GET /events/abc": () => ({ event: event({ slug: "abc" }) }),
      "GET /events/abc/photos": () => ({ photos: photos(2), page: 2, pageSize: 24, total: 30 }),
    });
    expect(await api.listEvents()).toHaveLength(1);
    expect((await api.getEvent("abc")).slug).toBe("abc");
    const page = await api.listPhotos("abc", 2, 24);
    expect(page.total).toBe(30);
    expect(m.calls).toContain("GET /events/abc/photos?page=2&pageSize=24");
  });

  it("codifica o slug na URL", async () => {
    const m = mockApi({ "GET /events/a%20b": () => ({ event: event() }) });
    await api.getEvent("a b");
    expect(m.calls[0]).toBe("GET /events/a%20b");
  });

  it("usa a mensagem de erro da API", async () => {
    mockApi({ "GET /events": () => new Response(JSON.stringify({ error: "Mensagem da API" }), { status: 422 }) });
    await expect(api.listEvents()).rejects.toMatchObject({ message: "Mensagem da API", status: 422 });
  });

  it("erro sem JSON ganha mensagem padrão por status", async () => {
    mockApi({
      "GET /events": () => new Response("<html>", { status: 500 }),
      "GET /events/x": () => new Response("", { status: 429 }),
    });
    await expect(api.listEvents()).rejects.toMatchObject({ message: expect.stringContaining("Algo deu errado") });
    await expect(api.getEvent("x")).rejects.toMatchObject({ status: 429, message: expect.stringContaining("Muitas tentativas") });
  });

  it("falha de rede vira ApiError com status 0", async () => {
    const { spy } = mockApi({});
    spy.mockRejectedValue(new TypeError("Failed to fetch"));
    const err = await api.listEvents().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
    expect(err.message).toContain("conectar");
  });

  it("monta o endereço completo da prévia", () => {
    expect(assetUrl("/photos/1/preview")).toMatch(/^https?:\/\/.+\/photos\/1\/preview$/);
  });
});
