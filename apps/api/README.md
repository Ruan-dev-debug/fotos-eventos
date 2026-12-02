# apps/api

Backend (Node.js + TypeScript + Prisma). **Etapas 01–04, 08–10.**

## Responsabilidades
- Autenticação e papéis (admin / fotógrafo / cliente)
- CRUD de eventos e fotógrafos
- Upload e URLs assinadas (S3)
- Pedidos, pagamentos (webhook) e downloads
- Dashboard e relatórios financeiros

## Banco de dados
Schema em `prisma/schema.prisma`.

Para a busca facial, habilite o pgvector e adicione a coluna de embedding em uma migration SQL:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE "FaceEmbedding" ADD COLUMN embedding vector(512);
CREATE INDEX ON "FaceEmbedding" USING hnsw (embedding vector_cosine_ops);
```

## Próximos passos
1. Inicializar o projeto (`npm init`, NestJS/Fastify, Prisma).
2. Rodar a primeira migration.
3. Implementar a Etapa 02 (autenticação).
