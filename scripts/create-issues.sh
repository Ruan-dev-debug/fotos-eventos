#!/usr/bin/env bash
# Cria uma issue por etapa do roadmap. Requer GitHub CLI autenticado (gh auth login)
# e execução dentro do repositório já ligado ao GitHub.
set -euo pipefail

etapas=(
  "01 - Estrutura do projeto e banco de dados"
  "02 - Login e controle de usuários"
  "03 - Cadastro de eventos e fotógrafos"
  "04 - Upload e armazenamento de fotos"
  "05 - Inteligência artificial e reconhecimento facial"
  "06 - Site do cliente e galerias"
  "07 - Carrinho e pacotes promocionais"
  "08 - Integração de pagamentos"
  "09 - Download das fotos originais"
  "10 - Dashboard e relatórios financeiros"
)

for e in "${etapas[@]}"; do
  gh issue create --title "Etapa $e" --body "Ver docs/04-roadmap.md. Quebrar em tarefas menores antes de começar."
done
