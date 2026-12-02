# Regras de negócio

- Uma plataforma central para todos os eventos.
- O cliente escolhe o evento **antes** da selfie (a busca facial é sempre restrita a um evento).
- Administradores e fotógrafos podem enviar fotografias.
- Fotos originais ficam protegidas (bucket privado; acesso só por URL assinada temporária após compra paga).
- Pré-visualizações possuem marca d'água.
- Compra confirmada libera o download do original.
- Plataforma recebe **20%** de comissão; fotógrafos recebem **80%**, antes dos ajustes financeiros aplicáveis.

## Decisões técnicas derivadas das regras

- Valores monetários em **centavos (inteiros)**.
- A taxa de comissão é gravada em cada item vendido (`commissionRate`), para que mudar a taxa no futuro não altere vendas passadas.
- Liberação de download só ocorre após **webhook do gateway** confirmar o pagamento (nunca pela resposta do front).

## Pontos em aberto (decidir com a equipe)

- [ ] Gateway de pagamento (Mercado Pago, Asaas, Stripe, Pagar.me...) e se haverá Pix.
- [ ] Política de privacidade/LGPD para selfies e dados biométricos (consentimento, tempo de retenção, descarte da selfie após a busca).
- [ ] Pacotes promocionais: regras (ex.: 5 fotos por R$X, todas as fotos do evento).
- [ ] Como e quando o fotógrafo recebe (repasse manual ou automático, prazo).
- [ ] Preço por foto: definido por evento, por fotógrafo ou global?
- [ ] Reembolsos/estornos e como afetam a comissão.
