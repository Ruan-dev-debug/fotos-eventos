# apps/ai

Motor de IA (Python + FastAPI). **Etapa 05.** Só entra depois da estrutura base funcionando.

## Responsabilidades
- Gerar prévia com marca d'água
- Detectar rostos e gerar embeddings (InsightFace sugerido)
- Buscar fotos por similaridade a partir de uma selfie, restrito a um evento

## Contrato proposto com a API
- `POST /process` `{photoId}` → processa a foto (chamado via fila)
- `POST /search` `{eventId, selfie}` → `[{photoId, score}]`

A selfie não deve ser armazenada após a busca (LGPD).
