"""Carimba a versão dos .js/.css nas páginas de invest/ (ex.: app.js?v=1a2b3c4d).

Sem isso o navegador pode juntar uma página nova com um script antigo guardado em cache
(o GitHub Pages manda guardar por 10 min) e a página quebra. A versão é o hash do conteúdo,
então só muda quando o arquivo muda. Rode depois de alterar qualquer .js/.css de invest/:

    python3 scripts/invest_versoes.py
"""
import hashlib
import re
from pathlib import Path

PASTA = Path(__file__).resolve().parent.parent / "invest"
REF = re.compile(r'((?:src|href)=")([\w-]+\.(?:js|css))(?:\?v=\w+)?(")')


def versao(nome):
    return hashlib.sha256((PASTA / nome).read_bytes()).hexdigest()[:8]


def main():
    for pagina in sorted(PASTA.glob("*.html")):
        texto = pagina.read_text()
        novo = REF.sub(lambda m: f"{m[1]}{m[2]}?v={versao(m[2])}{m[3]}"
                       if (PASTA / m[2]).exists() else m[0], texto)
        if novo != texto:
            pagina.write_text(novo)
            print(f"[ok] {pagina.name}: versões atualizadas")


if __name__ == "__main__":
    main()
