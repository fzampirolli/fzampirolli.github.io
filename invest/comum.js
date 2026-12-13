/* Ranking de ações da B3 — código comum às páginas (critérios, cálculo do ranking, formatação, dicas).
   Mesma lógica do portal local (invest/ranking.py e invest/dividendos.py), rodando no navegador.
   Preferências e favoritas ficam no localStorage; nada é enviado a servidor algum. */
"use strict";

// ------------------------------------------------------------------ critérios e perfis
// chave, rótulo, campo, maior_é_melhor, formato, explicação
const CRITERIOS = [
  ["dy", "Dividend Yield", "dy", true, "pct", "Dividendos dos últimos 12 meses ÷ preço. Ex.: 8% = R$ 8 por ano para cada R$ 100. Limitado a 15% na nota para não premiar pagamentos extraordinários."],
  ["roe", "ROE", "roe", true, "pct", "Retorno sobre o Patrimônio: lucro ÷ patrimônio. Quão bem a empresa remunera o dinheiro dos sócios. Acima de 15% é bom."],
  ["roic", "ROIC", "roic", true, "pct", "Retorno sobre o capital investido (sócios + dívida). Mede a qualidade do negócio. Não se aplica a bancos."],
  ["mrg_liq", "Margem líquida", "mrg_liq", true, "pct", "De cada R$ 100 vendidos, quanto vira lucro. Margens altas e estáveis indicam vantagem competitiva."],
  ["pl", "P/L (barato)", "pl", false, "num", "Preço ÷ Lucro por ação: quantos anos de lucro atual pagariam a ação. Menor = mais barata (muito baixo pode indicar problema)."],
  ["pvp", "P/VP (barato)", "pvp", false, "num", "Preço ÷ Valor Patrimonial. Abaixo de 1 = negociada por menos que o patrimônio contábil."],
  ["divida", "Baixa dívida", "div_pl", false, "num", "Dívida líquida ÷ Patrimônio. Quanto menor, mais segura em crises e juros altos. Negativo = mais caixa que dívida."],
  ["tamanho", "Valor de mercado", "valor_mercado", true, "bi", "Tamanho da empresa (preço × total de ações). Empresas grandes costumam ser mais estáveis."],
  ["liquidez", "Liquidez", "liquidez", true, "bi", "Volume médio negociado por dia (2 meses). Alta liquidez = fácil comprar/vender sem distorcer o preço."],
  ["crescimento", "Crescimento", "cresc_rec", true, "pct", "Crescimento da receita nos últimos 5 anos. Empresas que crescem tendem a aumentar dividendos no futuro."],
];
const CRIT = Object.fromEntries(CRITERIOS.map(c => [c[0], c]));

const PERFIS = {
  conservador: { nome: "Conservador (recomendado p/ começar)", desc: "Prioriza segurança: empresas grandes, pouco endividadas, lucrativas e que pagam bons dividendos.",
    pesos: { dy: 20, roe: 15, roic: 5, mrg_liq: 10, pl: 5, pvp: 5, divida: 15, tamanho: 15, liquidez: 5, crescimento: 5 } },
  dividendos: { nome: "Dividendos (renda passiva)", desc: "Estratégia 'Barsi': empresas perenes que distribuem muito lucro. Bom para quem quer renda no futuro.",
    pesos: { dy: 40, roe: 15, roic: 0, mrg_liq: 10, pl: 5, pvp: 5, divida: 10, tamanho: 10, liquidez: 0, crescimento: 5 } },
  valor: { nome: "Valor (Graham)", desc: "Estratégia de Benjamin Graham: comprar boas empresas quando estão baratas (P/L e P/VP baixos).",
    pesos: { dy: 10, roe: 10, roic: 5, mrg_liq: 5, pl: 25, pvp: 25, divida: 10, tamanho: 5, liquidez: 5, crescimento: 0 } },
  qualidade: { nome: "Qualidade (Buffett)", desc: "Negócios excelentes: alta rentabilidade (ROE/ROIC), boas margens e crescimento, mesmo pagando um pouco mais caro.",
    pesos: { dy: 5, roe: 20, roic: 20, mrg_liq: 15, pl: 5, pvp: 0, divida: 10, tamanho: 5, liquidez: 5, crescimento: 15 } },
};

