# Fluxo geral de funcionamento

```mermaid
flowchart TD
    A[1. Admin cria evento e vincula fotógrafos] --> B[2. Admin/fotógrafo envia fotos]
    B --> C[3. IA: detecta rostos, indexa e gera prévias com marca d'água]
    C --> D[4. Evento disponível no site]
    D --> E[5. Cliente escolhe o evento e tira selfie]
    E --> F[Sistema encontra as fotos do cliente]
    F --> G[6. Cliente seleciona fotos, carrinho e pagamento]
    G --> H[7. Gateway confirma a transação via webhook]
    H --> I[8. Download das originais liberado]
    H --> J[9. Dashboard: venda, comissão 20% e faturamento do fotógrafo]
```

## Etapas

1. **Cadastro do evento** – administrador cria o evento e vincula fotógrafos.
2. **Envio das fotografias** – administrador ou fotógrafo envia as imagens.
3. **Processamento por IA** – identifica rostos, indexa e gera prévias com marca d'água.
4. **Evento disponível no site** – cliente acessa e seleciona o evento.
5. **Reconhecimento facial** – cliente tira uma selfie e encontra suas fotografias.
6. **Seleção e compra** – cliente seleciona fotos, adiciona ao carrinho e paga.
7. **Pagamento confirmado** – gateway confirma a transação.
8. **Download liberado** – cliente recebe as originais em alta qualidade.
9. **Dashboard atualizado** – venda, comissão de 20% e faturamento do fotógrafo registrados.

## Ambientes

| Ambiente | Responsabilidade |
| -------- | ---------------- |
| Site do cliente | Escolher evento, reconhecimento facial, galeria, compra e download |
| Painel administrativo | Eventos, fotógrafos, vendas, comissões e relatórios |
| Painel do fotógrafo | Enviar fotos, acompanhar vendas e consultar ganhos |
| Motor de IA | Processar imagens, identificar rostos e localizar fotografias |
