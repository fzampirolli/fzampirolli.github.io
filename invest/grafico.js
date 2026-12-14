/* Gráfico de preços com análise gráfica (médias móveis, Bollinger, IFR e leitura automática).
   Mesmo código do portal local. Usa a variável HIST = {d: diária 2 anos, w: semanal 10 anos, m: mensal, v: dividendos}. */
"use strict";

const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const NS = "http://www.w3.org/2000/svg";
const fmtBRL = (v) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtPct = (v, c = 2) => v == null ? "—" : (v * 100).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }) + "%";
const fmtData = (ts) => new Date(ts * 1000).toLocaleDateString("pt-BR", { month: "short", year: "numeric" });
let HIST = null;

/* ---------- Gráfico de linhas genérico (SVG) ---------- */
function svg(tag, attrs, pai) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (pai) pai.appendChild(el);
  return el;
}
function escalaBonita(min, max, n = 5) {
  const passo0 = (max - min) / n || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(passo0)));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= passo0);
  const ini = Math.floor(min / passo) * passo, fim = Math.ceil(max / passo) * passo;
  const ticks = [];
  for (let v = ini; v <= fim + passo / 2; v += passo) ticks.push(+v.toFixed(10));
  return { ini, fim, ticks };
}
/**
 * series: [{pts:[[x,y],...], cls:"linha", area:bool, nome}]
 * opts: {fmtY, fmtX, fmtTip(x, valores), marcas:[[x, rótulo]], refY:[{y, cls, nome}],
 *        yFixo:[min,max], ticksY:[...], banda:{sup:[[x,y]], inf:[[x,y]], cls}}
 * Valores y nulos criam lacunas (ex.: início de uma média móvel).
 */
