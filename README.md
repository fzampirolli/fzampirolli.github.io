# fzampirolli.github.io

Página pessoal de Francisco de Assis Zampirolli (UFABC), em português e inglês. É um site estático, sem Jekyll (`.nojekyll`).

- `index.html`: página única, bilíngue (classes `.pt` / `.en`), com tema claro e escuro.
- `assets/js/pubs.js`: lista de publicações gerada a partir do OpenAlex (ORCID 0000-0002-7707-1793). Pode ser editada à mão.
- `publications/2025-intelligent-feedback/`: página do artigo da CAE 2026, com meta tags para o Google Scholar e o PDF em `files/` (CC BY 4.0).

Para ver localmente: `python3 -m http.server` e abrir http://localhost:8000.

## Atualizar os dados

```bash
./scripts/atualizar.sh        # usa o RTF mais recente do Lattes em ~/Downloads (ou a API, se não houver)
./scripts/atualizar.sh --api  # força a API pública do Lattes
./scripts/atualizar.sh -s     # publica sem perguntar
```

Lê Lattes (prêmios, orientações, bancas, softwares, total de publicações), SIGAA (turmas),
OpenAlex (lista de publicações), Google Scholar (citações, h-index) e a rede de coautoria
calculada pelo VCAD (vision.ufabc.edu.br). Reescreve só os blocos `<!--AUTO:...-->` do
`index.html`, `assets/js/pubs.js` e `assets/js/rede.js`; mostra o diff e pergunta antes do push.
Dados pessoais do RTF (endereço, telefones, nascimento) nunca são lidos para a página.
