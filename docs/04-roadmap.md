# Roadmap

**Primeiro objetivo:** entregar a estrutura funcional do sistema antes de integrar a IA.

| Etapa | Desenvolvimento | Entrega principal |
| ----- | --------------- | ----------------- |
| 01 | Estrutura do projeto e banco de dados | Monorepo, schema, migrations, ambiente Docker |
| 02 | Login e controle de usuários | Auth, papéis: admin / fotógrafo / cliente |
| 03 | Cadastro de eventos e fotógrafos | CRUD de eventos, vínculo evento↔fotógrafo |
| 04 | Upload e armazenamento de fotos | Upload, bucket privado, prévia com marca d'água |
| 05 | IA e reconhecimento facial | Indexação de rostos, busca por selfie |
| 06 | Site do cliente e galerias | Escolher evento, selfie, galeria |
| 07 | Carrinho e pacotes promocionais | Carrinho, regras de pacote |
| 08 | Integração de pagamentos | Checkout, webhook, pedidos |
| 09 | Download das fotos originais | URLs assinadas após pagamento |
| 10 | Dashboard e relatórios financeiros | Vendas, comissão 20%, ganhos do fotógrafo |

## Checklist

- [x] 01 Estrutura e banco
- [x] 02 Login e usuários
- [x] 03 Eventos e fotógrafos
- [x] 04 Upload e armazenamento
- [x] 05 IA e reconhecimento facial — em 4 partes: **1 banco de rostos ✅** · **2 serviço de IA ✅** · **3 indexação das fotos ✅** · **4 busca por selfie ✅**
- [x] 06 Site do cliente e galerias — **1 site base, eventos e galeria ✅** · **2 selfie, resultados e seleção ✅** (falta só o pagamento, Etapa 07)
- [ ] 07 Carrinho e pacotes
- [ ] 08 Pagamentos — **equipe de pagamentos** (ver [docs/05-pagamentos.md](05-pagamentos.md))
- [ ] 09 Download dos originais
- [ ] 10 Dashboard e relatórios

> Dica: rode `scripts/create-issues.sh` (requer GitHub CLI) para criar uma issue por etapa.