const FILTROS_PADRAO = { liq_min: 2e6, vm_min: 5e9, div_max: 1.5, dy_max: 0.25, cresc_min: -0.05 };
const SETORES_REGULADOS = new Set(["Energia Elétrica", "Água e Saneamento", "Gás", "Telecomunicações"]);

const CRIT_DIV = [
  ["anos_seguidos", "Anos seguidos pagando", 25, "Quantos anos completos seguidos, até o ano passado, a empresa pagou dividendos. Mostra se ela paga mesmo em crises."],
  ["dy_medio", "DY médio 5 anos", 30, "Média do dividend yield dos últimos 5 anos completos (dividendo do ano ÷ preço médio do ano)."],
  ["cresc_div", "Crescimento do dividendo", 15, "Quanto o dividendo por ação cresceu ao ano (média dos 2 últimos anos × de 4 anos antes)."],
  ["regularidade", "Regularidade", 20, "0 a 100%: quanto o dividendo anual varia nos últimos 5 anos (100% = sempre o mesmo valor)."],
  ["dy_atual", "DY atual", 10, "Dividend yield dos últimos 12 meses. Peso baixo de propósito: um ano isolado pode enganar."],
];

// Explicação de cada sigla/termo, mostrada ao passar o mouse (data-dica)
const DICAS = {
  "#": "Posição no ranking pela nota. Clique em qualquer cabeçalho para reordenar a tabela.",
  "Ação": "Código na B3 e setor. Final 3 = ON (ação ordinária, com direito a voto), 4 = PN (preferencial: prioridade nos dividendos, sem voto), 11 = Unit (pacote de ações ON e PN). Clique no código para ver o gráfico e os indicadores.",
  "Setor": "Setor de atuação da empresa, segundo o Fundamentus. Diversificar entre setores reduz o risco de um problema afetar toda a carteira.",
  "Nota": "Nota de 0 a 100: média ponderada dos percentis da ação em cada critério do perfil escolhido, comparando só com as ações aprovadas nos filtros de segurança. 100 = melhor do grupo.",
  "Nota div.": "Nota de 0 a 100 pelo histórico de dividendos: anos seguidos pagando (25%), DY médio de 5 anos (30%), crescimento do dividendo (15%), regularidade (20%) e DY atual (10%), com −5 pontos por corte forte.",
  "Nota geral": "Nota da ação no ranking pelos indicadores atuais (perfil escolhido), para comparar com a nota de dividendos.",
  "Cotação": "Preço da ação no fechamento do último pregão (Fundamentus, atualizado 1×/dia útil).",
  "DY": "Dividend Yield: dividendos pagos nos últimos 12 meses ÷ preço da ação. Ex.: 8% = R$ 8 por ano para cada R$ 100 investidos.",
  "DY atual": "Dividend Yield dos últimos 12 meses (Fundamentus). Um ano isolado pode enganar: compare com o DY médio de 5 anos.",
  "P/L": "Preço ÷ Lucro por ação: quantos anos de lucro atual pagariam o preço da ação. Menor = mais barata (muito baixo pode indicar problema).",
  "P/VP": "Preço ÷ Valor Patrimonial por ação. Abaixo de 1 = a ação custa menos que o patrimônio contábil da empresa.",
  "Margem Graham": "Preço justo de Graham ÷ preço atual − 1, com preço justo = √(22,5 × LPA × VPA). Positivo (verde) = preço abaixo do valor estimado. Vazio quando há prejuízo ou patrimônio negativo. Penaliza empresas de ROE alto.",
  "Margem Bazin": "Preço-teto de Bazin ÷ preço atual − 1, com teto = dividendo anual ÷ 6%. Positivo (verde) = a ação rende mais de 6% ao ano em dividendos ao preço atual. Um dividendo extraordinário pode inflar o resultado.",
  "Graham": "Preço justo de Graham = √(22,5 × LPA × VPA). Benjamin Graham aceitava pagar até 15× o lucro e 1,5× o patrimônio (15 × 1,5 = 22,5). Serve para empresas estáveis, não para as de alto crescimento.",
  "Bazin": "Preço-teto de Bazin = dividendo anual por ação ÷ 6%. Décio Bazin só comprava ações que pagassem pelo menos 6% ao ano em dividendos.",
  "ROE": "Return on Equity (retorno sobre o patrimônio): lucro ÷ patrimônio dos sócios. Mostra quão bem a empresa remunera o dinheiro dos acionistas. Acima de 15% é bom.",
  "ROIC": "Return on Invested Capital (retorno sobre o capital investido): lucro operacional ÷ (capital dos sócios + dívida). Mede a qualidade do negócio. Não se aplica a bancos.",
  "Dív/PL": "Dívida líquida ÷ Patrimônio líquido. Quanto menor, mais segura em crises e juros altos. Negativo = a empresa tem mais caixa que dívida. Não se aplica a bancos.",
  "Tamanho": "Valor de mercado = preço × número total de ações. Empresas grandes costumam ser mais estáveis e acompanhadas por mais analistas.",
  "Destaques": "Pontos fortes (verde, +) e fracos (vermelho, −) da ação em relação às demais aprovadas, considerando os pesos do perfil. Passe o mouse em cada etiqueta para os detalhes.",
  "Anos seguidos": "Quantos anos completos seguidos, até o ano passado, a empresa pagou dividendos. Mostra se ela paga mesmo em crises (2020, por exemplo).",
  "DY médio 5a": "Média do dividend yield dos últimos 5 anos completos (dividendo do ano ÷ preço médio do ano). Mais confiável que o DY de um único ano.",
  "Cresc. div.": "Quanto o dividendo por ação cresceu ao ano (média dos 2 últimos anos × média de 4 anos antes). Dividendo crescente = renda que acompanha a inflação.",
  "Regularidade": "0 a 100%: quanto o dividendo anual varia nos últimos 5 anos (100% = sempre o mesmo valor). Empresas regulares permitem planejar a renda.",
  "Cortes": "Quantas vezes, nos últimos 5 anos, o dividendo anual caiu mais de 30% em relação ao ano anterior. Cada corte tira 5 pontos da nota.",
  "Dividendo por ação (10 anos)": "Barras com o dividendo por ação de cada ano completo (verde) ou zero (vermelho). Passe o mouse para ver os valores.",
  "Quantidade": "Número de ações a comprar. Ações inteiras: abaixo de 100 (lote padrão), use o mercado fracionário (código com F no final, ex.: PETR4F).",
  "Valor": "Quantidade × cotação: quanto vai custar a compra, sem corretagem e emolumentos.",
  "% da carteira": "Peso da ação no total investido. O ideal é nenhuma ação passar de ~15% e nenhum setor de ~30%.",
  "Dividendos/ano (estim.)": "Quantidade × dividendo por ação dos últimos 12 meses. Estimativa: os dividendos futuros podem ser maiores ou menores.",
  "Liquidez": "Volume médio negociado por dia nos últimos 2 meses. Alta liquidez = fácil comprar e vender sem mexer no preço.",
  "Valor de mercado": "Preço × número total de ações: quanto a bolsa diz que a empresa vale.",
  "Dívida líq./Patrimônio": "Dívida líquida (dívidas − caixa) ÷ Patrimônio líquido. Acima de 1,5 a empresa fica vulnerável a juros altos.",
  "LPA": "Lucro por ação: lucro líquido dos últimos 12 meses ÷ número de ações.",
  "VPA": "Valor patrimonial por ação: patrimônio líquido ÷ número de ações.",
  "JCP": "Juros sobre Capital Próprio: forma de distribuir lucro parecida com o dividendo, mas com 15% de imposto retido na fonte.",
};

