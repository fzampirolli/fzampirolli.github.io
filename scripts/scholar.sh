#!/usr/bin/env bash
# Atualiza citações e h-index do Google Scholar no site e publica (commit + push).
#
# Roda neste PC, toda semana, por um timer do systemd do usuário (scripts/scholar-timer.sh instala):
# o Google bloqueia o GitHub Actions, mas não um computador comum. O resto dos dados
# (Lattes, SIGAA, publicações, rede) é atualizado pelo GitHub Actions.
#
# Uso manual: ./scripts/scholar.sh
# Log do timer: journalctl --user -u fz-scholar.service
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain -- index.html)" ]; then
  echo "index.html tem alterações locais não publicadas: pulando para não misturar com elas."
  exit 0
fi

git pull -q --ff-only
python3 scripts/gerar.py --so-scholar

if git diff --quiet -- index.html; then
  exit 0
fi
git add index.html
git commit -q -m "Citações do Google Scholar ($(date +%d/%m/%Y))"
git push -q
echo "Publicado: https://fzampirolli.github.io/"
