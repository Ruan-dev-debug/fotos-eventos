import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slugify, uniqueSlug } from "./slug.js";

describe("slug", () => {
  it("remove acentos, símbolos e espaços extras", () => {
    assert.equal(slugify("Formatura de Medicina 2026!"), "formatura-de-medicina-2026");
    assert.equal(slugify("  São João -- Ação  "), "sao-joao-acao");
  });

  it("limita o tamanho", () => {
    assert.ok(slugify("a".repeat(300)).length <= 80);
  });

  it("gera sufixo quando o slug já existe", async () => {
    const taken = new Set(["meu-evento", "meu-evento-2"]);
    assert.equal(await uniqueSlug("Meu Evento", async (s) => taken.has(s)), "meu-evento-3");
    assert.equal(await uniqueSlug("Outro", async (s) => taken.has(s)), "outro");
  });

  it("usa um nome padrão se o texto não tiver letras", async () => {
    assert.equal(await uniqueSlug("!!!", async () => false), "evento");
  });
});