function graficoLinhas(cont, series, opts) {
  cont.innerHTML = "";
  const W = cont.clientWidth, H = cont.clientHeight;
  const m = { t: 10, r: 12, b: 26, l: 64 };
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" }, cont);
  const xs = series[0].pts.map((p) => p[0]);
  if (!xs.length) { cont.innerHTML = '<p class="vazio">Sem dados para o período.</p>'; return; }
  let ys = series.flatMap((se) => se.pts.map((p) => p[1])).filter((y) => y != null && isFinite(y));
  (opts.refY || []).forEach((r) => ys.push(r.y));
  const x0 = xs[0], xReal = xs[xs.length - 1], x1 = Math.max(xReal, opts.xMax || xReal);
  let yMin = Math.min(...ys), yMax = Math.max(...ys);
  if (opts.proj) {  // a projeção pode disparar: amplia o eixo y no máximo meia amplitude para cada lado
    const amp = yMax - yMin, piso = yMin >= 0 ? 0 : -Infinity;
    opts.proj.pts.forEach(([, y]) => {
      if (y == null || !isFinite(y)) return;
      yMin = Math.max(piso, Math.min(yMin, Math.max(y, yMin - amp / 2)));
      yMax = Math.max(yMax, Math.min(y, yMax + amp / 2));
    });
  }
  if (opts.zero) yMin = Math.min(0, yMin);
  const e = opts.yFixo ? { ini: opts.yFixo[0], fim: opts.yFixo[1], ticks: opts.ticksY || opts.yFixo } : escalaBonita(yMin, yMax);
  const X = (x) => m.l + ((x - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
  const Y = (y) => H - m.b - ((y - e.ini) / (e.fim - e.ini || 1)) * (H - m.t - m.b);
  const gEixo = svg("g", { class: "eixo" }, s);
  e.ticks.forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: "grade-l" }, gEixo);
    const tx = svg("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, gEixo);
    tx.textContent = opts.fmtY(t);
  });
  const nx = Math.max(2, Math.min(6, Math.floor((W - m.l) / 110)));
  for (let i = 0; i <= nx; i++) {
    const xv = x0 + (x1 - x0) * i / nx;
    const tx = svg("text", { x: X(xv), y: H - 6, "text-anchor": i === 0 ? "start" : i === nx ? "end" : "middle" }, gEixo);
    tx.textContent = opts.fmtX(xv);
  }
  (opts.refY || []).forEach((r) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(r.y), y2: Y(r.y), class: r.cls }, s);
    if (r.rotulo) svg("text", { x: W - m.r - 4, y: Y(r.y) - 5, "text-anchor": "end", class: "rotulo-ref " + r.cls }, s).textContent = r.rotulo;
  });
  if (opts.banda) {
    const { sup, inf } = opts.banda;
    const ok = sup.map((p, i) => p[1] != null && inf[i] && inf[i][1] != null);
    const ida = sup.filter((_, i) => ok[i]), volta = inf.filter((_, i) => ok[i]).reverse();
    if (ida.length > 1) {
      const d = ida.concat(volta).map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("") + "Z";
      svg("path", { d, class: opts.banda.cls || "banda" }, s);
    }
  }
  if (x1 > xReal) {  // faixa da projeção
    const zx = X(xReal);
    svg("rect", { x: zx, y: m.t, width: W - m.r - zx, height: H - m.t - m.b, class: "zona-proj" }, s);
    svg("text", { x: (zx + W - m.r) / 2, y: H - m.b - 6, "text-anchor": "middle", class: "rotulo-proj" }, s).textContent = "projeção";
  }
  if (opts.proj) {
    const id = "corte-" + Math.random().toString(36).slice(2);
    svg("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b }, svg("clipPath", { id }, s));
    const d = opts.proj.pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
    svg("path", { d, class: opts.proj.cls, "clip-path": `url(#${id})` }, s);
  }
  series.forEach((se) => {
    let caneta = false, d = "";
    se.pts.forEach((p) => {
      if (p[1] == null) { caneta = false; return; }
      d += (caneta ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1);
      caneta = true;
    });
    if (se.area) svg("path", { d: d + `L${X(se.pts[se.pts.length - 1][0])},${Y(e.ini)}L${X(se.pts[0][0])},${Y(e.ini)}Z`, class: se.areaCls || "area" }, s);
    svg("path", { d, class: se.cls }, s);
  });
  (opts.marcas || []).forEach(([xv, yv]) => {
    if (xv < x0 || xv > x1) return;
    svg("circle", { cx: X(xv), cy: Y(yv), r: 4, class: "div" }, s);
  });
  // hover: mira + pontos + dica
  const mira = svg("line", { y1: m.t, y2: H - m.b, class: "mira", visibility: "hidden" }, s);
  const pontos = series.map((se) => svg("circle", { r: 4.5, class: "ponto", visibility: "hidden", style: se.corPonto ? `fill:${se.corPonto}` : "" }, s));
  const alvo = svg("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, s);
  alvo.addEventListener("mousemove", (ev) => {
    const bx = s.getBoundingClientRect();
    const xv = x0 + ((ev.clientX - bx.left) * (W / bx.width) - m.l) / (W - m.l - m.r) * (x1 - x0);
    if (opts.proj && xv > xReal) {
      let p = opts.proj.pts[0];
      opts.proj.pts.forEach((q) => { if (Math.abs(q[0] - xv) < Math.abs(p[0] - xv)) p = q; });
      mira.setAttribute("x1", X(p[0])); mira.setAttribute("x2", X(p[0])); mira.setAttribute("visibility", "visible");
      pontos.forEach((c) => c.setAttribute("visibility", "hidden"));
      mostraDica(opts.proj.fmtTip(p[0], p[1]), ev.clientX, ev.clientY);
      return;
    }
    let i = 0, best = Infinity;
    xs.forEach((x, k) => { const d = Math.abs(x - xv); if (d < best) { best = d; i = k; } });
    mira.setAttribute("x1", X(xs[i])); mira.setAttribute("x2", X(xs[i])); mira.setAttribute("visibility", "visible");
    const vals = series.map((se, k) => {
      const p = se.pts[i];
      if (p && p[1] != null) { pontos[k].setAttribute("cx", X(p[0])); pontos[k].setAttribute("cy", Y(p[1])); pontos[k].setAttribute("visibility", "visible"); }
      else pontos[k].setAttribute("visibility", "hidden");
      return p ? p[1] : null;
    });
    mostraDica(opts.fmtTip(xs[i], vals), ev.clientX, ev.clientY);
  });
  alvo.addEventListener("mouseleave", () => { mira.setAttribute("visibility", "hidden"); pontos.forEach((p) => p.setAttribute("visibility", "hidden")); escondeDica(); });
}

/* ---------- Indicadores técnicos ---------- */
function mediaMovel(v, n) {
  const out = new Array(v.length).fill(null);
  let soma = 0;
  for (let i = 0; i < v.length; i++) {
    soma += v[i];
    if (i >= n) soma -= v[i - n];
    if (i >= n - 1) out[i] = soma / n;
  }
  return out;
}
function bollinger(v, n = 20, k = 2) {
  const mm = mediaMovel(v, n), sup = mm.slice(), inf = mm.slice();
  for (let i = n - 1; i < v.length; i++) {
    let q = 0;
    for (let j = i - n + 1; j <= i; j++) q += (v[j] - mm[i]) ** 2;
    const dp = Math.sqrt(q / n);
    sup[i] = mm[i] + k * dp; inf[i] = mm[i] - k * dp;
  }
  return { mm, sup, inf };
}
function ifr(v, n = 14) {  // Índice de Força Relativa (RSI) de Wilder
  const out = new Array(v.length).fill(null);
  if (v.length <= n) return out;
  let g = 0, p = 0;
  for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d > 0) g += d; else p -= d; }
  g /= n; p /= n;
  out[n] = p === 0 ? 100 : 100 - 100 / (1 + g / p);
  for (let i = n + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    p = (p * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = p === 0 ? 100 : 100 - 100 / (1 + g / p);
  }
  return out;
}

