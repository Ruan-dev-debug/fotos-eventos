import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateSplit } from "./split.js";

describe("calculateSplit", () => {
  it("divide 80/20 em valores redondos", () => {
    assert.deepEqual(calculateSplit(1000, 0.2), {
      priceCents: 1000,
      commissionRate: 0.2,
      commissionCents: 200,
      photographerCents: 800,
    });
  });

  it("arredonda a comissão e dá o resto ao fotógrafo", () => {
    const s = calculateSplit(999, 0.2); // 199,8 -> 200
    assert.equal(s.commissionCents, 200);
    assert.equal(s.photographerCents, 799);
  });

  it("comissão + fotógrafo é sempre igual ao preço (sem centavo perdido)", () => {
    for (let price = 0; price <= 20000; price++) {
      const s = calculateSplit(price, 0.2);
      assert.equal(s.commissionCents + s.photographerCents, price);
      assert.ok(s.commissionCents >= 0 && s.photographerCents >= 0);
    }
  });

  it("aceita taxa 0 e 1", () => {
    assert.equal(calculateSplit(500, 0).commissionCents, 0);
    assert.equal(calculateSplit(500, 1).photographerCents, 0);
  });

  it("rejeita valores inválidos", () => {
    assert.throws(() => calculateSplit(10.5, 0.2), RangeError);
    assert.throws(() => calculateSplit(-1, 0.2), RangeError);
    assert.throws(() => calculateSplit(100, 1.5), RangeError);
    assert.throws(() => calculateSplit(100, Number.NaN), RangeError);
  });
});
