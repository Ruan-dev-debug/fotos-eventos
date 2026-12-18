# apps/web

Site em **React + Vite + TypeScript** (CSS simples, sem framework de UI). **Etapa 06.**

## Rodar
Na raiz do projeto (API e banco já no ar, veja o README da raiz):
```
npm install
npm run dev:web        # http://localhost:5173
```
O endereço da API vem de `VITE_API_URL` no `.env` da raiz (padrão `http://localhost:3333`).

## Comandos
| Comando | O que faz |
|---|---|
| `npm run dev:web` | servidor de desenvolvimento |
| `npm run test:web` | testes (Vitest + Testing Library) |
| `npm run typecheck:web` | confere os tipos |
| `npm run build:web` | gera a versão de produção em `apps/web/dist` |

## Telas
- `/` — eventos publicados (nome, data, local, preço por foto)
- `/eventos/:slug` — galeria do evento (24 fotos por vez, "Carregar mais"), foto ampliada com setas e Esc

- `/eventos/:slug/buscar` — encontrar minhas fotos:
  1. **Selfie**: pela câmera ("Usar a câmera", só aparece em `https` ou `localhost`) ou "Tirar ou escolher uma foto" (no celular abre a câmera nativa, funciona em qualquer endereço)
  2. **Consentimento** obrigatório (reconhecimento facial) + aviso de que a selfie não é guardada
  3. **Resultados**: só as fotos em que a pessoa aparece; tocar marca/desmarca, a lupa amplia (e dá para selecionar na foto ampliada)
  4. **Resumo fixo** no rodapé: quantidade e total em reais. O botão "Ir para o pagamento" fica desativado até a Etapa 07

A selfie fica só na memória da tela (é reduzida no próprio aparelho antes de enviar) e some ao sair. A seleção de fotos fica guardada só na aba do navegador (`sessionStorage`, apenas ids) e é o que o carrinho da Etapa 07 vai ler.

O site só exibe **prévias com marca d'água**; os originais nunca passam por aqui.

## Estrutura
`src/api` cliente da API · `src/pages` telas · `src/components` peças reutilizáveis · `src/hooks` carregamento de dados · `src/lib` formatação.

## Próximos passos
Etapa 07: carrinho e pedido (liga o botão de pagamento). Painéis admin/fotógrafo ficam para depois.
