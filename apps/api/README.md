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

## Eventos e fotógrafos (Etapa 03)

Valores de preço sempre em **centavos** (R$ 15,00 = `1500`). Todas as rotas `/admin/*` exigem papel `ADMIN`.

| Rota | Quem | O que faz |
| ---- | ---- | --------- |
| `GET /events` | público | Lista só eventos **publicados** |
| `GET /events/:slug` | público | Um evento publicado (não publicado = 404) |
| `POST /admin/events` | admin | Cria evento (nasce **não publicado**; o `slug` é gerado do nome e não muda depois) |
| `GET /admin/events` · `GET /admin/events/:id` | admin | Lista todos / detalhe com fotógrafos vinculados |
| `PATCH /admin/events/:id` | admin | Edita campos; `{ "published": true }` publica |
| `PUT /admin/events/:id/photographers/:photographerId` | admin | Vincula fotógrafo ao evento |
| `DELETE /admin/events/:id/photographers/:photographerId` | admin | Desvincula |
| `POST /admin/photographers` | admin | Cria a conta do fotógrafo (nome, e-mail, senha inicial, chave Pix opcional) |
| `GET /admin/photographers` | admin | Lista fotógrafos |
| `GET /photographer/events` | fotógrafo | Só os eventos em que ele está vinculado |

Exemplo de criação de evento:

```json
POST /admin/events
{ "name": "Formatura Medicina 2026", "date": "2026-12-20T20:00:00Z", "location": "Clube Central", "pricePerPhoto": 1500 }
```

Pendente nesta área: trocar/recuperar senha, desativar fotógrafo, preço por fotógrafo (hoje o preço é por evento).
