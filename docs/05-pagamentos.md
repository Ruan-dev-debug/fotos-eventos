# Módulo de pagamentos (Etapa 08) — contrato para a equipe

Este documento é o ponto de partida de quem vai desenvolver a **API de pagamentos**. Ele diz o que já existe, o que precisa ser entregue e quais regras não podem ser quebradas.

## 1. Escopo

**Entra neste módulo**
- Criar a cobrança no gateway para um pedido existente (Pix e/ou cartão).
- Receber o **webhook** do gateway, validar a assinatura e confirmar o pagamento.
- Ao confirmar: marcar o pedido como `PAID`, gravar `paidAt` e garantir a divisão de valores (comissão/fotógrafo).
- Consultar o status do pagamento e reconciliar pedidos que ficaram pendentes.
- (A definir) estorno/reembolso.

**Fica fora (outras etapas)**
- Criar o pedido a partir do carrinho (**Etapa 07**). Aqui o pedido já existe com status `PENDING`.
- Liberar o download dos originais (**Etapa 09**). Ela apenas lê `Order.status === PAID`.
- Telas do site (`apps/web`).

## 2. O que já existe no código

| Item | Onde |
| ---- | ---- |
| Modelos `Order`, `OrderItem`, `Payout` | `apps/api/prisma/schema.prisma` |
| Autenticação JWT e guards `authenticate` / `requireRole(...)` | `apps/api/src/modules/auth/guards.ts` |
| Cálculo da divisão 80/20 por item | `apps/api/src/modules/payments/split.ts` (`calculateSplit`) |
| Interface do gateway (troque o gateway sem mexer no resto) | `apps/api/src/modules/payments/gateway.ts` |
| Taxa da plataforma | `PLATFORM_COMMISSION_RATE` (padrão `0.20`) em `config.ts` |

Crie o restante em `apps/api/src/modules/payments/` (rotas, serviço, implementação do gateway).

## 3. Pedido e estados

```
PENDING ──(webhook PAID)──────► PAID ──(estorno)──► REFUNDED
   │
   └──(falha / expiração / cancelamento)──► CANCELED
```

- Só `PENDING → PAID` libera download. A transição é feita **somente** pelo webhook (ou pela reconciliação consultando o gateway), **nunca** por chamada do front-end.
- Transições inválidas (ex.: `CANCELED → PAID`) devem ser ignoradas e registradas em log.
- Sugestão: pedidos `PENDING` há mais de 30 minutos são cancelados por uma rotina de reconciliação (confirmando antes no gateway).

## 4. Endpoints

### `POST /orders/:id/checkout`
Cria a cobrança no gateway.
- **Auth:** dono do pedido (`CUSTOMER`) ou `ADMIN`. Pedido de outra pessoa → `404`.
- **Body:** `{ "method": "PIX" | "CARD" }`
- **Regras:** pedido precisa estar `PENDING`; usar o `totalCents` **do banco**, nunca um valor vindo do cliente; usar `idempotencyKey` derivada do pedido e do método.
- **Resposta `200`:** `{ "orderId", "status": "PENDING", "pix"?: {...}, "checkoutUrl"?: "..." }`
- Grava `Order.gatewayRef`.

### `GET /orders/:id/payment`
Status atual do pagamento (o site faz polling enquanto o cliente paga o Pix).
- **Auth:** dono do pedido ou `ADMIN`.
- **Resposta `200`:** `{ "orderId", "status": "PENDING" | "PAID" | "CANCELED" | "REFUNDED", "paidAt"?: "..." }`

### `POST /webhooks/payments`
Chamado pelo gateway. **Sem JWT**, protegido pela assinatura.
- Ler o **corpo bruto** (a assinatura é calculada sobre ele); configure o Fastify para guardar o `rawBody` nesta rota.
- Chamar `gateway.parseWebhook(rawBody, headers)`. Assinatura inválida → `401`, sem tocar no banco.
- **Idempotência:** o mesmo evento pode chegar várias vezes. Registrar `eventId` numa tabela com índice único (ver seção 6) e, se já foi processado, responder `200` sem refazer nada.
- Localizar o pedido por `gatewayRef`. Conferir `amountCents === Order.totalCents`; se divergir, **não** confirmar, registrar e alertar.
- Processar dentro de **uma transação**: atualizar o pedido e gravar o evento juntos.
- Responder `200` rápido. Trabalho pesado (e-mail, etc.) vai para a fila (Redis).

## 5. Regras de dinheiro (não negociáveis)

1. Valores em **centavos inteiros**. Nunca `float`.
2. A divisão é calculada **por item** com `calculateSplit(priceCents, rate)` — nunca sobre o total.
3. `OrderItem.priceCents`, `commissionRate`, `commissionCents` e `photographerCents` são **gravados na criação do pedido** (Etapa 07) e ficam congelados. O módulo de pagamentos confere `soma(priceCents dos itens) === Order.totalCents` antes de cobrar.
4. Comissão + parte do fotógrafo == preço do item, sempre (garantido pelo `calculateSplit`).
5. Mudar `PLATFORM_COMMISSION_RATE` depois **não** altera pedidos antigos.
6. Repasse ao fotógrafo (`Payout`): só entram itens de pedidos `PAID` e ainda sem `payoutId`. Quando e como pagar está em aberto (seção 8).

## 6. Mudanças de schema sugeridas

Para idempotência do webhook, criar uma migration com:

```prisma
model PaymentEvent {
  id         String   @id @default(uuid())
  eventId    String   @unique          // ID do evento no gateway
  orderId    String?
  type       String
  payload    Json
  receivedAt DateTime @default(now())
}
```

Outras mudanças (método de pagamento no pedido, `expiresAt`, etc.) devem ser discutidas em issue antes de migrar.
Lembrete: nunca editar migrations já commitadas; criar uma nova (`prisma migrate dev --name <descricao>`).

## 7. Segurança

- Chaves do gateway **só** em variáveis de ambiente (`PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`). Nunca no código ou em log.
- Não logar dados de cartão, CPF completo nem o corpo bruto inteiro do webhook.
- Comparar assinaturas com comparação de tempo constante (`crypto.timingSafeEqual`).
- Nunca confiar em valores enviados pelo front-end (preço, total, status).
- Dados de cartão **não passam pelo nosso servidor**: usar checkout hospedado ou tokenização do gateway.

## 8. Decisões em aberto (a equipe precisa fechar)

- [ ] **Qual gateway?** (Mercado Pago, Asaas, Stripe, Pagar.me...) e se haverá Pix. A interface `PaymentGateway` permite começar com um `FakeGateway` para desenvolver e testar.
- [ ] Política de estorno: quem aprova e como afeta a comissão e o repasse já feito.
- [ ] Repasse ao fotógrafo: manual ou automático, e prazo (ex.: D+30).
- [ ] Tempo de expiração do Pix e do pedido pendente.
- [ ] Parcelamento no cartão.

## 9. Testes exigidos antes do merge

- Webhook com assinatura inválida → `401` e nada muda no banco.
- Webhook repetido (mesmo `eventId`) → processa **uma única vez**.
- Valor divergente → pedido continua `PENDING`.
- `PENDING → PAID` grava `paidAt`; `CANCELED → PAID` é ignorado.
- Checkout de pedido de outro usuário → `404`.
- Dois checkouts simultâneos do mesmo pedido → uma única cobrança.
- Testar com um `FakeGateway` em memória (sem chamar o gateway real).

## 10. Como rodar e testar

```bash
npm run typecheck
npm test -w apps/api
```

Trabalhe em branch `feat/8-pagamentos-<descricao>` e abra Pull Request para a `main`.