// ------------------------------------------------------------------ estado gravado
const CHAVE = "invest-b3-v1";
const PADRAO = { perfil: "conservador", pesos: { ...PERFIS.conservador.pesos }, filtros: { ...FILTROS_PADRAO },
  aba: "geral", setor: "", busca: "", favoritas: [], valor: 10000, n: 8, modo: "igual", base: "geral", porSetor: true, ord: null };
let E = carregar();
function carregar() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) || "{}");
    return { ...PADRAO, ...s, pesos: { ...PADRAO.pesos, ...(s.pesos || {}) }, filtros: { ...FILTROS_PADRAO, ...(s.filtros || {}) } };
  } catch { return structuredClone(PADRAO); }
}
function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify(E)); } catch { /* modo privado */ } }

// ------------------------------------------------------------------ formatação
const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const F = {
  pct: v => v == null ? "—" : nf(1).format(v * 100) + "%",
  num: (v, d = 2) => v == null ? "—" : nf(d).format(v),
  brl: v => v == null ? "—" : "R$ " + nf(2).format(v),
  bi: v => v == null ? "—" : (Math.abs(v) >= 1e9 ? nf(1).format(v / 1e9) + " bi" : nf(0).format(v / 1e6) + " mi"),
};
const fmtCrit = (k, v) => v == null ? "—" : (CRIT[k][4] === "pct" ? F.pct(v) : CRIT[k][4] === "bi" ? F.bi(v) : F.num(v));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ok = v => v != null && Number.isFinite(v);
const $ = s => document.querySelector(s);

