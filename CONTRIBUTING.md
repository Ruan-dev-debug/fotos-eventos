# Como contribuir

## Fluxo de trabalho

1. Cada etapa do [roadmap](docs/04-roadmap.md) vira uma **issue**; tarefas menores saem dela.
2. Crie uma branch a partir da `main`: `feat/<etapa>-<descricao>`, `fix/<descricao>` ou `docs/<descricao>`.
3. Faça commits pequenos, em português ou inglês, seguindo [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`).
4. Abra um **Pull Request** para a `main` e peça revisão de pelo menos uma pessoa.
5. Não faça push direto na `main`.

## Regras

- Nunca commitar `.env`, chaves de API ou credenciais (use `.env.example`).
- Valores monetários sempre em centavos (inteiros).
- Fotos originais nunca são expostas por URL pública.
- Mudanças de stack ou de regra de negócio: abrir issue e registrar em `docs/`.
