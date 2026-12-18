import { describe, expect, it } from "vitest";
import { formatDate, formatPrice, initials } from "./format";

describe("format", () => {
  it("preço vem em centavos e sai em reais", () => {
    expect(formatPrice(1500).replace(/\s/g, " ")).toBe("R$ 15,00");
    expect(formatPrice(99).replace(/\s/g, " ")).toBe("R$ 0,99");
    expect(formatPrice(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
  });

  it("data em português, no fuso de São Paulo", () => {
    expect(formatDate("2026-12-20T20:00:00.000Z")).toBe("20 de dezembro de 2026");
    expect(formatDate("lixo")).toBe("");
  });

  it("iniciais ignoram palavras curtas", () => {
    expect(initials("Formatura Medicina 2026")).toBe("FM");
    expect(initials("XP")).toBe("XP");
  });
});