// ------------------------------------------------------------------ cálculo
function enriquecer(a) {
  a = { ...a };
  a.setor = a.setor || "—";
  a.financeira = [a.mrg_ebit, a.roic, a.liq_corr].every(v => v == null || v === 0);
  const { pl, pvp, cotacao: p } = a;
  a.valor_mercado = ok(a.patrimonio) && ok(pvp) && pvp > 0 ? a.patrimonio * pvp : null;
  const lpa = ok(pl) && pl > 0 && p ? p / pl : null;
  const vpa = ok(pvp) && pvp > 0 && p ? p / pvp : null;
  a.graham = lpa && vpa ? Math.sqrt(22.5 * lpa * vpa) : null;
  const dpa = (a.dy || 0) * (p || 0);
  a.dpa = dpa || null;
  a.bazin = dpa ? dpa / 0.06 : null;
  a.margem_graham = a.graham && p ? a.graham / p - 1 : null;
  a.margem_bazin = a.bazin && p ? a.bazin / p - 1 : null;
  if (a.financeira) a.roic = a.mrg_liq = a.div_pl = null;
  return a;
}

function filtrar(acoes, f) {
  let aprov = [];
  for (const a of acoes) {
    const lim = SETORES_REGULADOS.has(a.setor) ? f.div_max + 1 : f.div_max;
    if ((a.liquidez || 0) < f.liq_min) continue;
    if ((a.valor_mercado || 0) < f.vm_min) continue;
    if (!((a.pl || 0) > 0 && (a.roe || 0) > 0)) continue;
    if (ok(a.div_pl) && a.div_pl > lim) continue;
    if ((a.dy || 0) > f.dy_max) continue;
    if (ok(a.cresc_rec) && a.cresc_rec < f.cresc_min) continue;
    aprov.push(a);
  }
  const melhor = {};
  for (const a of aprov) {
    const r = a.ticker.slice(0, 4);
    if (!melhor[r] || (a.liquidez || 0) > (melhor[r].liquidez || 0)) melhor[r] = a;
  }
  return Object.values(melhor);
}

function percentis(vals, maiorMelhor) {
  const idx = vals.map((v, i) => [v, i]).filter(([v]) => ok(v));
  idx.sort((x, y) => maiorMelhor ? y[0] - x[0] : x[0] - y[0]);
  const out = vals.map(() => null), n = idx.length;
  idx.forEach(([, i], pos) => { out[i] = n > 1 ? 1 - pos / (n - 1) : 1; });
  return out;
}

