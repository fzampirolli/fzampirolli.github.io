/* Ranking de ações da B3 — versão pública e estática.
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

// ------------------------------------------------------------------ dados e recálculo
let DADOS = null, TODAS = [], GERAL = [], DIV = [], SUG = [];
const PORT = {};  // ticker → objeto completo (para o detalhe)

function recalcular() {
  GERAL = pontuar(filtrar(TODAS, E.filtros), E.pesos);
  DIV = rankingDividendos(GERAL);
  for (const k in PORT) delete PORT[k];
  for (const a of TODAS) PORT[a.ticker] = a;
  for (const a of GERAL) PORT[a.ticker] = a;
  for (const x of DIV) Object.assign(PORT[x.ticker], { nota_div: x.nota_div, posicao_div: x.posicao_div, notas_div: x.notas_div });
  desenharPerfis(); desenharTabela(); desenharSugestao(); gravar();
}

// ------------------------------------------------------------------ tela: perfis e pesos
function desenharPerfis() {
  const el = $("#perfis");
  el.innerHTML = Object.entries(PERFIS).map(([k, p]) =>
    `<button type="button" class="perfil ${E.perfil === k ? "ativo" : ""}" data-perfil="${k}"><b>${esc(p.nome)}</b><span>${esc(p.desc)}</span></button>`).join("")
    + (E.perfil === "personalizado" ? `<button type="button" class="perfil ativo"><b>Personalizado</b><span>Pesos ajustados por você (abaixo).</span></button>` : "");
  for (const [k] of CRITERIOS) {
    const r = $("#w_" + k);
    if (r && +r.value !== E.pesos[k]) r.value = E.pesos[k];
    const o = $("#o_" + k); if (o) o.textContent = E.pesos[k];
  }
  $("#f-liq").value = E.filtros.liq_min / 1e6;
  $("#f-vm").value = E.filtros.vm_min / 1e9;
  $("#f-div").value = E.filtros.div_max;
}

function montarControles() {
  $("#pesos").innerHTML = CRITERIOS.map(([k, rot, , , , desc]) =>
    `<label class="peso" title="${esc(desc)}"><span>${esc(rot)} <output id="o_${k}"></output></span>
     <input type="range" min="0" max="50" step="5" id="w_${k}" data-peso="${k}"></label>`).join("");
  $("#perfis").addEventListener("click", ev => {
    const b = ev.target.closest("[data-perfil]"); if (!b) return;
    E.perfil = b.dataset.perfil; E.pesos = { ...PERFIS[E.perfil].pesos }; recalcular();
  });
  $("#pesos").addEventListener("input", ev => {
    const k = ev.target.dataset.peso; if (!k) return;
    E.pesos[k] = +ev.target.value; E.perfil = "personalizado"; recalcular();
  });
  const filtro = (id, campo, mult) => $(id).addEventListener("change", ev => {
    const v = parseFloat(ev.target.value);
    if (Number.isFinite(v) && v >= 0) { E.filtros[campo] = v * mult; recalcular(); }
  });
  filtro("#f-liq", "liq_min", 1e6); filtro("#f-vm", "vm_min", 1e9); filtro("#f-div", "div_max", 1);
  $("#btn-padrao").addEventListener("click", () => {
    E.filtros = { ...FILTROS_PADRAO }; E.perfil = "conservador"; E.pesos = { ...PERFIS.conservador.pesos }; recalcular();
  });
  if (E.perfil === "personalizado") $("#avancado").open = true;

  document.querySelectorAll("[data-aba]").forEach(b => b.addEventListener("click", () => { E.aba = b.dataset.aba; E.ord = null; desenharTabela(); gravar(); }));
  $("#busca").value = E.busca;
  $("#busca").addEventListener("input", ev => { E.busca = ev.target.value; desenharTabela(); gravar(); });
  $("#setor").addEventListener("change", ev => { E.setor = ev.target.value; desenharTabela(); gravar(); });

  const sug = (id, campo, conv) => { const el = $(id); el[el.type === "checkbox" ? "checked" : "value"] = E[campo];
    el.addEventListener("change", () => { E[campo] = conv(el); desenharSugestao(); gravar(); }); };
  sug("#s-valor", "valor", el => Math.max(0, +el.value || 0));
  sug("#s-n", "n", el => Math.min(30, Math.max(1, Math.round(+el.value) || 1)));
  sug("#s-modo", "modo", el => el.value);
  sug("#s-base", "base", el => el.value);
  sug("#s-setor", "porSetor", el => el.checked);

  $("#tab-ranking").addEventListener("click", ev => {
    const est = ev.target.closest("[data-fav]");
    if (est) { alternarFav(est.dataset.fav); return; }
    const tk = ev.target.closest("[data-tk]");
    if (tk) { mostrarDetalhe(tk.dataset.tk); return; }
    const th = ev.target.closest("th[data-col]");
    if (th) { const c = th.dataset.col; E.ord = E.ord && E.ord[0] === c ? [c, -E.ord[1]] : [c, th.dataset.tipo === "txt" ? 1 : -1]; desenharTabela(); gravar(); }
  });
  $("#tab-sugestao").addEventListener("click", ev => { const tk = ev.target.closest("[data-tk]"); if (tk) mostrarDetalhe(tk.dataset.tk); });
  $("#detalhe-fechar").addEventListener("click", () => $("#detalhe").close());
  $("#btn-xlsx").addEventListener("click", exportarXlsx);
  $("#btn-limpar").addEventListener("click", () => { localStorage.removeItem(CHAVE); location.reload(); });

  $("#glossario").innerHTML = CRITERIOS.map(c => `<dt>${esc(c[1])}</dt><dd>${esc(c[5])}</dd>`).join("")
    + `<dt>Margem Graham</dt><dd>Preço justo de Graham ÷ preço − 1, com preço justo = √(22,5 × LPA × VPA). Positivo = preço abaixo do valor estimado. Penaliza empresas de ROE alto.</dd>`
    + `<dt>Margem Bazin</dt><dd>Preço-teto de Bazin ÷ preço − 1, com teto = dividendo anual ÷ 6%. Positivo = rende mais de 6% ao ano em dividendos ao preço atual.</dd>`
    + `<dt>Nota (0–100)</dt><dd>Média ponderada dos percentis da ação em cada critério, comparando só com as ações aprovadas nos filtros. 100 = melhor do grupo.</dd>`
    + CRIT_DIV.map(c => `<dt>${esc(c[1])}</dt><dd>${esc(c[3])}</dd>`).join("");
}

function alternarFav(t) {
  const i = E.favoritas.indexOf(t);
  if (i >= 0) E.favoritas.splice(i, 1); else E.favoritas.push(t);
  gravar(); desenharTabela(); desenharSugestao();
}

// ------------------------------------------------------------------ tela: tabela
const COLS_GERAL = [
  ["posicao", "#", "num", "n"], ["ticker", "Ação", "txt"], ["nota", "Nota", "num"], ["cotacao", "Cotação", "num", "n"],
  ["dy", "DY", "num", "n"], ["pl", "P/L", "num", "n"], ["pvp", "P/VP", "num", "n"], ["margem_graham", "Margem Graham", "num", "n"],
  ["margem_bazin", "Margem Bazin", "num", "n"], ["roe", "ROE", "num", "n"], ["div_pl", "Dív/PL", "num", "n"],
  ["valor_mercado", "Tamanho", "num", "n"], ["_dest", "Destaques"], ["_fav", ""],
];
const COLS_DIV = [
  ["posicao_div", "#", "num", "n"], ["ticker", "Ação", "txt"], ["nota_div", "Nota div.", "num"], ["anos_seguidos", "Anos seguidos", "num", "n"],
  ["dy_medio", "DY médio 5a", "num", "n"], ["cresc_div", "Cresc. div.", "num", "n"], ["regularidade", "Regularidade", "num", "n"],
  ["dy_atual", "DY atual", "num", "n"], ["cortes", "Cortes", "num", "n"], ["_serie", "Dividendo por ação (10 anos)"], ["nota", "Nota geral", "num", "n"], ["_fav", ""],
];

function margem(v) { return `<td class="n ${v == null ? "" : v > 0 ? "pos" : "neg"}">${F.pct(v)}</td>`; }
function tag(a, k, forte) {
  const c = CRIT[k], p = a.notas[k];
  const comp = forte ? (p >= 0.995 ? "É a melhor das aprovadas neste critério." : `Melhor que ${Math.floor(p * 100)}% das aprovadas.`)
                     : (p <= 0.005 ? "É a pior das aprovadas neste critério." : `Fica atrás de ${Math.floor((1 - p) * 100)}% das aprovadas.`);
  return `<span class="tag ${forte ? "tag-good" : "tag-crit"}" title="${esc(`${c[1]}: ${fmtCrit(k, a[c[2]])}${c[3] ? "" : " (menor é melhor)"}. ${comp}`)}">${forte ? "+" : "−"} ${esc(c[1])}</span>`;
}
function barras(serie) {
  if (!serie || !serie.length) return "";
  const mx = Math.max(...serie.map(s => s[1])) || 1;
  return `<span class="barras" title="${esc(serie.map(s => `${s[0]}: R$ ${nf(2).format(s[1])}`).join(" · "))}">`
    + serie.map(s => `<i style="height:${Math.max(4, 100 * s[1] / mx)}%"${s[1] ? "" : ' class="zero"'}></i>`).join("") + "</span>";
}
const celTicker = a => `<td class="tick"><button type="button" class="link" data-tk="${esc(a.ticker)}">${esc(a.ticker)}</button><small>${esc(a.setor)}${a.financeira ? " · financeira" : ""}</small></td>`;
const celFav = a => { const on = E.favoritas.includes(a.ticker);
  return `<td><button type="button" class="estrela ${on ? "on" : ""}" data-fav="${esc(a.ticker)}" title="${on ? "Remover das favoritas" : "Marcar como favorita"}" aria-label="Favorita ${esc(a.ticker)}">${on ? "★" : "☆"}</button></td>`; };
const celNota = v => `<td><div class="nota"><div class="nota-barra"><i style="width:${v}%"></i></div><b>${nf(0).format(v)}</b></div></td>`;

function desenharTabela() {
  const div = E.aba === "div";
  document.querySelectorAll("[data-aba]").forEach(b => b.setAttribute("aria-selected", b.dataset.aba === E.aba));
  $("#exp-div").hidden = !div;
  // setores
  const sets = [...new Set(GERAL.map(a => a.setor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const sel = $("#setor");
  sel.innerHTML = `<option value="">Todos os setores</option>` + sets.map(s => `<option ${s === E.setor ? "selected" : ""}>${esc(s)}</option>`).join("");
  if (E.setor && !sets.includes(E.setor)) E.setor = "";

  const cols = div ? COLS_DIV : COLS_GERAL;
  let lista = (div ? DIV : GERAL).filter(a => (!E.setor || a.setor === E.setor)
    && (!E.busca || (a.ticker + " " + a.setor).toLowerCase().includes(E.busca.toLowerCase())));
  if (E.ord) {
    const [c, s] = E.ord;
    lista = lista.slice().sort((x, y) => {
      const a = x[c], b = y[c];
      if (a == null) return 1; if (b == null) return -1;
      return (typeof a === "string" ? a.localeCompare(b) : a - b) * s;
    });
  }
  $("#tab-ranking thead").innerHTML = "<tr>" + cols.map(([c, rot, tipo, cl]) =>
    `<th class="${cl || ""}" ${tipo ? `data-col="${c}" data-tipo="${tipo}"` : ""}>${esc(rot)}${E.ord && E.ord[0] === c ? (E.ord[1] > 0 ? " ▲" : " ▼") : ""}</th>`).join("") + "</tr>";

  $("#tab-ranking tbody").innerHTML = lista.length ? lista.map(a => div
    ? `<tr><td class="n pos-rank">${a.posicao_div}</td>${celTicker(a)}${celNota(a.nota_div)}<td class="n">${a.anos_seguidos}</td>
        <td class="n">${F.pct(a.dy_medio)}</td><td class="n">${F.pct(a.cresc_div)}</td><td class="n">${F.pct(a.regularidade)}</td>
        <td class="n">${F.pct(a.dy_atual)}</td><td class="n">${a.cortes ? `<span class="tag tag-crit">${a.cortes}</span>` : "0"}</td>
        <td>${barras(a.serie)}</td><td class="n">${nf(0).format(a.nota)}</td>${celFav(a)}</tr>`
    : `<tr><td class="n pos-rank">${a.posicao}</td>${celTicker(a)}${celNota(a.nota)}<td class="n">${F.brl(a.cotacao)}</td>
        <td class="n">${F.pct(a.dy)}</td><td class="n">${F.num(a.pl, 1)}</td><td class="n">${F.num(a.pvp)}</td>
        ${margem(a.margem_graham)}${margem(a.margem_bazin)}<td class="n">${F.pct(a.roe)}</td><td class="n">${F.num(a.div_pl)}</td>
        <td class="n">${F.bi(a.valor_mercado)}</td><td>${a.fortes.slice(0, 2).map(k => tag(a, k, true)).join("")}${a.fracos.slice(0, 1).map(k => tag(a, k, false)).join("")}</td>${celFav(a)}</tr>`).join("")
    : `<tr><td colspan="${cols.length}" class="vazio"><b>Nenhuma ação atende a esses filtros.</b> Tente afrouxar a liquidez mínima ou o valor de mercado.</td></tr>`;

  const nomePerfil = E.perfil === "personalizado" ? "Personalizado" : PERFIS[E.perfil].nome;
  $("#resumo").innerHTML = div
    ? `<b>${DIV.length}</b> ações aprovadas com histórico de dividendos.`
    : `Das <b>${TODAS.length}</b> ações da B3, <b>${GERAL.length}</b> passaram nos filtros de segurança. Perfil: <b>${esc(nomePerfil)}</b>. Clique no cabeçalho para ordenar e no código para detalhes.`;
}

// ------------------------------------------------------------------ sugestão de carteira
function sugerir() {
  let base = E.base === "div" ? DIV.map(x => ({ ...PORT[x.ticker], nota_base: x.nota_div }))
           : GERAL.map(a => ({ ...a, nota_base: a.nota }));
  if (E.base === "fav") base = base.filter(a => E.favoritas.includes(a.ticker));
  const esc_ = [], porSetor = {};
  for (const a of base) {
    if (esc_.length >= E.n) break;
    if (!a.cotacao) continue;
    if (E.porSetor && (porSetor[a.setor] || 0) >= 2) continue;
    porSetor[a.setor] = (porSetor[a.setor] || 0) + 1;
    esc_.push({ ...a });
  }
  if (!esc_.length) return [];
  const somaNotas = esc_.reduce((s, a) => s + (a.nota_base || 0), 0) || 1;
  for (const a of esc_) a.alvo = E.valor * (E.modo === "nota" ? (a.nota_base || 0) / somaNotas : 1 / esc_.length);
  for (const a of esc_) a.qtd = Math.floor(a.alvo / a.cotacao);
  // distribui a sobra: compra mais uma ação de quem está mais longe do alvo, enquanto couber
  let sobra = E.valor - esc_.reduce((s, a) => s + a.qtd * a.cotacao, 0);
  for (;;) {
    const cand = esc_.filter(a => a.cotacao <= sobra + 1e-9).sort((x, y) => (y.alvo - y.qtd * y.cotacao) - (x.alvo - x.qtd * x.cotacao))[0];
    if (!cand || cand.alvo - cand.qtd * cand.cotacao < cand.cotacao / 2) break;
    cand.qtd++; sobra -= cand.cotacao;
  }
  const total = esc_.reduce((s, a) => s + a.qtd * a.cotacao, 0);
  for (const a of esc_) { a.valor = a.qtd * a.cotacao; a.peso = total ? a.valor / total : 0; a.div_ano = a.qtd * (a.dpa || 0); }
  return esc_;
}

function desenharSugestao() {
  SUG = sugerir();
  const tot = SUG.reduce((s, a) => s + a.valor, 0), div = SUG.reduce((s, a) => s + a.div_ano, 0);
  $("#tab-sugestao tbody").innerHTML = SUG.length ? SUG.map(a => `<tr>
    <td class="tick"><button type="button" class="link" data-tk="${esc(a.ticker)}">${esc(a.ticker)}</button></td><td>${esc(a.setor)}</td>
    <td class="n">${nf(0).format(a.nota_base)}</td><td class="n">${F.brl(a.cotacao)}</td><td class="n"><b>${a.qtd}</b></td>
    <td class="n">${F.brl(a.valor)}</td><td class="n">${F.pct(a.peso)}</td><td class="n">${F.pct(a.dy)}</td><td class="n">${F.brl(a.div_ano)}</td>
    <td class="n">${F.brl(a.graham)}</td><td class="n">${F.brl(a.bazin)}</td></tr>`).join("")
    : `<tr><td colspan="11" class="vazio">${E.base === "fav" ? "Marque favoritas (☆) no ranking abaixo." : "Nenhuma ação disponível com esses filtros."}</td></tr>`;
  $("#tab-sugestao tfoot").innerHTML = SUG.length ? `<tr><td colspan="5"><b>Total</b> · sobra ${F.brl(E.valor - tot)}</td><td class="n"><b>${F.brl(tot)}</b></td><td class="n">100%</td>
    <td class="n">${F.pct(tot ? div / tot : null)}</td><td class="n"><b>${F.brl(div)}</b></td><td colspan="2"></td></tr>` : "";
  $("#sug-resumo").textContent = SUG.length ? `${SUG.length} ações · ${F.brl(tot)} · ~${F.brl(div / 12)}/mês em dividendos` : "";
}

// ------------------------------------------------------------------ detalhe
function mostrarDetalhe(t) {
  const a = PORT[t] || enriquecer(TODAS.find(x => x.ticker === t));
  const linha = (r, v) => `<tr><th>${esc(r)}</th><td class="n">${v}</td></tr>`;
  $("#detalhe-corpo").innerHTML = `<h2>${esc(a.ticker)} <small class="mini">${esc(a.setor)}</small></h2>
    <p>Nota geral <b>${a.nota != null ? nf(0).format(a.nota) : "—"}</b> (${a.posicao ? a.posicao + "º" : "—"})${a.nota_div != null ? ` · nota de dividendos <b>${nf(0).format(a.nota_div)}</b> (${a.posicao_div}º)` : ""}</p>
    <table class="det">${linha("Cotação", F.brl(a.cotacao))}${linha("Preço justo de Graham", F.brl(a.graham) + ` (${F.pct(a.margem_graham)})`)}
    ${linha("Preço-teto de Bazin", F.brl(a.bazin) + ` (${F.pct(a.margem_bazin)})`)}
    ${CRITERIOS.map(c => linha(c[1], fmtCrit(c[0], a[c[2]]))).join("")}</table>
    ${a.div ? `<h3 class="mt">Dividendos por ação (ano)</h3><div class="barras grande">${a.div.serie.map(s =>
      `<i style="height:${Math.max(3, 100 * s[1] / (Math.max(...a.div.serie.map(x => x[1])) || 1))}%" title="${s[0]}: R$ ${nf(2).format(s[1])}"><span>${String(s[0]).slice(2)}</span></i>`).join("")}</div>` : ""}
    <p class="mini mt"><a href="https://www.fundamentus.com.br/detalhes.php?papel=${encodeURIComponent(a.ticker)}" target="_blank" rel="noopener noreferrer">Ver no Fundamentus ↗</a></p>`;
  $("#detalhe").showModal();
}

// ------------------------------------------------------------------ exportar .xlsx (sem bibliotecas)
function exportarXlsx() {
  const pf = E.perfil === "personalizado" ? "Personalizado" : PERFIS[E.perfil].nome;
  const hoje = new Date().toLocaleDateString("pt-BR");
  const P = "pct", M = "brl", N = "num", I = "int";
  const sug = [["Ação", "Setor", "Nota", "Cotação (R$)", "Quantidade", "Valor (R$)", "% da carteira", "DY", "Dividendos/ano estim. (R$)", "Preço justo Graham (R$)", "Preço-teto Bazin (R$)", "Margem Graham", "Margem Bazin"]]
    .concat(SUG.map(a => [a.ticker, a.setor, [a.nota_base, N], [a.cotacao, M], [a.qtd, I], [a.valor, M], [a.peso, P], [a.dy, P], [a.div_ano, M], [a.graham, M], [a.bazin, M], [a.margem_graham, P], [a.margem_bazin, P]]));
  if (SUG.length) {
    const tot = SUG.reduce((s, a) => s + a.valor, 0), dv = SUG.reduce((s, a) => s + a.div_ano, 0);
    sug.push([], ["Total", "", "", "", "", [tot, M], [1, P], [tot ? dv / tot : null, P], [dv, M]], ["Sobra", "", "", "", "", [E.valor - tot, M]]);
  }
  const geral = [["#", "Ação", "Setor", "Nota", "Cotação (R$)", "DY", "P/L", "P/VP", "ROE", "ROIC", "Margem líquida", "Dív. líq./PL", "Valor de mercado (R$)", "Liquidez diária (R$)", "Cresc. receita 5a", "Preço justo Graham (R$)", "Margem Graham", "Preço-teto Bazin (R$)", "Margem Bazin", "Favorita"]]
    .concat(GERAL.map(a => [[a.posicao, I], a.ticker, a.setor, [a.nota, N], [a.cotacao, M], [a.dy, P], [a.pl, N], [a.pvp, N], [a.roe, P], [a.roic, P], [a.mrg_liq, P], [a.div_pl, N],
      [a.valor_mercado, I], [a.liquidez, I], [a.cresc_rec, P], [a.graham, M], [a.margem_graham, P], [a.bazin, M], [a.margem_bazin, P], E.favoritas.includes(a.ticker) ? "★" : ""]));
  const anos = DADOS ? Array.from({ length: 10 }, (_, i) => DADOS.ano_ref - 9 + i) : [];
  const div = [["#", "Ação", "Setor", "Nota dividendos", "Anos seguidos pagando", "DY médio 5a", "Cresc. dividendo (a.a.)", "Regularidade", "DY atual", "Cortes fortes", "Nota geral", ...anos.map(a => `Div./ação ${a} (R$)`)]]
    .concat(DIV.map(x => { const m = Object.fromEntries(x.serie); return [[x.posicao_div, I], x.ticker, x.setor, [x.nota_div, N], [x.anos_seguidos, I], [x.dy_medio, P], [x.cresc_div, P], [x.regularidade, P], [x.dy_atual, P], [x.cortes, I], [x.nota, N], ...anos.map(a => [m[a] ?? null, M])]; }));
  const par = [["Ranking de ações da B3 — sugestão gerada em " + hoje], ["Ferramenta de estudo, não é recomendação de investimento."], [],
    ["Dados (Fundamentus/Yahoo) de", DADOS ? new Date(DADOS.atualizado).toLocaleString("pt-BR") : ""], ["Perfil", pf],
    ["Valor a investir (R$)", [E.valor, M]], ["Quantidade de ações", [E.n, I]], ["Divisão", E.modo === "nota" ? "Proporcional à nota" : "Partes iguais"],
    ["Base", { geral: "Ranking pelos indicadores", div: "Ranking de dividendos", fav: "Favoritas" }[E.base]], ["Máx. 2 por setor", E.porSetor ? "sim" : "não"], [],
    ["Filtros de segurança"], ["Liquidez mínima (R$/dia)", [E.filtros.liq_min, I]], ["Valor de mercado mínimo (R$)", [E.filtros.vm_min, I]], ["Dívida líq./PL máx.", [E.filtros.div_max, N]],
    ["Sempre: lucro positivo, receita 5a ≥ −5%, DY ≤ 25%, um papel por empresa"], [], ["Pesos (%)"], ...CRITERIOS.map(c => [c[1], [E.pesos[c[0]], I]]), [],
    ["Fonte: https://fzampirolli.github.io/invest/"]];
  const blob = xlsx([
    { nome: "Sugestão", linhas: sug, larg: [10, 24, 7, 12, 11, 13, 12, 8, 14, 14, 14, 12, 12] },
    { nome: "Ranking", linhas: geral, larg: [5, 9, 24, 7, 12, 8, 7, 7, 8, 8, 10, 9, 18, 16, 10, 13, 10, 13, 10, 8] },
    { nome: "Dividendos", linhas: div, larg: [5, 9, 24, 9, 10, 10, 11, 11, 9, 8, 9, ...anos.map(() => 11)] },
    { nome: "Parâmetros", linhas: par, larg: [34, 30] },
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `sugestao-acoes-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Escreve um .xlsx mínimo (OOXML) num zip sem compressão. Célula: texto, ou [número, formato].
function xlsx(abas) {
  const ESTILO = { num: 4, pct: 2, brl: 3, int: 5 };
  const xe = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
  const col = i => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const planilha = ({ linhas, larg }) => {
    const rows = linhas.map((l, r) => `<row r="${r + 1}">` + l.map((c, j) => {
      const ref = col(j) + (r + 1), cab = r === 0 ? ' s="1"' : "";
      if (c == null || c === "") return "";
      if (Array.isArray(c)) return ok(c[0]) ? `<c r="${ref}" s="${ESTILO[c[1]]}"><v>${c[0]}</v></c>` : "";
      return `<c r="${ref}" t="inlineStr"${cab}><is><t xml:space="preserve">${xe(c)}</t></is></c>`;
    }).join("") + "</row>").join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
      + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      + `<cols>${larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`;
  };
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const arqs = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${ns}><sheets>${abas.map((a, i) => `<sheet name="${xe(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  abas.forEach((a, i) => { arqs[`xl/worksheets/sheet${i + 1}.xml`] = planilha(a); });
  return new Blob([zip(arqs)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(arqs) {
  const enc = new TextEncoder(), partes = [], central = [];
  let off = 0;
  for (const [nome, txt] of Object.entries(arqs)) {
    const n = enc.encode(nome), d = enc.encode(txt), crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
    h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    partes.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + d.length;
  }
  const tamC = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  const qtd = Object.keys(arqs).length;
  fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, qtd, true); fim.setUint16(10, qtd, true);
  fim.setUint32(12, tamC, true); fim.setUint32(16, off, true);
  return new Blob([...partes, ...central, new Uint8Array(fim.buffer)]);
}

// ------------------------------------------------------------------ início
async function iniciar() {
  montarControles();
  try {
    const r = await fetch("dados.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    DADOS = await r.json();
  } catch (e) {
    $("#data-dados").textContent = "Não foi possível carregar os dados (" + e.message + ").";
    return;
  }
  TODAS = DADOS.acoes.map(enriquecer);
  for (const a of TODAS) PORT[a.ticker] = a;
  $("#data-dados").textContent = "Indicadores de " + new Date(DADOS.atualizado).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  $("#btn-xlsx").disabled = false;
  recalcular();
}
iniciar();
