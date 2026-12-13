/* Ranking de ações da B3 — página de uma ação (acao.html?t=PETR4). Usa comum.js.
   O gráfico é o mesmo do portal local; os preços vêm de hist/TICKER.json (GitHub Actions, dias úteis). */
"use strict";

// Por que a ação não passou nos filtros (mesmas regras de comum.js → filtrar)
function motivos(a, f, aprovadas) {
  const m = [];
  if ((a.liquidez || 0) < f.liq_min) m.push("liquidez baixa");
  if ((a.valor_mercado || 0) < f.vm_min) m.push("empresa pequena");
  if (!((a.pl || 0) > 0 && (a.roe || 0) > 0)) m.push("sem lucro");
  const lim = SETORES_REGULADOS.has(a.setor) ? f.div_max + 1 : f.div_max;
  if (ok(a.div_pl) && a.div_pl > lim) m.push("dívida alta");
  if ((a.dy || 0) > f.dy_max) m.push("dividendo suspeito (extraordinário)");
  if (ok(a.cresc_rec) && a.cresc_rec < f.cresc_min) m.push("receita encolhendo");
  if (!m.length) {
    const irma = aprovadas.find(x => x.ticker.slice(0, 4) === a.ticker.slice(0, 4));
    if (irma) m.push(`mesma empresa que ${irma.ticker} (menos líquida)`);
  }
  return m;
}

