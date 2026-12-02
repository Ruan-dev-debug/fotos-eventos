# Arquitetura e stack (proposta inicial)

> Proposta para a equipe validar. Mudanças de stack devem ser discutidas via issue.

| Camada | Tecnologia sugerida | Motivo |
| ------ | ------------------- | ------ |
| Web (cliente + painéis) | Next.js + TypeScript + Tailwind | SSR/SEO para páginas de eventos, um único app com áreas por papel |
| API | Node.js + TypeScript (NestJS ou Fastify) + Prisma | Tipagem ponta a ponta, boa produtividade |
| Banco | PostgreSQL + **pgvector** | Dados relacionais + busca por similaridade de rostos no mesmo banco |
| Fila | Redis + BullMQ | Processamento assíncrono das fotos enviadas |
| Armazenamento | S3 compatível (MinIO local; S3/R2 em produção) | Originais privados, prévias com marca d'água |
| IA | Python + FastAPI + InsightFace (ou DeepFace) | Melhor ecossistema para detecção e embeddings faciais |
| Pagamentos | Gateway com webhook (a definir) | Confirmação segura da compra |

## Visão dos componentes

```mermaid
flowchart LR
    Web[apps/web] --> API[apps/api]
    API --> DB[(Postgres + pgvector)]
    API --> S3[(S3 / MinIO)]
    API --> Q[(Redis / fila)]
    Q --> AI[apps/ai]
    AI --> S3
    AI --> DB
    API <--> GW[Gateway de pagamento]
```

## Fluxos críticos

**Upload e processamento**
1. API recebe a foto (ou URL de upload direto ao S3) e salva o original em bucket privado, `status = UPLOADED`.
2. API enfileira um job. O serviço de IA gera a prévia com marca d'água, detecta rostos, grava os embeddings e marca `status = READY`.

**Busca por selfie**
1. Cliente envia selfie para um `eventId`.
2. IA gera o embedding e busca os mais próximos (distância coseno) apenas nas fotos daquele evento.
3. A selfie **não é armazenada** após a busca.

**Compra e download**
1. Pedido criado com itens e preços congelados → pagamento no gateway.
2. Webhook confirma → pedido `PAID` → comissão calculada → download liberado com URL assinada de curta duração.
