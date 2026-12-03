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

## Autenticação (Etapa 02)

| Rota | Quem | O que faz |
| ---- | ---- | --------- |
| `POST /auth/register` | público | Cadastra um **cliente** e devolve o token |
| `POST /auth/login` | público | Devolve `{ user, token }` |
| `GET /auth/me` | logado | Dados do usuário do token |

Token: envie `Authorization: Bearer <token>`. Para proteger uma rota:

```ts
import { authenticate, requireRole } from "./modules/auth/guards.js";

app.get("/minha-rota", { preHandler: authenticate }, handler);               // qualquer logado
app.post("/admin/algo", { preHandler: requireRole("ADMIN") }, handler);      // só admin
```

Administradores e fotógrafos **não** se cadastram sozinhos. O primeiro admin é criado com
`npm run db:seed -w apps/api` (usa `ADMIN_EMAIL` e `ADMIN_PASSWORD` do `.env`).

Testes: `npm test -w apps/api` (não precisam de banco).