async function iniciarAcao() {
  const t = (new URLSearchParams(location.search).get("t") || "").toUpperCase();
  const corpo = $("#corpo");
  if (!/^[A-Z][A-Z0-9]{3}\d{1,2}[A-Z]?$/.test(t)) { corpo.innerHTML = '<p class="vazio">Código de ação inválido. <a href="./">Voltar ao ranking</a></p>'; return; }
  let dados;
  try { dados = await (await fetch("dados.json", { cache: "no-cache" })).json(); }
  catch (e) { corpo.innerHTML = '<p class="vazio">Não foi possível carregar os dados.</p>'; return; }
  const todas = dados.acoes.map(enriquecer);
  const base = todas.find(x => x.ticker === t);
  if (!base) { corpo.innerHTML = `<p class="vazio">Ação ${esc(t)} não encontrada. <a href="./">Voltar ao ranking</a></p>`; return; }
  document.title = `${t} · Ranking de ações da B3`;

  // posição no ranking com o perfil e os filtros que o visitante escolheu na página principal
  const geral = pontuar(filtrar(todas, E.filtros), E.pesos);
  const divs = rankingDividendos(geral);
  const r = geral.find(x => x.ticker === t), rd = divs.find(x => x.ticker === t);
  const a = r || base;
  const nomePerfil = E.perfil === "personalizado" ? "Personalizado" : PERFIS[E.perfil].nome;
  const fav = () => E.favoritas.includes(t);

  $("#titulo").innerHTML = `${esc(t)} <span class="sub">${esc(a.setor)}${a.financeira ? " · instituição financeira (alguns indicadores não se aplicam)" : ""}</span>`;
  $("#preco").textContent = fmtBRL(a.cotacao);
  $("#preco-data").textContent = "fechamento de " + new Date(dados.atualizado).toLocaleDateString("pt-BR");
  const bFav = $("#btn-fav");
  const pintaFav = () => { bFav.textContent = fav() ? "★ Favorita" : "☆ Marcar como favorita"; bFav.classList.toggle("btn-sec", fav()); };
  pintaFav();
  bFav.addEventListener("click", () => { const i = E.favoritas.indexOf(t); if (i >= 0) E.favoritas.splice(i, 1); else E.favoritas.push(t); gravar(); pintaFav(); });

  // ranking
  $("#rank").innerHTML = r
    ? `<div class="nota"><div class="nota-barra"><i style="width:${r.nota}%"></i></div><b>${nf(0).format(r.nota)}</b></div>
       <p><b>${r.posicao}º</b> de ${geral.length} aprovadas no perfil <b>${esc(nomePerfil)}</b>${rd ? ` · <b>${rd.posicao_div}º</b> de ${divs.length} no ranking de dividendos` : ""}.</p>
       <p>${r.fortes.map(k => tagCrit(r, k, true)).join("")}${r.fracos.map(k => tagCrit(r, k, false)).join("")}</p>`
    : `<div class="aviso aviso-alerta"><span class="aviso-ic">!</span><div>Não passou nos filtros de segurança do perfil escolhido:<br>${motivos(a, E.filtros, geral).map(m => `<span class="tag tag-crit">${esc(m)}</span>`).join("")}</div></div>`;

  // preço justo
  const mg = v => `<span class="n ${v == null ? "" : v > 0 ? "pos" : "neg"}">${F.pct(v)}</span>`;
  $("#valuation").innerHTML = `
    <span>Graham <i class="i" tabindex="0" data-dica="√(22,5 × LPA × VPA). Fórmula clássica de Benjamin Graham para empresas estáveis. Não serve bem para empresas de alto crescimento.">i</i></span><b class="n">${fmtBRL(a.graham)}</b>
    <span class="mini">margem vs. preço atual</span>${mg(a.margem_graham)}
    <span class="mt">Bazin (teto) <i class="i" tabindex="0" data-dica="Dividendo anual ÷ 6%. Décio Bazin: só compre se a ação pagar pelo menos 6% ao ano em dividendos.">i</i></span><b class="n mt">${fmtBRL(a.bazin)}</b>
    <span class="mini">margem vs. preço atual</span>${mg(a.margem_bazin)}`;

  // indicadores
  const ind = (rot, v, dica) => `<div data-dica="${esc(dica)}" tabindex="0"><span>${esc(rot)}</span><b>${v}</b></div>`;
  const C = k => CRIT[k][5];
  const lpa = ok(a.pl) && a.pl > 0 ? a.cotacao / a.pl : null, vpa = ok(a.pvp) && a.pvp > 0 ? a.cotacao / a.pvp : null;
  $("#indicadores").innerHTML = [
    ind("Dividend Yield", fmtPct(a.dy), C("dy")), ind("P/L", F.num(a.pl), C("pl")), ind("P/VP", F.num(a.pvp), C("pvp")),
    ind("ROE", F.pct(a.roe), C("roe")), ind("ROIC", F.pct(a.roic), C("roic")), ind("Margem líquida", F.pct(a.mrg_liq), C("mrg_liq")),
    ind("Margem EBIT", F.pct(a.mrg_ebit), "Lucro operacional ÷ receita: eficiência da operação antes de juros e impostos."),
    ind("Dív. líquida / Patrimônio", F.num(a.div_pl), C("divida")),
    ind("Liquidez corrente", F.num(a.liq_corr), "Ativo circulante ÷ passivo circulante. Acima de 1 = consegue pagar as contas de curto prazo."),
    ind("Cresc. receita 5 anos", F.pct(a.cresc_rec), C("crescimento")), ind("Valor de mercado", F.bi(a.valor_mercado), C("tamanho")),
    ind("Liquidez diária", F.bi(a.liquidez), C("liquidez")),
    ind("Patrimônio líquido", F.bi(a.patrimonio), "Patrimônio líquido: o que sobra para os sócios se a empresa vendesse tudo e pagasse todas as dívidas."),
    ind("LPA", fmtBRL(lpa), "Lucro por ação (derivado de Cotação ÷ P/L)."), ind("VPA", fmtBRL(vpa), "Valor patrimonial por ação (derivado de Cotação ÷ P/VP)."),
  ].join("");
  $("#fonte").innerHTML = `Fonte: Fundamentus, ${new Date(dados.atualizado).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. ` +
    `<a href="https://www.fundamentus.com.br/detalhes.php?papel=${encodeURIComponent(t)}" target="_blank" rel="noopener noreferrer">Ver no Fundamentus ↗</a>`;

  // histórico de preços e dividendos
  if (base.hist) {
    try { HIST = await (await fetch(`hist/${encodeURIComponent(t)}.json`, { cache: "no-cache" })).json(); } catch { HIST = null; }
  }
  if (!HIST) {
    $("#sec-grafico").innerHTML = `<p class="vazio">Gráfico disponível só para ações com liquidez de pelo menos R$ 0,5 mi por dia.</p>`;
  } else {
    $("#grafico").dataset.graham = a.graham || "";
    if (!a.graham) $("#leg-graham").hidden = true;
    iniciarGrafico();
  }
  desenharDividendos(base.div, rd, dados.ano_ref);
}

