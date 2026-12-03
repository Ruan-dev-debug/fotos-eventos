/**
 * Contrato entre o módulo de pagamentos e o gateway escolhido
 * (Mercado Pago, Asaas, Stripe, Pagar.me...). Implemente uma classe por gateway
 * em `gateways/<nome>.ts`; o resto do sistema só conhece esta interface.
 *
 * Valores sempre em centavos.
 */

export type PaymentMethod = "PIX" | "CARD";

export interface CreateChargeInput {
  /** ID do pedido na nossa base (use como referência externa no gateway). */
  orderId: string;
  amountCents: number;
  method: PaymentMethod;
  customer: { name: string; email: string };
  /** Chave de idempotência: repetir a chamada não pode cobrar duas vezes. */
  idempotencyKey: string;
}

export interface Charge {
  /** ID da cobrança no gateway. Gravado em Order.gatewayRef. */
  gatewayRef: string;
  status: "PENDING" | "PAID" | "FAILED";
  /** Pix: código "copia e cola" e QR code. */
  pix?: { copyPaste: string; qrCodeBase64?: string; expiresAt?: Date };
  /** Cartão/checkout hospedado: URL para onde mandar o cliente. */
  checkoutUrl?: string;
}

export type PaymentEventType = "PAID" | "FAILED" | "REFUNDED" | "CANCELED";

/** Evento já validado e normalizado, vindo do webhook do gateway. */
export interface PaymentEvent {
  /** ID único do evento no gateway. Usado para ignorar reenvios (idempotência). */
  eventId: string;
  type: PaymentEventType;
  gatewayRef: string;
  /** Valor confirmado pelo gateway; deve bater com Order.totalCents. */
  amountCents: number;
  raw: unknown;
}

export interface PaymentGateway {
  createCharge(input: CreateChargeInput): Promise<Charge>;

  /**
   * Valida a assinatura do webhook e devolve o evento normalizado.
   * Deve LANÇAR erro se a assinatura for inválida.
   * `rawBody` é o corpo exatamente como chegou (a assinatura é calculada sobre ele).
   */
  parseWebhook(rawBody: string | Buffer, headers: Record<string, string | string[] | undefined>): PaymentEvent;

  /** Consulta o estado atual no gateway (usado para reconciliar pedidos pendentes). */
  getCharge(gatewayRef: string): Promise<Charge>;

  refund?(gatewayRef: string, amountCents?: number): Promise<void>;
}