/* Curva de tendência: polinômio de grau 1 a 10 pelos mínimos quadrados.
   x é reescalado para [-1, 1] e a base é a de Chebyshev (T0, T1, …), para o sistema ficar bem condicionado até o 10º grau. */
function cheb(t, m) {  // T0..T(m-1) em t: T(k) = 2t·T(k-1) − T(k-2)
  const b = [1, t].slice(0, m); for (let k = 2; k < m; k++) b.push(2 * t * b[k - 1] - b[k - 2]); return b;
}
function ajustePolinomial(xs, ys, grau) {
  const n = xs.length; if (n <= grau + 1) return null;
  const a = xs[0], b = xs[n - 1], u = (x) => b === a ? 0 : 2 * (x - a) / (b - a) - 1;
  const m = grau + 1, A = Array.from({ length: m }, () => new Array(m + 1).fill(0));
  for (let i = 0; i < n; i++) {
    const p = cheb(u(xs[i]), m);
    for (let r = 0; r < m; r++) { for (let c = 0; c < m; c++) A[r][c] += p[r] * p[c]; A[r][m] += p[r] * ys[i]; }
  }
  for (let c = 0; c < m; c++) {  // eliminação de Gauss com pivoteamento parcial
    let piv = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < m; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= m; k++) A[r][k] -= f * A[c][k]; }
  }
  const coef = A.map((linha, r) => linha[m] / linha[r]);
  const f = (x) => cheb(u(x), m).reduce((s, b, k) => s + coef[k] * b, 0);
  const aj = xs.map(f), med = ys.reduce((s, y) => s + y, 0) / n;
  let res = 0, tot = 0; ys.forEach((y, i) => { res += (y - aj[i]) ** 2; tot += (y - med) ** 2; });
  return { f, aj, r2: tot ? 1 - res / tot : 1 };
}
/* ---------- Gráfico de preço (página da ação) ---------- */
function iniciarGrafico() {
  const g = $("#grafico");
  const graham = parseFloat(g.dataset.graham) || null;
  // índices (Ibovespa) em pontos; ações em R$
  const emPontos = g.dataset.unidade === "pts";
  const fmtV = emPontos ? (v) => v == null ? "—" : Math.round(v).toLocaleString("pt-BR") + " pts" : fmtBRL;
  const gIfr = $("#grafico-ifr"), leitura = $("#leitura-tecnica");
  // Busca mais histórico do que o exibido para "aquecer" as médias longas.
  const BUSCA = { "6mo": "2y", "1y": "2y", "5y": "10y", "10y": "max", "max": "max" };
  const ANO = 365.25 * 86400;
  const JANELA = { "6mo": ANO / 2, "1y": ANO, "5y": 5 * ANO, "10y": 10 * ANO, "max": Infinity };
  // Médias curta/longa ≈ 50 e 200 pregões em cada intervalo de candle.
  const MM = { "1d": [50, 200, "dias"], "1wk": [10, 40, "semanas"], "1mo": [3, 10, "meses"] };
  let ta = { mm: true, bb: false, ifr: false, grau: 0 }, tend = null;
  try { Object.assign(ta, JSON.parse(localStorage.getItem("analise-tecnica") || "{}")); } catch (_) { /* padrão */ }
  $$("[data-ta]").forEach((cb) => {
    cb.checked = !!ta[cb.dataset.ta];
    cb.addEventListener("change", () => {
      ta[cb.dataset.ta] = cb.checked;
      localStorage.setItem("analise-tecnica", JSON.stringify(ta));
      desenha();
    });
  });
  const selGrau = $("[data-ta-grau]");
  if (selGrau) {
    selGrau.value = String(ta.grau || 0);
    selGrau.addEventListener("change", () => {
      ta.grau = +selGrau.value;
      localStorage.setItem("analise-tecnica", JSON.stringify(ta));
      desenha();
    });
  }
  let ultimo = null, atual = { periodo: "5y", intervalo: "1wk" };
  // séries pré-baixadas pelo GitHub Actions: diária 2 anos (6M, 1A), semanal 10 anos (5A), mensal desde o início (10A, Máx)
  const SERIE = { "6mo": "d", "1y": "d", "5y": "w", "10y": "m", "max": "m" };
  function carrega(periodo, intervalo) {
    atual = { periodo, intervalo };
    ultimo = { pontos: HIST[SERIE[periodo]] || [], dividendos: HIST.v || [] };
    desenha();
  }
  function desenha() {
    const d = ultimo; if (!d || !d.pontos.length) return;
    const todos = d.pontos, v = todos.map((p) => p[1]);
    const [nc, nl, un] = MM[atual.intervalo] || MM["1d"];
    const mmc = mediaMovel(v, nc), mml = mediaMovel(v, nl), bb = bollinger(v), rsi = ifr(v);
    const corte = todos[todos.length - 1][0] - JANELA[atual.periodo];
    let k0 = todos.findIndex((p) => p[0] >= corte); if (k0 < 0) k0 = 0;
    const xs = todos.slice(k0).map((p) => p[0]);
    const pts = todos.slice(k0);
    const serie = (arr) => xs.map((x, i) => [x, arr[k0 + i]]);

    const divs = d.dividendos.filter(([t]) => t >= xs[0]).map(([t, val]) => {
      let k = 0; for (let i = 0; i < pts.length; i++) if (pts[i][0] <= t) k = i;
      return [t, pts[k] ? pts[k][1] : 0, val];
    });
    const longo = xs[xs.length - 1] - xs[0] > 2 * 365 * 86400;
    const fmtX = (t) => longo ? new Date(t * 1000).getFullYear() : fmtData(t);

    const series = [{ pts, cls: "linha", area: !ta.bb, nome: "Preço" }];
    if (ta.mm) {
      series.push({ pts: serie(mmc), cls: "linha-mmc", nome: `MM ${nc} ${un}`, corPonto: "var(--series-2)" });
      series.push({ pts: serie(mml), cls: "linha-mml", nome: `MM ${nl} ${un}`, corPonto: "var(--series-7)" });
    }
    if (ta.bb) {
      series.push({ pts: serie(bb.sup), cls: "linha-bb", nome: "Bollinger sup.", corPonto: "var(--series-1)" });
      series.push({ pts: serie(bb.inf), cls: "linha-bb", nome: "Bollinger inf.", corPonto: "var(--series-1)" });
    }
    tend = ta.grau ? ajustePolinomial(xs, pts.map((p) => p[1]), ta.grau) : null;
    if (tend) series.push({ pts: xs.map((x, i) => [x, tend.aj[i]]), cls: "linha-tend", nome: `Tendência (${ta.grau}º grau)`, corPonto: "var(--series-4)" });
    // projeção: eixo x estendido em 10% do período, com a curva extrapolada
    const xFim = xs[xs.length - 1], fimProj = tend ? xFim + 0.1 * (xFim - xs[0]) : null;
    const projPts = tend ? Array.from({ length: 41 }, (_, i) => { const x = xFim + (fimProj - xFim) * i / 40; return [x, tend.f(x)]; }) : null;
    graficoLinhas(g, series, {
      fmtY: (y) => emPontos ? (y / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : "R$ " + y.toLocaleString("pt-BR", { maximumFractionDigits: y < 10 ? 2 : 0 }),
      fmtX,
      xMax: fimProj,
      proj: tend ? { pts: projPts, cls: "linha-tend linha-proj",
        fmtTip: (t, y) => `<b>${new Date(t * 1000).toLocaleDateString("pt-BR")}</b><br>Projeção da curva (${ta.grau}º grau): ${fmtV(y)}<br><small>extrapolação do passado, não é previsão</small>` } : null,
      refY: graham ? [{ y: graham, cls: "linha-3", rotulo: "Preço justo de Graham " + fmtV(graham) }] : [],
      banda: ta.bb ? { sup: serie(bb.sup), inf: serie(bb.inf) } : null,
      marcas: divs.map(([t, y]) => [t, y]),
      fmtTip: (t, vals) => {
        let h = `<b>${new Date(t * 1000).toLocaleDateString("pt-BR")}</b>`;
        series.forEach((se, i) => { if (vals[i] != null) h += `<br>${se.nome}: ${fmtV(vals[i])}`; });
        if (graham) h += `<br>Preço justo de Graham: ${fmtV(graham)} <small>(linha tracejada)</small>`;
        divs.filter(([td]) => Math.abs(td - t) < 4 * 86400).forEach(([, , val]) => { h += `<br>Dividendo: ${fmtV(val)}/ação`; });
        return h;
      },
    });
    $("#leg-mmc").textContent = `MM ${nc} ${un}`;
    $("#leg-mml").textContent = `MM ${nl} ${un}`;
    $$("[data-leg]").forEach((el) => { el.hidden = el.dataset.leg === "tend" ? !tend : !ta[el.dataset.leg]; });
    const legT = $("#leg-tend"); if (legT && tend) legT.textContent = `Tendência ${ta.grau}º grau (R² ${tend.r2.toLocaleString("pt-BR", { maximumFractionDigits: 2 })})`;

    gIfr.hidden = !ta.ifr;
    if (ta.ifr) {
      graficoLinhas(gIfr, [{ pts: serie(rsi), cls: "linha-ifr", nome: "IFR", corPonto: "var(--series-5)" }], {
        yFixo: [0, 100], ticksY: [0, 30, 70, 100], fmtY: (y) => String(y), fmtX, xMax: fimProj,
        refY: [{ y: 30, cls: "ref-ifr" }, { y: 70, cls: "ref-ifr" }],
        fmtTip: (t, [r]) => `<b>${new Date(t * 1000).toLocaleDateString("pt-BR")}</b><br>IFR(14): ${r == null ? "—" : r.toFixed(0)}`,
      });
    }
    escreveLeitura({ v, mmc, mml, bb, rsi, nc, nl, un, k0, xs });
  }

  function escreveLeitura({ v, mmc, mml, bb, rsi, nc, nl, un, k0, xs }) {
    const n = v.length - 1, preco = v[n], itens = [];
    const esc = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    // cada linha tem uma explicação que aparece ao passar o mouse (ou ao chegar com Tab)
    const li = (cls, titulo, texto, dica) => itens.push(
      `<li data-dica="${esc(dica)}" tabindex="0"><span class="tag ${cls}">${titulo}</span> ${texto} <i class="i" aria-hidden="true">i</i></li>`);
    const pct = (a, b) => fmtPct(a / b - 1, 1);
    const sobe = (a, b) => fmtPct(Math.abs(a / b - 1), 1);
    const dataBR = (t) => new Date(t * 1000).toLocaleDateString("pt-BR");
    const longa = `${nl} ${un}`, curta = `${nc} ${un}`;
    if (mml[n] != null) {
      const acima = preco > mml[n];
      li(acima ? "tag-good" : "tag-crit", acima ? "Tendência de alta" : "Tendência de baixa",
        `Preço ${acima ? "acima" : "abaixo"} da média de ${longa} (${fmtV(mml[n])}, ${pct(preco, mml[n])}).`,
        `A média de ${longa} é o preço médio de fechamento nesse período, uma referência da tendência de longo prazo. ` +
        (acima ? `Com o preço acima dela, quem comprou nesse período está, em média, no lucro, e o mercado costuma ler isso como tendência de alta.`
               : `Com o preço abaixo dela, quem comprou nesse período está, em média, no prejuízo, e o mercado costuma ler isso como tendência de baixa.`) +
        ` Quanto maior a distância (${pct(preco, mml[n])}), mais forte o movimento — e maior a chance de o preço voltar em direção à média.`);
      // último cruzamento das médias dentro do período exibido
      for (let i = n; i > Math.max(k0, nl); i--) {
        if (mmc[i - 1] == null || mml[i - 1] == null) break;
        const antes = mmc[i - 1] - mml[i - 1], depois = mmc[i] - mml[i];
        if (antes <= 0 && depois > 0 || antes >= 0 && depois < 0) {
          const alta = depois > 0, contradiz = alta !== acima;
          li(alta ? "tag-good" : "tag-crit", alta ? "Cruzamento de alta" : "Cruzamento de baixa",
            `Em ${dataBR(xs[i - k0])} a média de ${curta} cruzou ${alta ? "para cima" : "para baixo"} a de ${nl} (${alta ? "“cruz dourada”" : "“cruz da morte”"})` +
            (contradiz ? `, mas o preço já está ${acima ? "acima" : "abaixo"} da média longa: sinal enfraquecido.` : "."),
            `Quando a média curta (${curta}) cruza a longa (${longa}) ${alta ? "para cima" : "para baixo"}, o preço recente está ${alta ? "subindo" : "caindo"} mais rápido que o de longo prazo. ` +
            `Os nomes “cruz dourada” (alta) e “cruz da morte” (baixa) são populares, mas o sinal é lento: confirma uma tendência que já começou e perde validade com o tempo.` +
            (contradiz ? ` Aqui o preço já voltou para ${acima ? "cima" : "baixo"} da média longa desde então, contrariando o cruzamento; um novo cruzamento ${alta ? "para baixo" : "para cima"} pode vir se isso continuar.` : ""));
          break;
        }
      }
    } else {
      li("tag-warn", "Histórico curto", `Ainda não há ${longa} de dados para a média longa.`,
        `A média longa precisa de ${longa} de histórico. Ações recém-listadas ou com poucos dados não têm essa leitura; escolha um período maior no gráfico ou aguarde mais pregões.`);
    }
    const r = rsi[n];
    if (r != null) {
      const base = "O IFR (Índice de Força Relativa) compara o tamanho das altas com o das quedas dos últimos 14 períodos, numa escala de 0 a 100. ";
      if (r >= 70) li("tag-warn", "Sobrecomprada", `IFR(14) em ${r.toFixed(0)}: subiu rápido; correções são comuns acima de 70.`,
        base + "Acima de 70 as altas dominaram: a ação subiu depressa e pequenas quedas (realização de lucro) são comuns. Em tendências fortes de alta, porém, o IFR pode ficar acima de 70 por bastante tempo.");
      else if (r <= 30) li("tag-warn", "Sobrevendida", `IFR(14) em ${r.toFixed(0)}: caiu rápido; repiques são comuns abaixo de 30.`,
        base + "Abaixo de 30 as quedas dominaram: a ação caiu depressa e pequenas recuperações (repiques) são comuns. Em tendências fortes de baixa, porém, o IFR pode ficar abaixo de 30 por bastante tempo.");
      else li("", "IFR neutro", `IFR(14) em ${r.toFixed(0)} (entre 30 e 70)${r < 40 ? ", perto da zona de sobrevenda" : r > 60 ? ", perto da zona de sobrecompra" : ""}.`,
        base + "Entre 30 e 70 altas e quedas estão relativamente equilibradas, sem exagero em nenhuma direção. Acima de 70 indicaria sobrecompra (subiu rápido demais) e abaixo de 30, sobrevenda (caiu rápido demais).");
    }
    if (bb.sup[n] != null) {
      const largura = (bb.sup[n] - bb.inf[n]) / bb.mm[n];
      const base = `As Bandas de Bollinger ficam 2 desvios-padrão acima e abaixo da média de 20 períodos; o preço costuma passar cerca de 95% do tempo dentro delas. `;
      if (preco > bb.sup[n]) li("tag-warn", "Acima da banda", `Preço acima da Banda de Bollinger superior (${fmtV(bb.sup[n])}): movimento esticado.`,
        base + "Fechar acima da banda superior indica uma alta fora do comum para a volatilidade recente. Pode ser começo de tendência forte ou exagero que tende a voltar para dentro das bandas.");
      else if (preco < bb.inf[n]) li("tag-warn", "Abaixo da banda", `Preço abaixo da Banda de Bollinger inferior (${fmtV(bb.inf[n])}): movimento esticado.`,
        base + "Fechar abaixo da banda inferior indica uma queda fora do comum para a volatilidade recente. Pode ser começo de tendência forte de baixa ou exagero que tende a voltar para dentro das bandas.");
      else li("", "Dentro das bandas", `Bandas de Bollinger com largura de ${fmtPct(largura, 1)} do preço (de ${fmtV(bb.inf[n])} a ${fmtV(bb.sup[n])}).`,
        base + `A largura mede a volatilidade: ${fmtPct(largura, 1)} é a distância entre a banda inferior e a superior em relação ao preço médio. ` +
        "Bandas estreitas (abaixo de ~10%) indicam mercado calmo, que muitas vezes antecede um movimento forte; bandas largas indicam mercado agitado. Preço perto da banda inferior ou superior mostra para que lado está a pressão.");
    }
    if (tend) {
      const x1 = xs[xs.length - 1], h = (x1 - xs[0]) * 0.02;
      const xp = x1 + 0.1 * (x1 - xs[0]), fim = tend.f(x1), anual = (fim - tend.f(x1 - h)) / h * 365.25 * 86400 / fim;
      const dist = preco / fim - 1;
      li(anual >= 0 ? "tag-good" : "tag-crit", `Curva de ${ta.grau}º grau`,
        `R² = ${tend.r2.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}. No fim do período a curva ${anual >= 0 ? "sobe" : "cai"} ~${fmtPct(Math.abs(anual), 1)} ao ano; preço atual ${fmtPct(Math.abs(dist), 1)} ${dist >= 0 ? "acima" : "abaixo"} dela. Projeção para ${dataBR(xp)}: ${fmtV(tend.f(xp))}${tend.f(xp) <= 0 || Math.abs(tend.f(xp) / fim - 1) > 0.5 ? " — a extrapolação disparou (comum em graus altos): desconsidere" : ""}.`,
        `Polinômio de ${ta.grau}º grau ajustado aos preços do período mostrado pelos mínimos quadrados (a linha amarela tracejada). ` +
        "O 1º grau é uma reta: mostra a direção geral. Graus maiores acompanham as curvas do preço, mas se ajustam também ao ruído. " +
        `O R² (de 0 a 1) diz quanto da variação do preço a curva explica: ${tend.r2.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} = ${Math.round(tend.r2 * 100)}%. ` +
        "A projeção continua a curva por mais 10% do período (faixa sombreada). A inclinação no fim do período é a mais sensível a novos dados e muda bastante com o grau e com o período escolhido: não use a curva para prever o preço.");
    }
    const vis = v.slice(k0), max = Math.max(...vis), min = Math.min(...vis);
    li("", "Faixa do período", `Mínima ${fmtV(min)} (preço atual ${sobe(preco, min)} acima) e máxima ${fmtV(max)} (preço atual ${sobe(preco, max)} abaixo).`,
      "Menor e maior preço de fechamento no período mostrado no gráfico. A comparação mostra quanto a ação já subiu desde o fundo e quanto falta para voltar ao topo. " +
      "Mínimas e máximas anteriores costumam funcionar como suporte (onde quedas pararam antes) e resistência (onde altas pararam antes).");
    leitura.innerHTML = `<h3>Leitura técnica automática <small class="mini">passe o mouse sobre cada linha para a explicação</small></h3><ul>${itens.join("")}</ul>
      <p class="mini">Cálculos sobre preços de fechamento ${un === "dias" ? "diários" : un === "semanas" ? "semanais" : "mensais"}. Análise gráfica descreve o comportamento passado do preço; não prevê o futuro nem substitui a análise dos fundamentos.</p>`;
  }

  $$(".periodos button").forEach((b) => b.addEventListener("click", () => {
    $$(".periodos button").forEach((x) => x.classList.remove("ativo"));
    b.classList.add("ativo");
    carrega(b.dataset.periodo, b.dataset.intervalo);
  }));
  carrega("5y", "1wk");
  let tm; addEventListener("resize", () => { clearTimeout(tm); tm = setTimeout(desenha, 150); });
}