function tagCrit(a, k, forte) {
  const c = CRIT[k], p = a.notas[k];
  const comp = forte ? (p >= 0.995 ? "É a melhor das ações aprovadas neste critério." : `Melhor que ${Math.floor(p * 100)}% das ações aprovadas neste critério.`)
                     : (p <= 0.005 ? "É a pior das ações aprovadas neste critério." : `Fica atrás de ${Math.floor((1 - p) * 100)}% das ações aprovadas neste critério.`);
  return `<span class="tag ${forte ? "tag-good" : "tag-crit"}" tabindex="0" data-dica="${esc(`${c[1]} de ${a.ticker}: ${fmtCrit(k, a[c[2]])}${c[3] ? "" : " (aqui, menor é melhor)"}. ${comp} — ${c[5]}`)}">${forte ? "+" : "−"} ${esc(c[1])}</span>`;
}

function desenharDividendos(div, rd, anoRef) {
  const sec = $("#sec-div");
  // valores por ano: série das métricas (anos completos) + ano atual (parcial), do histórico baixado
  let serie = div ? div.serie.map(([ano, v]) => ({ ano, v })) : [];
  if (HIST && HIST.v) {
    const porAno = {};
    for (const [t, v] of HIST.v) { const y = new Date(t * 1000).getUTCFullYear(); porAno[y] = (porAno[y] || 0) + v; }
    if (!serie.length) for (let y = anoRef - 8; y <= anoRef; y++) if (porAno[y] != null || serie.length) serie.push({ ano: y, v: porAno[y] || 0 });
    if (porAno[anoRef + 1]) serie.push({ ano: anoRef + 1, v: porAno[anoRef + 1], parcial: true });
  }
  if (!serie.some(s => s.v > 0)) { sec.hidden = true; return; }
  const maxv = Math.max(...serie.map(s => s.v)) || 1;
  const stat = (rot, val, det, dica) => `<div class="stat" data-dica="${esc(dica)}" tabindex="0"><div class="rot">${rot}</div><div class="val">${val}</div><div class="det">${det}</div></div>`;
  $("#div-stats").innerHTML = div ? [
    stat("Anos seguidos pagando", div.anos_seguidos, div.cortes ? `${div.cortes} corte(s) forte(s) em 5 anos` : "sem cortes fortes em 5 anos", `Anos completos seguidos, até ${anoRef}, com pagamento de dividendos.`),
    stat("DY médio 5 anos", F.pct(div.dy_medio), rd ? `nota de dividendos ${nf(0).format(rd.nota_div)}` : "", "Média do dividend yield dos últimos 5 anos completos."),
    stat("Crescimento do dividendo", `<span class="${(div.cresc_div || 0) > 0 ? "pos" : (div.cresc_div || 0) < 0 ? "neg" : ""}">${F.pct(div.cresc_div)}</span>`, "ao ano", "Crescimento anual do dividendo por ação (média dos 2 últimos anos × 4 anos antes)."),
    stat("Regularidade", div.regularidade == null ? "—" : nf(0).format(div.regularidade * 100) + "%", "últimos 5 anos", "100% = paga sempre o mesmo valor; quanto menor, mais o dividendo oscila de um ano para outro."),
  ].join("") : "";
  $("#div-anual").innerHTML = serie.map(s => `<div class="col"><span>${s.v ? nf(2).format(s.v) : "0"}</span>
    <i class="${s.parcial ? "parcial" : ""}" style="height:${Math.max(1, 100 * s.v / maxv)}%" data-dica="${s.ano}${s.parcial ? " (até hoje)" : ""}: ${fmtBRL(s.v)} por ação"></i><span>${s.ano}</span></div>`).join("");
}


iniciarAcao();
