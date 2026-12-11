#!/usr/bin/env bash
# Atualiza https://fzampirolli.github.io/ com dados do Lattes, SIGAA, OpenAlex e Google Scholar.
#
# Uso:  ./scripts/atualizar.sh            (procura o RTF mais recente do Lattes em ~/Downloads;
#                                           sem RTF, usa a API pública do Lattes)
#       ./scripts/atualizar.sh cv.rtf     (usa este RTF)
#       ./scripts/atualizar.sh --api      (ignora RTF e usa a API do Lattes)
#       ./scripts/atualizar.sh -s         (publica sem perguntar)
#
# Mostra o que mudou e pergunta antes de fazer commit e push.
set -euo pipefail
cd "$(dirname "$0")/.."

SIM=0; RTF=""; API=0
for a in "$@"; do
  case "$a" in
    -s|--sim) SIM=1 ;;
    --api) API=1 ;;
    *.rtf) RTF="$a" ;;
    *) echo "opção desconhecida: $a"; exit 2 ;;
  esac
done
if [ -z "$RTF" ] && [ "$API" = 0 ]; then
  RTF="$(ls -t "$HOME"/Downloads/cv_4127260763254001*.rtf 2>/dev/null | head -1 || true)"
fi

git pull -q --ff-only
if [ -n "$RTF" ]; then
  echo "== Lattes: usando $RTF"
  python3 scripts/gerar.py --rtf "$RTF"
else
  echo "== Lattes: usando a API pública (só o que já foi enviado ao CNPq)"
  python3 scripts/gerar.py
fi

if git diff --quiet -- index.html assets/js/pubs.js assets/js/rede.js; then
  echo "== Nada mudou. Site já está em dia."; exit 0
fi
echo; git --no-pager diff --stat -- index.html assets/js/pubs.js assets/js/rede.js
echo "Para ver no navegador antes: python3 -m http.server 8000  →  http://localhost:8000"
if [ "$SIM" = 0 ]; then
  read -r -p "Publicar no GitHub Pages? [s/N] " r
  [[ "$r" =~ ^[sS] ]] || { echo "Não publicado. Para desfazer: git checkout -- index.html assets/js/pubs.js assets/js/rede.js"; exit 0; }
fi
git add index.html assets/js/pubs.js assets/js/rede.js
git commit -q -m "Atualização automática ($(date +%d/%m/%Y)): Lattes, SIGAA, OpenAlex e Scholar"
git push -q
echo "== Publicado. Em ~1 minuto: https://fzampirolli.github.io/"
