# fzampirolli.github.io

Página pessoal de Francisco de Assis Zampirolli (UFABC), em português e inglês. É um site estático, sem Jekyll (`.nojekyll`).

- `index.html`: página única, bilíngue (classes `.pt` / `.en`), com tema claro e escuro.
- `assets/js/pubs.js`: lista de publicações gerada a partir do Lattes (periódicos, anais completos, livros e capítulos).
- `assets/js/rede.js`: rede de coautoria calculada a partir das publicações do Lattes.
- `publications/2025-intelligent-feedback/`: página do artigo da CAE 2026, com meta tags para o Google Scholar e o PDF em `files/` (CC BY 4.0).
- `publications/<slug>/`: demais páginas por publicação (livro MCTest 2023, FIE 2021, RBIC 2016, WEI 2005), geradas por
  `python3 scripts/paginas_artigos.py` (meta tags Highwire para o Scholar, JSON-LD, sitemap). Para incluir outra: PDF em
  `files/`, um item em `PUBS` no script e o DOI ou título em `PAGINAS` (`assets/js/site.js`).

Para ver localmente: `python3 -m http.server` e abrir http://localhost:8000.

## Atualizar os dados

```bash
./scripts/atualizar.sh        # usa o RTF mais recente do Lattes em ~/Downloads (ou a API, se não houver)
./scripts/atualizar.sh --api  # força a API pública do Lattes
./scripts/atualizar.sh -s     # publica sem perguntar
```

Lê Lattes (prêmios, orientações, bancas, softwares, publicações e rede de coautoria),
SIGAA (turmas) e Google Scholar (citações, h-index). Publicações e rede vêm sempre da API
pública do Lattes, que mostra a última versão enviada ao CNPq (o RTF não traz coautores nem DOI).
A rede usa a mesma lógica do vcad-site (`scripts/lattes_rede.py`) e precisa do `networkx`. Reescreve só os blocos `<!--AUTO:...-->` do
`index.html`, `assets/js/pubs.js` e `assets/js/rede.js`; mostra o diff e pergunta antes do push.
Toda segunda-feira o GitHub Actions (`.github/workflows/atualizar.yml`) roda o mesmo
`gerar.py` pela API e publica se algo mudou. Prêmios e orientações só são trocados quando o
Lattes enviado ao CNPq é mais novo que o usado no site (comentário `<!-- lattes: ... -->` no
`index.html`; com RTF vale a data do arquivo). Para rodar na hora: aba Actions → Run workflow.
Citações e h-index do Google Scholar: o Google bloqueia o GitHub, então um timer semanal neste
PC roda `scripts/scholar.sh` (instalar: `./scripts/scholar-timer.sh`; remover: `--remover`;
log: `journalctl --user -u fz-scholar.service`). Se uma fonte quebrar, o workflow termina com
erro (`gerar.py --estrito`) e o GitHub avisa por e-mail.
Dados pessoais do RTF (endereço, telefones, nascimento) nunca são lidos para a página.

## Ranking de ações (`invest/`)

Página pública https://fzampirolli.github.io/invest/ — versão estática do portal local de
investimentos, **sem nenhum dado pessoal**: ranking de ações da B3 por perfil (Conservador,
Dividendos, Graham, Buffett ou pesos próprios), ranking pelo histórico de dividendos e sugestão
de carteira para um valor, exportável em `.xlsx` (gerado no navegador, sem bibliotecas).
`invest/acao.html?t=PETR4` mostra o gráfico de preços (6M a Máx) com dividendos, preço justo de
Graham, médias móveis, Bollinger, IFR e leitura técnica, como no portal local. Siglas e termos têm
explicação ao passar o mouse.
O cálculo roda no navegador; perfil, pesos, filtros e favoritas ficam no `localStorage`.
`scripts/invest_dados.py` gera `invest/dados.json` (Fundamentus + Yahoo) e `invest/hist/*.json`
(preços e dividendos das ações com liquidez ≥ R$ 0,5 mi/dia), e o workflow
`.github/workflows/invest.yml` o atualiza de segunda a sexta às 19h30.

## invest/ (ranking público de ações)

`invest/` é a versão **pública** do ranking de ações, gerada por `scripts/invest_dados.py` no GitHub Actions
(`.github/workflows/invest.yml`) só com dados públicos de mercado. O portal **local** com os investimentos pessoais
é outro projeto (`~/VSCode/investimentos`, privado) e nada dele vem para cá. Depois de alterar um `.js`/`.css` de
`invest/`, rode `python3 scripts/invest_versoes.py` para o navegador não usar a versão antiga em cache.

## Google Search Console

`googlebaf0acc4f635a344.html` (na raiz) verifica o site no Search Console. Não apagar.
