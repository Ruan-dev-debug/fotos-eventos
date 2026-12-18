# Reconhecimento facial (Etapa 05)

## Como funciona
1. **Upload** (admin/fotógrafo): a API grava original + prévia e responde. Em segundo plano, manda uma cópia reduzida à IA.
2. **Serviço de IA** (`apps/ai`, sem estado): detecta rostos e devolve um vetor de 512 números por rosto (InsightFace `buffalo_l`).
3. **API** guarda os vetores no Postgres (pgvector, tabela `FaceEmbedding`) e marca a foto com `facesIndexedAt`.
4. **Busca**: o cliente envia uma selfie; a IA gera o vetor; o banco devolve as fotos **daquele evento** com rosto parecido.

## Rota pública
`POST /events/:slug/search-by-selfie` — multipart, campo `selfie` (JPEG/PNG/WebP). Não exige login.

Resposta `200`:
```json
{ "matches": [{ "photoId": "...", "previewUrl": "/photos/<id>/preview", "similarity": 0.91 }],
  "indexing": { "photos": 120, "indexed": 118, "complete": false } }
```
`indexing.complete = false` significa que ainda há fotos sendo lidas: o resultado pode estar incompleto (peça para tentar de novo em instantes).

Erros: `404` evento inexistente/não publicado · `413` selfie grande · `422` selfie ruim (`no_face`, `multiple_faces`, `face_too_small`, `invalid_image`) com mensagem pronta para o cliente · `429` muitas tentativas · `503` IA indisponível.
O cliente só vê **prévias com marca d'água**; o original nunca é exposto aqui.

## Privacidade (LGPD) e segurança
- A selfie existe só em memória durante a requisição: não é gravada em disco/storage nem em log; a resposta é `Cache-Control: no-store`. O reenvio à IA descarta metadados (EXIF/GPS).
- O vetor da selfie não é guardado. Só ficam os vetores dos rostos das fotos do evento (dados biométricos: definir base legal/consentimento e prazo de retenção com o jurídico antes de produção).
- Busca sempre restrita a **um evento publicado**. Limite de tentativas por IP (`SELFIE_RATE_LIMIT_PER_MIN`). Atrás de proxy/CDN, configurar `trustProxy` no Fastify para o limite enxergar o IP real.
- A IA só aceita chamadas com `x-ai-token` e não deve ficar exposta à internet (só a API fala com ela).

## No site (apps/web)
`/eventos/:slug/buscar`: o cliente envia a selfie (câmera ou arquivo), marca o **consentimento** e vê as fotos encontradas. A selfie é reduzida no aparelho e enviada só para esta rota; fica apenas na memória da tela. Em celular acessado por IP (sem https) o botão "Usar a câmera" não aparece, mas "Tirar ou escolher uma foto" abre a câmera nativa.

## Ajustando a precisão
`FACE_MATCH_MIN_SIMILARITY` (padrão 0.40) decide o que conta como "é você". Mais alto = menos falsos positivos, mas pode perder fotos de perfil/ângulo ruim. O valor padrão foi escolhido com poucas imagens: **ajuste com fotos reais de um evento** (teste com 3–5 pessoas, em ângulos variados) antes de lançar.

## Operação
- `GET /manage/events/:id/faces` — andamento da indexação · `POST /manage/events/:id/faces/reindex` — reenvia pendentes.
- Ao iniciar, a API reenfileira até 500 fotos pendentes.
- Sem `AI_SERVICE_URL`: upload funciona, busca responde 503.
- Fotos que a IA não leu continuam sem `facesIndexedAt` e são recuperadas pelo reindex.

## Limitações conhecidas
- Fila de indexação em memória: se a API reiniciar, o reindex automático recupera o que faltou (fila persistente fica para depois).
- Sem índice vetorial (HNSW): a busca é exata e rápida por evento (milhares de rostos); reavaliar acima de ~100 mil rostos por evento.
- Selfie com rosto pequeno/de lado ou fotos de grupo com rostos muito pequenos (<40 px) podem não casar.
