# Plataforma de Venda de Fotografias de Eventos

Plataforma centralizada: o administrador cadastra eventos, fotógrafos enviam as fotos, a IA indexa os rostos e o cliente encontra suas fotos com uma **selfie**, compra e baixa os originais em alta qualidade.

## Estrutura do repositório

```
apps/
  api/   → Backend (API, autenticação, eventos, pedidos, pagamentos, downloads)
  web/   → Site do cliente + painéis (admin e fotógrafo)
  ai/    → Motor de IA (detecção/indexação de rostos, busca por selfie, marca d'água)
docs/    → Fluxo, regras de negócio, arquitetura e roadmap
scripts/ → Utilitários (ex.: criar issues do roadmap no GitHub)
```

## Como rodar o ambiente local

```bash
cp .env.example .env
docker compose up -d      # Postgres (pgvector), Redis e MinIO (S3 local)
```

| Serviço | URL |
| ------- | --- |
| Postgres | `localhost:5432` |
| MinIO (console) | http://localhost:9001 |
| Redis | `localhost:6379` |
| API | http://localhost:3333 (`npm run dev:api`) |
| Site | http://localhost:5173 (`npm run dev:web`) |
| Serviço de IA | http://localhost:8001 (`docker compose --profile ai up -d ai`) |

## Documentação

- [Fluxo geral](docs/01-fluxo.md)
- [Regras de negócio](docs/02-regras-de-negocio.md)
- [Arquitetura e stack](docs/03-arquitetura.md)
- [Roadmap por etapas](docs/04-roadmap.md)
- [Módulo de pagamentos (contrato para a equipe)](docs/05-pagamentos.md)
- [Como contribuir](CONTRIBUTING.md)

## Primeiro objetivo

> Entregar a estrutura funcional do sistema **antes** de integrar a inteligência artificial.

Ordem: banco e backend → autenticação → eventos e fotógrafos → upload → reconhecimento facial → site de vendas → pagamentos e downloads → dashboard.
