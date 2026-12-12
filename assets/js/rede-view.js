// Rede de coautoria interativa (dados: assets/js/rede.js, gerados por scripts/gerar.py)
(function () {
  const R = window.REDE, box = document.getElementById("rede");
  if (!R || !box) return;
  const root = document.documentElement, isPT = () => root.lang === "pt-BR";
  const T = (pt, en) => isPT() ? pt : en;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SUF = /^(junior|júnior|jr\.?|filho|neto)$/i;
  const curto = n => { const p = n.split(" "); while (p.length > 2 && SUF.test(p[p.length - 1])) p.pop(); return p.length > 2 ? p[0] + " " + p[p.length - 1] : p.join(" "); };
  const iniciais = n => n.replace(/\./g, " ").split(/\s+/).filter(Boolean).filter(w => !/^(de|da|do|dos|das|e)$/i.test(w)).map(w => w[0]).slice(0, 2).join("").toUpperCase();

  // paleta pastel (comunidades e tipos)
  const COR = ["#8e96c8", "#c9909f", "#d4a57e", "#8fbaa0", "#8eaacb", "#d6bd72"], CINZA = "#cdcdd4";
  const NCOR = 99;
  // área de cada comunidade, deduzida das palavras mais frequentes nos títulos (a 1ª regra que casar vence)
  const AREAS = [
    [/enem|access|exam|parametric|question/, "Avaliação, ENEM e acessibilidade", "Assessment, ENEM & accessibility"],
    [/course|programming|automated|feedback|teach|student|moodle/, "Ensino de programação", "Programming education"],
    [/formacao|curricul|diretriz|ciencia|computacao/, "Formação em Computação", "Computing curricula"],
    [/vehicle|autonom|veiculo|robot/, "Robótica e veículos autônomos", "Robotics & autonomous vehicles"],
    [/aerial|drone|indoor|control/, "Drones e controle", "Drones & control"],
    [/laring|biomec|voz|voice/, "Biomecânica da laringe", "Larynx biomechanics"],
    [/euclidean|distance|distancia/, "Transformada de distância", "Distance transform"],
    [/morpholog|morfolog|watershed/, "Morfologia matemática", "Mathematical morphology"],
    [/grafo|graph|combinat/, "Grafos e combinatória", "Graphs & combinatorics"],
    [/cancer|breast|medical|medic|network/, "Imagens médicas e redes neurais", "Medical imaging & neural nets"],
    [/assist|children|crianc|decision/, "Tecnologia assistiva", "Assistive technology"],
    [/image|imagem|vision|visao|process/, "Processamento de imagens", "Image processing"],
  ];
  const semAc = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const area = c => { const t = semAc(c.temas.join(" ")); const a = AREAS.find(([re]) => re.test(t)); return a ? T(a[1], a[2]) : c.temas.slice(0, 2).join(" · "); };
  const TIPO = { vcad: ["#8eaacb", "Docentes do VCAD", "VCAD faculty"], aluno: ["#8fbaa0", "Orientandos", "Students supervised"], ext: ["#c9909f", "Outros coautores", "Other coauthors"] };
  const W = 900, H = 600, CX = W / 2, CY = H / 2, EX = 1.5, EY = 1;
  const nos = R.nos.map((t, i) => ({ ...t, i }));
  const cmax = Math.max(...nos.map(n => n.c));
  const anoMin = Math.min(...nos.map(n => n.a0 || 9999)), anoMax = Math.max(new Date().getFullYear(), ...nos.map(n => n.a1 || 0));
  const viz = nos.map(() => new Map());
  R.arestas.forEach(([a, b, w]) => { viz[a].set(b, w); viz[b].set(a, w); });
  let modo = "com", ano = anoMax, foco = -1, sel = -1, filtro = null;

  const grupo = n => modo === "com" ? (n.k < 0 ? "solo" : n.k < NCOR ? "c" + n.k : "outras") : n.g;
  const cor = n => modo === "com" ? (n.k >= 0 ? COR[n.k % COR.length] : CINZA) : TIPO[n.g][0];
  const rotGrupo = g => {
    if (modo === "tipo") return T(TIPO[g][1], TIPO[g][2]);
    if (g === "solo") return T("Parcerias diretas", "Direct partnerships");
    if (g === "outras") return T(`Outros ${R.comunidades.length - NCOR} grupos`, `Other ${R.comunidades.length - NCOR} groups`);
    return area(R.comunidades[+g.slice(1)]);
  };
  const ordemGrupos = () => modo === "tipo" ? ["vcad", "aluno", "ext"].filter(g => nos.some(n => n.g === g))
    : R.comunidades.slice(0, NCOR).map(c => "c" + c.k).concat(R.comunidades.length > NCOR ? ["outras"] : [], nos.some(n => n.k < 0) ? ["solo"] : []);

  // ---------- layout: cada comunidade é uma "ilha"; dentro dela, quem publica junto fica perto ----------
  let ILHAS = [];
  function layout() {
    const gs = ordemGrupos();
    ILHAS = gs.map((g, k) => {
      const m = nos.filter(n => grupo(n) === g).length, a = k / gs.length * 2 * Math.PI - Math.PI / 2, d = k === 0 ? 0 : 200;
      return { g, m, R: 30 + 24 * Math.sqrt(m), x: CX + d * EX * Math.cos(a), y: CY + d * EY * Math.sin(a) };
    });
    for (let it = 0; it < 400; it++) {   // empacota as ilhas (sem sobrepor, puxadas para o meio)
      ILHAS.forEach(A => { A.x += (CX - A.x) * .02; A.y += (CY - A.y) * .03; });
      for (const A of ILHAS) for (const B of ILHAS) if (A !== B) {
        const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || .1, m = A.R + B.R + 26;
        if (d < m) { const f = (m - d) / d / 2; A.x -= dx * f; A.y -= dy * f; B.x += dx * f; B.y += dy * f; }
      }
      ILHAS.forEach(A => {  });
    }
    const ilha = {}; ILHAS.forEach(I => ilha[I.g] = I);
    nos.forEach(n => {
      n.r = 8 + 13 * Math.sqrt(n.c / cmax) + (n.foto ? 3 : 0);
      n.I = ilha[grupo(n)];
      const a = Math.random() * 2 * Math.PI, d = Math.random() * n.I.R * .7;
      n.x = n.I.x + d * Math.cos(a); n.y = n.I.y + d * Math.sin(a); n.vx = n.vy = 0;
    });
    for (let it = 0; it < 360; it++) passo(1 - it / 360);
    ILHAS.forEach(I => {   // contorno final da ilha
      const ms = nos.filter(n => n.I === I);
      I.x = ms.reduce((s, n) => s + n.x, 0) / ms.length; I.y = ms.reduce((s, n) => s + n.y, 0) / ms.length;
      I.R = Math.max(...ms.map(n => Math.hypot(n.x - I.x, n.y - I.y) + n.r)) + 12;
    });
    // enquadra: o viewBox acompanha as ilhas (sem sobras)
    const lw = I => Math.max(I.R, rotGrupo(I.g).length * 3.6 + 6);
    const x0 = Math.min(...ILHAS.map(I => I.x - lw(I))) - 12, x1 = Math.max(...ILHAS.map(I => I.x + lw(I))) + 12;
    const y0 = Math.min(...ILHAS.map(I => I.y - I.R)) - 34, y1 = Math.max(...ILHAS.map(I => I.y + I.R)) + 24;
    VB = [x0, y0, x1 - x0, y1 - y0];
    FIM = nos.map(n => [n.x, n.y]);
    escolheRotulos();
  }
  function passo(alfa) {
    const k = .5 * alfa + .05;
    nos.forEach(n => { if (!n.fixo) { n.vx += (n.I.x - n.x) * .012 * k; n.vy += (n.I.y - n.y) * .012 * k; } });
    R.arestas.forEach(([a, b, w]) => {
      const A = nos[a], B = nos[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
      const f = (d - (A.I === B.I ? 34 : 120)) * (A.I === B.I ? .004 : .0004) * Math.min(w, 4) * k;
      if (!A.fixo) { A.vx += dx / d * f; A.vy += dy / d * f; }
      if (!B.fixo) { B.vx -= dx / d * f; B.vy -= dy / d * f; }
    });
    for (let i = 0; i < nos.length; i++) for (let j = i + 1; j < nos.length; j++) {
      const A = nos[i], B = nos[j], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || .01, m = A.r + B.r + 8;
      if (d < m) { const f = (m - d) / d * .5; if (!A.fixo) { A.x -= dx * f; A.y -= dy * f; } if (!B.fixo) { B.x += dx * f; B.y += dy * f; } }
    }
    nos.forEach(n => {
      if (!n.fixo) { n.vx *= .6; n.vy *= .6; n.x += n.vx; n.y += n.vy; }
      
    });
  }
  let FIM = [], VB = [0, 0, W, H];
  const semAnim = () => matchMedia("(prefers-reduced-motion: reduce)").matches || location.search.includes("static");
  function escolheRotulos() {
    const caixas = ILHAS.map(I => ({ x0: I.x - 90, x1: I.x + 90, y0: I.y - I.R - 26, y1: I.y - I.R - 4 }));
    const bate = b => caixas.some(c => b.x0 < c.x1 && b.x1 > c.x0 && b.y0 < c.y1 && b.y1 > c.y0);
    nos.slice().sort((a, b) => b.c - a.c).forEach(n => {
      n.mostra = false;
      if (n.c < 4 && n.g !== "vcad") return;
      const w = curto(n.n).length * 6.4, yb = n.y + n.r + 13;
      const b = { x0: n.x - w / 2, x1: n.x + w / 2, y0: yb - 11, y1: yb + 3 };
      if (bate(b)) return;
      caixas.push(b); n.mostra = true;
    });
  }

  // ---------- estrutura da seção ----------
  box.innerHTML = `
    <div class="rd-tools">
      <div class="seg" role="tablist">
        <button data-m="com" class="on">${'<span class="pt"><i class="i i-puzzle"></i> Comunidades</span><span class="en"><i class="i i-puzzle"></i> Communities</span>'}</button>
        <button data-m="tipo"><span class="pt"><i class="i i-users"></i> Tipo</span><span class="en"><i class="i i-users"></i> Type</span></button>
      </div>
      <div class="rd-time">
        <button class="rd-play" type="button" aria-label="Play">▶</button>
        <input type="range" min="${anoMin}" max="${anoMax}" value="${anoMax}" aria-label="Ano">
        <b class="rd-ano hand">${anoMax}</b>
      </div>
      <input type="search" class="rd-q" placeholder="Nome…" aria-label="Buscar coautor">
    </div>
    <div class="rd-main">
      <div class="rd-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rede de coautoria"></svg><div class="rd-tip" hidden></div></div>
      <aside class="rd-side">
        <div class="rd-card"></div>
        <ul class="rd-leg"></ul>
      </aside>
    </div>`;
  const svg = box.querySelector("svg"), tip = box.querySelector(".rd-tip"), card = box.querySelector(".rd-card"), leg = box.querySelector(".rd-leg");
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, at = {}, pai = svg) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); pai.appendChild(e); return e; };

  let gArest, gNos, gLab, nodeEls = [], arestEls = [];
  function desenha() {
    svg.innerHTML = ""; svg.setAttribute("viewBox", VB.join(" "));
    const defs = el("defs");
    const rg = el("radialGradient", { id: "rdBg" }, defs);
    el("stop", { offset: "0", "stop-color": "var(--p-violet)", "stop-opacity": ".55" }, rg);
    el("stop", { offset: "1", "stop-color": "var(--p-violet)", "stop-opacity": "0" }, rg);
    const gIl = el("g");
    ILHAS.forEach(I => {
      const n0 = nos.find(n => n.I === I);
      el("circle", { cx: I.x, cy: I.y, r: I.R, class: "rd-ilha", style: `--c:${cor(n0)}` }, gIl);
      const t = el("text", { x: I.x, y: I.y - I.R - 8, class: "rd-ilt", "text-anchor": "middle" }, gIl);
      t.textContent = rotGrupo(I.g);
      I.el = t;
    });
    gArest = el("g"); gNos = el("g"); gLab = el("g", { class: "rd-labs" });
    arestEls = R.arestas.map(([a, b, w]) => el("path", { class: "rd-ar", "stroke-width": (.6 + Math.min(w, 8) * .4).toFixed(2), "data-a": a, "data-b": b }, gArest));
    nodeEls = nos.map(n => {
      const g = el("g", { class: "rd-n", tabindex: 0, "data-i": n.i }, gNos);
      el("circle", { r: n.r + 3, class: "rd-halo" }, g);
      if (n.foto) {
        const cp = el("clipPath", { id: "rc" + n.i }, defs); el("circle", { r: n.r }, cp);
        el("circle", { r: n.r, class: "rd-bg" }, g);
        const t = el("text", { class: "rd-ini", "text-anchor": "middle", dy: ".35em", "font-size": Math.max(8, n.r * .8) }, g); t.textContent = iniciais(n.n);
        const im = el("image", { href: n.foto, x: -n.r, y: -n.r, width: n.r * 2, height: n.r * 2, "clip-path": `url(#rc${n.i})`, preserveAspectRatio: "xMidYMid slice", referrerpolicy: "no-referrer" }, g);
        im.addEventListener("error", () => im.remove());
      } else {
        el("circle", { r: n.r, class: "rd-bg" }, g);
        if (n.r > 13) { const t = el("text", { class: "rd-ini", "text-anchor": "middle", dy: ".35em", "font-size": n.r * .72 }, g); t.textContent = iniciais(n.n); }
      }
      el("circle", { r: n.r + 1.2, class: "rd-ring" }, g);
      n.lab = n.c >= 3 || n.g === "vcad" ? el("text", { class: "rd-lab", "text-anchor": "middle" }, gLab) : null;
      if (n.lab) n.lab.textContent = curto(n.n);
      return g;
    });
    eventos();
    pinta(); posiciona();
  }
  function posiciona() {
    nos.forEach((n, i) => {
      nodeEls[i].setAttribute("transform", `translate(${n.x.toFixed(1)},${n.y.toFixed(1)})`);
      if (n.lab) { const dy = n.r + 13; n.lab.setAttribute("x", n.x.toFixed(1)); n.lab.setAttribute("y", (n.y + dy).toFixed(1)); }
    });
    R.arestas.forEach(([a, b], j) => {
      const A = nos[a], B = nos[b], mx = (A.x + B.x) / 2 + (B.y - A.y) * .12, my = (A.y + B.y) / 2 - (B.x - A.x) * .12;
      arestEls[j].setAttribute("d", `M${A.x.toFixed(1)},${A.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${B.x.toFixed(1)},${B.y.toFixed(1)}`);
    });
  }
  const visivel = n => (n.a0 || 0) <= ano && (!filtro || grupo(n) === filtro);
  function pinta() {
    const q = (box.querySelector(".rd-q").value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const ativo = foco >= 0 ? foco : sel;
    nos.forEach((n, i) => {
      const v = visivel(n), g = nodeEls[i];
      const bate = q && n.n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q);
      const perto = ativo < 0 || i === ativo || viz[ativo].has(i);
      g.style.setProperty("--c", cor(n));
      g.classList.toggle("off", !v);
      g.classList.toggle("dim", v && ((ativo >= 0 && !perto) || (q && !bate)));
      g.classList.toggle("hit", !!bate || i === ativo);
      if (n.lab) n.lab.classList.toggle("off", !v || (ativo >= 0 ? !perto || (!n.mostra && i !== ativo && !viz[ativo].has(i)) : !n.mostra));
    });
    R.arestas.forEach(([a, b], j) => {
      const A = nos[a], B = nos[b], v = visivel(A) && visivel(B) && Math.max(A.a0, B.a0) <= ano;
      const mesma = grupo(A) === grupo(B);
      arestEls[j].style.stroke = mesma ? cor(A) : "var(--line)";
      arestEls[j].classList.toggle("off", !v);
      arestEls[j].classList.toggle("on", ativo >= 0 && (a === ativo || b === ativo));
      arestEls[j].classList.toggle("dim", ativo >= 0 && a !== ativo && b !== ativo);
    });
    ILHAS.forEach(I => { I.el.textContent = rotGrupo(I.g); const algum = nos.some(n => n.I === I && visivel(n)); I.el.classList.toggle("off", !algum); I.el.previousSibling.classList.toggle("off", !algum); });
    const vis = nos.filter(visivel);
    box.querySelector(".rd-ano").textContent = ano;
    legenda(); if (sel < 0) resumo(vis);
  }
  function legenda() {
    leg.innerHTML = ordemGrupos().map(g => {
      const itens = nos.filter(n => grupo(n) === g), n0 = itens[0];
      const temas = modo === "com" && g.startsWith("c") ? R.comunidades[+g.slice(1)].temas.join(", ") : "";
      return `<li><button data-g="${g}" class="${filtro === g ? "on" : ""}" style="--c:${cor(n0)}"><i></i><span><b>${esc(rotGrupo(g))}</b> · ${itens.filter(n => (n.a0 || 0) <= ano).length}</span></button></li>`;
    }).join("");
    leg.querySelectorAll("button").forEach(b => b.onclick = () => { filtro = filtro === b.dataset.g ? null : b.dataset.g; sel = -1; pinta(); });
  }
  function resumo(vis) {
    const top = vis.slice().sort((a, b) => b.c - a.c).slice(0, 6);
    const ncom = new Set(vis.filter(n => n.k >= 0).map(n => n.k)).size;
    card.innerHTML = `
      <p class="rd-big"><b>${vis.length}</b> ${T("coautores", "coauthors")}${modo === "com" ? ` · <b>${ncom}</b> ${T("comunidades", "communities")}` : ""}</p>
      <p class="rd-hint">${ano < anoMax ? T(`Rede até ${ano}. Arraste a linha do tempo ou toque ▶.`, `Network up to ${ano}. Drag the timeline or press ▶.`)
        : T("Bolinha maior = mais trabalhos comigo. Linha = publicaram juntos. Passe o mouse, toque ou arraste.", "Bigger dot = more papers with me. Line = published together. Hover, tap or drag.")}</p>
      <h5>${T("Parcerias mais frequentes", "Most frequent coauthors")}</h5>
      <ol class="rd-top">${top.map(n => `<li data-i="${n.i}" style="--c:${cor(n)}"><i></i><span>${esc(n.n)}</span><b>${n.c}</b></li>`).join("")}</ol>`;
    card.querySelectorAll(".rd-top li").forEach(li => {
      li.onmouseenter = () => { foco = +li.dataset.i; pinta(); };
      li.onmouseleave = () => { foco = -1; pinta(); };
      li.onclick = () => escolhe(+li.dataset.i);
    });
  }
  function detalhe(n) {
    const per = n.a0 && n.a1 ? (n.a0 === n.a1 ? `${n.a0}` : `${n.a0}–${n.a1}`) : "";
    const com = n.k >= 0 ? R.comunidades[n.k] : null;
    const parceiros = [...viz[n.i].entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([j]) => nos[j]);
    card.innerHTML = `
      <button class="rd-x" aria-label="Fechar">✕</button>
      <div class="rd-who">${n.foto ? `<img src="${esc(n.foto)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="rd-av" style="--c:${cor(n)}">${esc(iniciais(n.n))}</span>`}
        <div><b>${esc(n.n)}</b><small>${esc(T(TIPO[n.g][1], TIPO[n.g][2]))}</small></div></div>
      <p class="rd-big"><b>${n.c}</b> ${T(n.c === 1 ? "trabalho juntos" : "trabalhos juntos", n.c === 1 ? "paper together" : "papers together")}${per ? ` · ${per}` : ""}</p>
      ${com ? `<p class="rd-com" style="--c:${cor(n)}"><i></i>${esc(area(com))}<small>${esc(com.temas.join(", "))}</small></p>` : `<p class="rd-com"><i style="--c:${CINZA}"></i>${T("Parceria direta (sem outros coautores da rede)", "Direct partnership (no other coauthors in the network)")}</p>`}
      ${parceiros.length ? `<h5>${T("Também publicou com", "Also published with")}</h5><ol class="rd-top">${parceiros.map(p => `<li data-i="${p.i}" style="--c:${cor(p)}"><i></i><span>${esc(p.n)}</span></li>`).join("")}</ol>` : ""}
      ${n.lattes ? `<a class="btn ghost sm" href="http://lattes.cnpq.br/${esc(n.lattes)}" target="_blank" rel="noopener"><i class="i i-idcard"></i> ${T("Currículo Lattes", "Lattes CV")} ↗</a>` : ""}`;
    card.querySelector(".rd-x").onclick = () => { sel = -1; pinta(); };
    card.querySelectorAll(".rd-top li").forEach(li => li.onclick = () => escolhe(+li.dataset.i));
  }
  function escolhe(i) { sel = i; foco = -1; if (!visivel(nos[i])) { filtro = null; ano = anoMax; box.querySelector("input[type=range]").value = ano; } pinta(); detalhe(nos[i]); }

  function eventos() {
    const chart = box.querySelector(".rd-chart");
    const pt = e => { const r = svg.getBoundingClientRect(); return { x: VB[0] + (e.clientX - r.left) / r.width * VB[2], y: VB[1] + (e.clientY - r.top) / r.height * VB[3] }; };
    nodeEls.forEach((g, i) => {
      const n = nos[i];
      g.addEventListener("pointerenter", () => {
        if (g.classList.contains("off")) return;
        foco = i; pinta();
        const per = n.a0 && n.a1 ? (n.a0 === n.a1 ? ` · ${n.a0}` : ` · ${n.a0}–${n.a1}`) : "";
        tip.innerHTML = `<b>${esc(n.n)}</b><span>${n.c} ${T(n.c === 1 ? "trabalho" : "trabalhos", n.c === 1 ? "paper" : "papers")}${per}</span>`;
        tip.hidden = false;
        const r = svg.getBoundingClientRect(), k = r.width / VB[2];
        tip.style.left = Math.max(4, Math.min(chart.clientWidth - tip.offsetWidth - 4, (n.x - VB[0]) * k - tip.offsetWidth / 2)) + "px";
        tip.style.top = Math.max(4, (n.y - VB[1] - n.r) * k - tip.offsetHeight - 8) + "px";
      });
      g.addEventListener("pointerleave", () => { foco = -1; tip.hidden = true; pinta(); });
      g.addEventListener("keydown", e => { if (e.key === "Enter") escolhe(i); });
      // arrastar
      g.addEventListener("pointerdown", e => {
        if (g.classList.contains("off")) return;
        e.preventDefault(); g.setPointerCapture(e.pointerId);
        const p0 = pt(e), x0 = n.x, y0 = n.y; let moveu = false;
        n.fixo = true;
        const mv = ev => { const p = pt(ev); if (Math.hypot(p.x - p0.x, p.y - p0.y) > 3) moveu = true; n.x = x0 + p.x - p0.x; n.y = y0 + p.y - p0.y; for (let k = 0; k < 3; k++) passo(.25); posiciona(); tip.hidden = true; };
        const up = () => { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); n.fixo = false; if (!moveu) escolhe(i); };
        g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
      });
    });
  }

  // controles
  box.querySelectorAll(".seg button").forEach(b => b.onclick = () => {
    box.querySelectorAll(".seg button").forEach(x => x.classList.toggle("on", x === b));
    modo = b.dataset.m; filtro = null; sel = -1; layout(); desenha(); anima();
  });
  const rng = box.querySelector("input[type=range]"), play = box.querySelector(".rd-play");
  rng.oninput = () => { ano = +rng.value; parar(); pinta(); };
  let timer = 0;
  const parar = () => { clearInterval(timer); timer = 0; play.textContent = "▶"; };
  play.onclick = () => {
    if (timer) return parar();
    if (ano >= anoMax) ano = anoMin;
    play.textContent = "⏸"; sel = -1;
    timer = setInterval(() => { ano++; rng.value = ano; pinta(); if (ano >= anoMax) parar(); }, 420);
  };
  box.querySelector(".rd-q").oninput = () => { sel = -1; pinta(); };
  document.addEventListener("fz-lang", () => { legenda(); sel >= 0 ? detalhe(nos[sel]) : pinta(); });

  // entrada suave: nós partem do centro
  function anima() {
    if (semAnim()) return;
    const fim = FIM, t0 = performance.now();
    const f = t => { const k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3);
      nos.forEach((n, i) => { n.x = n.I.x + (fim[i][0] - n.I.x) * e; n.y = n.I.y + (fim[i][1] - n.I.y) * e; }); posiciona();
      if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  layout(); desenha();
  if (!semAnim()) { nos.forEach(n => { n.x = n.I.x; n.y = n.I.y; }); posiciona(); }
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { anima(); io.disconnect(); } }, { threshold: .25 });
  io.observe(box);
})();