function pontuar(acoes, pesos) {
  acoes = acoes.map(a => ({ ...a, notas: {} }));
  for (const [k, , campo, maior] of CRITERIOS) {
    let vals = acoes.map(a => a[campo]);
    if (k === "dy") vals = vals.map(v => ok(v) ? Math.min(v, 0.15) : v);
    if (k === "pl" || k === "pvp") vals = vals.map(v => ok(v) && v > 0 ? v : null);
    percentis(vals, maior).forEach((p, i) => { acoes[i].notas[k] = p; });
  }
  for (const a of acoes) {
    let soma = 0, tot = 0;
    for (const [k, w] of Object.entries(pesos)) {
      const p = a.notas[k];
      if (w && p != null) { soma += w * p; tot += w; }
    }
    a.nota = tot ? Math.round(1000 * soma / tot) / 10 : 0;
    const cand = Object.keys(pesos).filter(k => pesos[k] && a.notas[k] != null).map(k => [a.notas[k], k]).sort((x, y) => y[0] - x[0]);
    a.fortes = cand.slice(0, 3).filter(([p]) => p >= 0.6).map(([, k]) => k);
    a.fracos = cand.slice().reverse().slice(0, 2).filter(([p]) => p <= 0.3).map(([, k]) => k);
  }
  acoes.sort((x, y) => y.nota - x.nota);
  acoes.forEach((a, i) => { a.posicao = i + 1; });
  return acoes;
}

function rankingDividendos(aprovadas) {
  const lista = aprovadas.filter(a => a.div).map(a => ({ ...a, ...a.div, dy_atual: a.dy, notas_div: {} }));
  for (const [k, , , ] of CRIT_DIV) {
    let vals = lista.map(x => x[k]);
    if (k === "dy_atual") vals = vals.map(v => ok(v) ? Math.min(v, 0.15) : v);
    percentis(vals, true).forEach((p, i) => { lista[i].notas_div[k] = p; });
  }
  for (const x of lista) {
    let soma = 0, tot = 0;
    for (const [k, , w] of CRIT_DIV) { const p = x.notas_div[k]; if (p != null) { soma += w * p; tot += w; } }
    x.nota_div = Math.round(10 * Math.max(0, (tot ? 100 * soma / tot : 0) - 5 * (x.cortes || 0))) / 10;
  }
  lista.sort((x, y) => y.nota_div - x.nota_div);
  lista.forEach((x, i) => { x.posicao_div = i + 1; });
  return lista;
}


// ------------------------------------------------------------------ dicas ao passar o mouse (data-dica)
/* ---------- Dicas (tooltip) ---------- */
const dica = document.body.appendChild(Object.assign(document.createElement("div"), { id: "dica", hidden: true, role: "tooltip" }));
function mostraDica(html, x, y) {
  dica.innerHTML = html;
  dica.hidden = false;
  const r = dica.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  dica.style.left = left + "px";
  dica.style.top = top + "px";
}
const escondeDica = () => { dica.hidden = true; };
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-dica]");
  if (!el) return;
  const t = document.createElement("div");
  t.textContent = el.dataset.dica;
  mostraDica(t.innerHTML, e.clientX, e.clientY);
});
document.addEventListener("mousemove", (e) => {
  if (!dica.hidden && e.target.closest("[data-dica]")) mostraDica(dica.innerHTML, e.clientX, e.clientY);
});
document.addEventListener("mouseout", (e) => { if (e.target.closest("[data-dica]")) escondeDica(); });
// Liga as explicações: [data-termo="ROE"] e cabeçalhos <th> cujo texto é um termo de DICAS
function ajudarTermos(raiz = document) {
  raiz.querySelectorAll("[data-termo], th:not([data-dica])").forEach(el => {
    const d = DICAS[el.dataset.termo || el.textContent.trim()];
    if (d && !el.dataset.dica) { el.dataset.dica = d; el.tabIndex = 0; }
  });
}
ajudarTermos();
// teclado: Tab até o elemento também mostra a dica
document.addEventListener("focusin", (e) => {
  const el = e.target.closest("[data-dica]");
  if (!el) return;
  const r = el.getBoundingClientRect(), t = document.createElement("div");
  t.textContent = el.dataset.dica;
  mostraDica(t.innerHTML, r.left, r.bottom);
});
document.addEventListener("focusout", (e) => { if (e.target.closest("[data-dica]")) escondeDica(); });


