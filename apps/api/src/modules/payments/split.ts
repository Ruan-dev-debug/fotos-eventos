export interface Split {
  priceCents: number;
  /** Taxa aplicada na venda (ex.: 0.2). Gravada no OrderItem para nunca mudar vendas passadas. */
  commissionRate: number;
  /** Parte da plataforma, em centavos. */
  commissionCents: number;
  /** Parte do fotógrafo, em centavos (= preço - comissão). */
  photographerCents: number;
}

/**
 * Divide o valor de UMA foto entre plataforma e fotógrafo.
 *
 * Regra: comissão = arredondamento (meio para cima) de preço × taxa, em centavos;
 * o fotógrafo recebe o restante. Assim comissão + fotógrafo == preço, sempre,
 * sem "centavo perdido".
 *
 * Calcule por item (foto), nunca sobre o total do pedido.
 */
export function calculateSplit(priceCents: number, commissionRate: number): Split {
  if (!Number.isInteger(priceCents) || priceCents < 0) {
    throw new RangeError("priceCents deve ser um inteiro >= 0 (valor em centavos)");
  }
  if (!(commissionRate >= 0 && commissionRate <= 1)) {
    throw new RangeError("commissionRate deve estar entre 0 e 1");
  }
  const commissionCents = Math.round(priceCents * commissionRate);
  return {
    priceCents,
    commissionRate,
    commissionCents,
    photographerCents: priceCents - commissionCents,
  };
}
