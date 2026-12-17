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

## Upload de fotos (Etapa 04)

Quem envia: **admin** (qualquer evento) ou **fotógrafo vinculado** ao evento. O original é guardado
**intacto em área privada**; o público só enxerga a **prévia** (máx. 1600 px, marca d'água, JPEG sem metadados/GPS).

| Rota | Quem | O que faz |
| ---- | ---- | --------- |
| `POST /manage/events/:id/photos` | admin / fotógrafo do evento | Envia até 20 fotos (`multipart/form-data`, campo `file`) |
| `GET /manage/events/:id/photos?page=1&pageSize=60` | admin / fotógrafo do evento | Todas as fotos do evento (com `status`) |
| `DELETE /manage/photos/:id` | admin; fotógrafo só as próprias | Apaga a foto e os arquivos. Foto **já vendida → 409** |
| `GET /events/:slug/photos?page=1&pageSize=60` | público | Fotos prontas de um evento **publicado** (só `id`, `previewUrl`) |
| `GET /photos/:id/preview` | público* | Imagem da prévia |

\* Em evento **não publicado**, a prévia só é entregue à equipe do evento (precisa do cabeçalho `Authorization`).
O navegador não envia esse cabeçalho em `<img src>`; nas telas da equipe, busque a imagem com `fetch` e use `URL.createObjectURL`.

Regras do upload:
- Aceita JPEG, PNG e WebP, **conferidos pelo conteúdo** (renomear um `.txt` para `.jpg` não passa). Máx. `MAX_UPLOAD_MB` por arquivo (padrão 25).
- Lote parcial: as fotos boas entram e a resposta lista as recusadas em `failed` (`201` se ao menos uma entrou; `400` se nenhuma).
- Acima de 20 arquivos por envio, o excedente é recusado: envie em lotes.
- Não existe rota pública para o original. A entrega do original após a compra é a **Etapa 09**.

Exemplo (PowerShell 7+ ou `curl`):

```bash
curl -X POST http://localhost:3333/manage/events/ID_DO_EVENTO/photos \
  -H "Authorization: Bearer SEU_TOKEN" \
  -F "file=@foto1.jpg" -F "file=@foto2.jpg"
```

### Onde as fotos ficam
Escolha com `STORAGE_DRIVER` no `.env`:
- `local` (padrão): pasta `storage/originals` e `storage/previews` na raiz do projeto. Não precisa de Docker. A pasta está no `.gitignore`.
- `s3`: buckets compatíveis com S3 (AWS, Cloudflare R2, Garage, MinIO...). Preencha as variáveis `S3_*`; o bucket de **originais deve ser privado**.

Para usar outro serviço no futuro, basta implementar a interface `FileStorage` (`src/modules/storage/file-storage.ts`).

### Observações
- `status = READY` significa "prévia gerada e foto visível". A indexação de rostos (Etapa 05) será um passo à parte.
- A prévia é gerada durante o envio (rápido para lotes pequenos). Se lotes grandes ficarem lentos, o passo seguinte é mover isso para a fila (Redis).
- O `S3Storage` foi escrito e confere no TypeScript, mas ainda **não foi testado contra um bucket real**.

## Rostos no banco (Etapa 05 — parte 1 de 4)

A Etapa 05 está dividida em quatro partes: **1)** banco de rostos (esta), **2)** serviço de IA em Python,
**3)** indexação das fotos em segundo plano, **4)** busca por selfie.

Nesta parte ainda **não há rota nova**: é a base que as próximas usam (`src/modules/faces`).

- **Migration** `20261215000000_photo_faces_indexed_at`: `Photo.facesIndexedAt`. Nulo = a IA ainda não leu a foto;
  com data e zero linhas em `FaceEmbedding` = "lida, sem nenhum rosto".
- **`FaceStore`** (`face-store.ts`):
  - `replaceFaces(photoId, faces)`: troca os rostos da foto e marca como indexada, numa transação.
  - `listUnindexed({ eventId?, limit })`: fotos prontas que ainda precisam passar pela IA.
  - `searchByEmbedding(eventId, vetor, { maxDistance, limit })`: fotos **daquele evento** com um rosto parecido,
    da mais parecida para a menos, uma vez por foto. Distância de cosseno: `0` idêntico, `1` sem relação (similaridade = `1 - distância`).
  - `stats(eventId)`: quantas fotos, quantas indexadas, quantos rostos.
- O vetor tem **512 valores** (o modelo InsightFace). Vetor com outro tamanho ou com `NaN` é recusado antes de ir ao banco.
- O Prisma não entende a coluna `vector`, então esta parte usa **SQL puro com parâmetros** (nunca texto concatenado).
- Sem índice vetorial (HNSW) por enquanto: a busca é sempre dentro de um evento. Se um dia ficar lenta,
  crie o índice **fora** do `prisma migrate dev` (ele tenta apagar índices que o schema não conhece).

### Rodando os testes de banco

Os testes comuns (`npm test -w apps/api`) não precisam de banco. Os de rostos têm uma parte que roda num Postgres
**real** com pgvector e fica "skipped" se você não indicar o banco. É seguro apontar para o banco de desenvolvimento:
tudo acontece em um schema temporário, apagado no final.

```powershell
$env:TEST_DATABASE_URL="postgresql://fotos:SUA_SENHA@localhost:5432/fotos"
npm test -w apps/api
```

## Indexação de rostos (Etapa 05, parte 3)

Ao enviar fotos, a API responde na hora e manda cada foto para a IA **em segundo plano**
(fila em memória, `FACE_INDEX_CONCURRENCY` ao mesmo tempo, com novas tentativas se a IA estiver fora do ar).
Se `AI_SERVICE_URL` não estiver definido, o upload funciona normalmente e só não indexa.

- `GET  /manage/events/:id/faces` → `{photos, indexed, faces, aiEnabled, queued}` (admin ou fotógrafo vinculado)
- `POST /manage/events/:id/faces/reindex` → `202 {queued}`; reenvia à IA as fotos ainda não lidas

Ao iniciar, a API também reenfileira até 500 fotos pendentes. Fotos que a IA não leu ficam sem `facesIndexedAt` e são recuperadas no próximo reindex.

## Busca por selfie (Etapa 05, parte 4)

`POST /events/:slug/search-by-selfie` (pública, multipart campo `selfie`) → fotos do evento com o rosto da pessoa.
Detalhes, privacidade e ajuste do limiar em [docs/06-reconhecimento-facial.md](../../docs/06-reconhecimento-facial.md).
Variáveis: `FACE_MATCH_MIN_SIMILARITY`, `FACE_SEARCH_LIMIT`, `SELFIE_MAX_MB`, `SELFIE_RATE_LIMIT_PER_MIN`.
