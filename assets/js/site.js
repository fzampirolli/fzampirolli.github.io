(function(){
  const root=document.documentElement, $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const isPT=()=>root.lang==="pt-BR";

  // language
  const langBtn=$("#langBtn");
  if(langBtn) langBtn.onclick=()=>{root.lang=isPT()?"en":"pt-BR";try{localStorage.setItem("fz-lang",root.lang)}catch(e){}; renderPubs&&renderPubs();document.dispatchEvent(new Event("fz-lang"));};
  // theme
  const themeBtn=$("#themeBtn");
  const setIcon=()=>{if(themeBtn)themeBtn.innerHTML=root.dataset.theme==="dark"?'<i class="i i-sun"></i>':'<i class="i i-moon"></i>'};
  if(!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme="dark";
  setIcon();
  if(themeBtn) themeBtn.onclick=()=>{root.dataset.theme=root.dataset.theme==="dark"?"light":"dark";try{localStorage.setItem("fz-theme",root.dataset.theme)}catch(e){};setIcon();};

  // header + mobile menu
  const top=$(".topbar"); const onScroll=()=>top&&top.classList.toggle("solid",scrollY>20); addEventListener("scroll",onScroll,{passive:true}); onScroll();
  const mb=$(".menu-btn"), menu=$("#menu");
  if(mb) mb.onclick=()=>{const o=menu.classList.toggle("open");mb.setAttribute("aria-expanded",o)};
  $$("#menu a").forEach(a=>a.addEventListener("click",()=>{menu.classList.remove("open");mb&&mb.setAttribute("aria-expanded",false)}));


  // reveal + counters + bars + flow
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches||location.search.includes("static");
  const count=el=>{const n=+el.dataset.count, plus=el.hasAttribute("data-plus")?"+":""; if(reduce){el.textContent=n+plus;return}
    const t0=performance.now(); const step=t=>{const k=Math.min(1,(t-t0)/1400); el.textContent=Math.round(n*(1-Math.pow(1-k,3)))+(k===1?plus:""); if(k<1)requestAnimationFrame(step)}; requestAnimationFrame(step)};
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return; const el=e.target; el.classList.add("in");
      el.querySelectorAll("[data-count]").forEach(count);
      if(el.id==="bars") el.querySelectorAll("i[data-n]").forEach(i=>i.style.width=(i.dataset.n/(i.dataset.max||40)*100)+"%");
      io.unobserve(el)}),{threshold:.15});
  if(reduce){$$(".reveal").forEach(el=>el.classList.add("in"));$$("[data-count]").forEach(count);$$("i[data-n]").forEach(i=>i.style.width=(i.dataset.n/(i.dataset.max||40)*100)+"%")}
  else $$(".reveal").forEach(el=>io.observe(el));

  const flow=$$("#flow li");
  if(flow.length){ let k=0; const tick=()=>{flow.forEach((li,i)=>li.classList.toggle("on",i<=k)); k=(k+1)%(flow.length+1);};
    if(reduce) flow.forEach(li=>li.classList.add("on"));
    else { const fo=new IntersectionObserver(es=>{if(es[0].isIntersecting){tick();setInterval(tick,1300);fo.disconnect()}},{threshold:.4}); fo.observe($("#flow")); } }

  // toast + BibTeX
  const toast=msg=>{const t=$("#toast"); if(!t)return; t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),2200)};
  const bib=`@article{zampirolli2026intelligent,
  author  = {Zampirolli, Francisco de Assis and Teubl, Fernando and Pisani, Paulo Henrique and Silva, Thiago Alexandre Paiares e},
  title   = {Intelligent Feedback for Individualized Introductory Programming Exercises},
  journal = {Computer Applications in Engineering Education},
  volume  = {34}, number = {1}, pages = {e70132}, year = {2026},
  doi     = {10.1002/cae.70132},
  eprint  = {2612.19867}, archivePrefix = {arXiv}, primaryClass = {cs.CY}
}`;
  const cb=$("#citeBtn");
  if(cb) cb.onclick=async()=>{try{await navigator.clipboard.writeText(bib);toast(isPT()?"BibTeX copiado!":"BibTeX copied!")}catch(e){prompt("BibTeX",bib)}};

  // publications
  const list=$("#pubList"); let filt="sel", q="", tipo="", ano=null;
  // tipos de publicação: cor validada (OKLCH; daltonismo) — claro/escuro vêm do CSS (--tp-*)
  const TIPOS=[["per","Periódicos","Journals"],["anais","Congressos","Conferences"],["livro","Livros e capítulos","Books & chapters"]];
  const grupo=p=>p.tp==="cap"?"livro":p.tp;
  const viz=$("#pubViz");
  const tudo=()=>{if(filt==="sel"){filt="all";$$("#pubTools button").forEach(x=>x.classList.toggle("on",x.dataset.f==="all"))}};
  function grafico(base){
    if(!viz) return;
    const pt=isPT(), anos=PUBS.map(p=>p.y).filter(Boolean), a0=Math.min(...anos), a1=Math.max(...anos, new Date().getFullYear());
    const cont={}; for(const p of base){(cont[p.y]=cont[p.y]||{per:0,anais:0,livro:0})[grupo(p)]++}
    const max=Math.max(1,...Object.values(cont).map(c=>c.per+c.anais+c.livro));
    const W=880,H=150,L=26,B=22,T=8, n=a1-a0+1, bw=(W-L)/n, ph=H-B-T, esc_=v=>v/max*ph;
    const passo=max>8?Math.ceil(max/4/2)*2:Math.ceil(max/2);
    let g="";
    for(let v=passo;v<=max;v+=passo){const y=T+ph-esc_(v);g+=`<line class="pv-grid" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text class="pv-ax" x="${L-6}" y="${y+3.5}" text-anchor="end">${v}</text>`}
    g+=`<line class="pv-base" x1="${L}" x2="${W}" y1="${T+ph}" y2="${T+ph}"/>`;
    for(let a=a0;a<=a1;a++){
      const x=L+(a-a0)*bw, c=cont[a]||{per:0,anais:0,livro:0}, tot=c.per+c.anais+c.livro;
      if(a%5===0) g+=`<text class="pv-ax" x="${x+bw/2}" y="${H-6}" text-anchor="middle">${a}</text>`;
      let y=T+ph, seg="";
      const vis=TIPOS.filter(([k])=>c[k]&&(!tipo||tipo===k));
      vis.forEach(([k],i)=>{const h=esc_(c[k]); y-=h; const topo=i===vis.length-1;
        seg+=topo?`<path class="pv-${k}" d="M${x+2},${y+h-1}V${y+Math.min(4,h)}q0,-${Math.min(4,h)} ${Math.min(4,h)},-${Math.min(4,h)}H${x+bw-2-Math.min(4,h)}q${Math.min(4,h)},0 ${Math.min(4,h)},${Math.min(4,h)}V${y+h-1}z"/>`
                 :`<rect class="pv-${k}" x="${x+2}" y="${y}" width="${bw-4}" height="${Math.max(0,h-2)}"/>`});
      const dica=tot?`${a}: ${tot} ${pt?(tot>1?"publicações":"publicação"):(tot>1?"publications":"publication")} — `+TIPOS.filter(([k])=>c[k]).map(([k,p_,e])=>`${c[k]} ${(pt?p_:e).toLowerCase()}`).join(", "):`${a}: —`;
      g+=`<g class="pv-ano${ano===a?" on":""}${ano&&ano!==a?" dim":""}" data-a="${a}" tabindex="${tot?0:-1}" role="button" aria-label="${dica}"><rect class="pv-hit" x="${x}" y="${T}" width="${bw}" height="${ph}"/>${seg}<title>${dica}</title></g>`;
    }
    const tot=base.length, leg=TIPOS.map(([k,p_,e])=>{const nk=base.filter(p=>grupo(p)===k).length;
      return `<button type="button" data-t="${k}" class="${tipo===k?"on":""}${tipo&&tipo!==k?" dim":""}"><i class="sw pv-${k}"></i>${pt?p_:e} <em>${nk}</em></button>`}).join("");
    viz.innerHTML=`<div class="pv-head"><div class="pv-leg">${leg}</div><span class="pv-sel">${ano||tipo?`<button type="button" class="pv-x">${pt?"limpar filtros":"clear filters"} ✕</button>`:""}${pt?`${tot} no total · clique num ano ou tipo para filtrar`:`${tot} in total · click a year or type to filter`}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${pt?"Publicações por ano e tipo":"Publications per year and type"}">${g}</svg>`;
    viz.querySelectorAll(".pv-ano").forEach(el=>{const f=()=>{const a=+el.dataset.a; if(!cont[a]) return; tudo(); ano=ano===a?null:a; renderPubs()};
      el.onclick=f; el.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();f()}}});
    viz.querySelectorAll(".pv-leg button").forEach(b=>b.onclick=()=>{tudo(); tipo=tipo===b.dataset.t?"":b.dataset.t; renderPubs()});
    const x=viz.querySelector(".pv-x"); if(x) x.onclick=()=>{tipo="";ano=null;renderPubs()};
  }
  // páginas próprias (publications/<slug>/), por DOI ou título em minúsculas; geradas por scripts/paginas_artigos.py
  const PAGINAS={
    "10.1002/cae.70132":"2025-intelligent-feedback",
    "mctest: como criar e corrigir exames parametrizados automaticamente":"2023-mctest-livro",
    "10.1109/fie49875.2021.9637055":"2021-fie-parametric-questions-moodle",
    "10.1002/cae.22385":"2021-cae-automated-assessment",
    "10.1002/cae.22029":"2018-cae-blended-evaluation",
    "10.1109/hpcs.2017.123":"2017-hpcs-cuda-edt",
    "an application for automatic multiple-choice test grading on android":"2016-rbic-android-mctest",
    "interdisciplinaridade no ensino de ciência da computação":"2005-wei-interdisciplinaridade"
  };
  // páginas cujo PDF não é a versão publicada pela revista/evento (versão aceita ou final do autor)
  const VERSAO_AUTOR=new Set(["2021-cae-automated-assessment","2018-cae-blended-evaluation","2017-hpcs-cuda-edt",
    "2021-fie-parametric-questions-moodle","2016-rbic-android-mctest","2005-wei-interdisciplinaridade"]);
  const temPag=p=>!!(PAGINAS[(p.d||"").toLowerCase()]||PAGINAS[p.t.toLowerCase()]);
  // artigos que mais ajudam o índice h/i10 se citados (ver ~/VSCode/citacoes-scholar/RECOMENDACOES.md):
  // entram em "Destaques", sem rótulo público; por DOI ou título em minúsculas
  const CITAR=new Set(["10.5220/0007672603520359","10.5753/cbie.sbie.2020.1573","10.1109/fie49875.2021.9637055",
    "10.1109/laclo54177.2021.00079",
    "an application for automatic multiple-choice test grading on android",
    "interdisciplinaridade no ensino de ciência da computação",
    "processando a informação: um livro prático de programação independente de linguagem",
    "mctest: como criar e corrigir exames parametrizados automaticamente"]);
  const citar=p=>CITAR.has((p.d||"").toLowerCase())||CITAR.has(p.t.toLowerCase());
  const bibtex=p=>{
    const autores=p.a.split(/,\s*/).filter(Boolean);
    const sob=(autores[0]||"anon").trim().split(/\s+/).pop().normalize("NFD").replace(/[^A-Za-z]/g,"").toLowerCase();
    const pal=(p.t.normalize("NFD").replace(/[^A-Za-z ]/g,"").split(/\s+/).find(w=>w.length>3)||"").toLowerCase();
    const tipo=p.tp==="per"?"article":p.tp==="livro"?"book":p.tp==="cap"?"incollection":"inproceedings";
    const onde=p.tp==="per"?"journal":p.tp==="livro"?"publisher":"booktitle";
    const c=[["author",autores.join(" and ")],["title",p.t],[onde,p.tp==="livro"&&p.v==="Autor"?"Edição do Autor":p.v],["year",p.y],["doi",p.d],["url",!p.d?(PAGINAS[p.t.toLowerCase()]?`https://fzampirolli.github.io/publications/${PAGINAS[p.t.toLowerCase()]}/`:p.u):""]].filter(x=>x[1]);
    return `@${tipo}{${sob}${p.y}${pal},\n`+c.map(([k,v])=>`  ${k.padEnd(9)} = {${v}}`).join(",\n")+"\n}";
  };
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  var renderPubs=window.renderPubs=function(){
    if(!list||!window.PUBS) return;
    const qq=q.toLowerCase();
    // base: tema + busca (o gráfico mostra esta); a lista ainda filtra por tipo e ano
    const base=PUBS.filter(p=>(filt==="all"||(filt==="sel"?(p.s||temPag(p)||citar(p)):p.k===filt)) && (!qq||(p.t+" "+p.a+" "+p.v).toLowerCase().includes(qq)));
    const items=base.filter(p=>(!tipo||grupo(p)===tipo) && (!ano||p.y===ano));
    let html="", yr=null;
    for(const p of items){
      if(p.y!==yr){yr=p.y; html+=`<div class="pyear">${yr}</div>`}
      const pag=PAGINAS[(p.d||"").toLowerCase()]||PAGINAS[p.t.toLowerCase()];
      const autor=VERSAO_AUTOR.has(pag);
      const local=pag?` · <a href="publications/${pag}/"><i class="i i-file"></i> ${isPT()?(autor?"PDF (versão do autor) e detalhes":"PDF e detalhes"):(autor?"PDF (author's version) & details":"PDF & details")}</a>`:"";
      html+=`<div class="pub ${p.k}"><b>${pag?`<span class="pdfmark" title="${isPT()?"PDF aberto neste site":"Open PDF on this site"}"><i class="i i-file"></i></span> `:''}${esc(p.t)}</b><span>${esc(p.a)}${p.v||p.tp==="livro"?" · <i>"+(p.tp==="livro"?(isPT()?"Livro":"Book")+(p.v?" · ":""):"")+esc(p.v)+"</i>":""}</span>${p.d?`<a href="https://doi.org/${esc(p.d)}">doi:${esc(p.d)}</a>`:p.u?`<a href="${esc(p.u)}">link ↗</a>`:""}${local} · <button type="button" class="citar" data-i="${PUBS.indexOf(p)}">${isPT()?"Citar":"Cite"}</button></div>`;
    }
    list.onclick=e=>{const b=e.target.closest("button.citar"); if(!b) return;
      const t=bibtex(PUBS[+b.dataset.i]), ok=()=>{b.textContent=isPT()?"BibTeX copiado ✓":"BibTeX copied ✓"; setTimeout(()=>b.textContent=isPT()?"Citar":"Cite",2000)};
      (navigator.clipboard?navigator.clipboard.writeText(t).then(ok,()=>prompt("BibTeX",t)):prompt("BibTeX",t))};
    list.innerHTML=html||`<p style="text-align:center;color:var(--muted)"><i class="i i-help"></i> ${isPT()?"Nada encontrado":"Nothing found"}</p>`;
    grafico(base);
  };
  $$("#pubTools button").forEach(b=>b.onclick=()=>{$$("#pubTools button").forEach(x=>x.classList.remove("on"));b.classList.add("on");filt=b.dataset.f;renderPubs()});
  const qi=$("#pubQ"); if(qi) qi.oninput=()=>{q=qi.value; if(q&&filt==="sel"){filt="all";$$("#pubTools button").forEach(x=>x.classList.toggle("on",x.dataset.f==="all"))} renderPubs()};
  renderPubs();
})();

// orientações: busca + filtros (situação, nível, período) + "ver mais"
(function(){
  const sec=document.getElementById("orientacoes"); if(!sec||!sec.querySelector(".oc-grid")) return;
  const itens=[...sec.querySelectorAll(".oc")], cont=sec.querySelector(".or-count"), mais=sec.querySelector(".or-more"), q=sec.querySelector(".or-q");
  const f={st:"",lv:"",p:"",a:""}; let lim=12;
  const pt=()=>document.documentElement.lang==="pt-BR";
  const sa=t=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  function aplica(){
    const t=sa(q.value.trim()); let k=0, tot=0;
    itens.forEach(li=>{
      const ok=(!f.st||li.dataset.st===f.st)&&(!f.lv||li.dataset.lv===f.lv)&&(!f.p||li.dataset.p===f.p)&&(!f.a||li.dataset.a===f.a)&&(!t||li.dataset.q.includes(t));
      if(ok){tot++; li.dataset.n=tot; let nb=li.querySelector(".oc-n"); if(!nb){nb=document.createElement("span");nb.className="oc-n";li.querySelector(".oc-top").prepend(nb)} nb.textContent=tot;}
      li.hidden=!ok||++k>lim&&ok;
      if(!ok) k--;
    });
    cont.textContent=pt()?`${tot} ${tot===1?"orientação":"orientações"}`:`${tot} supervision${tot===1?"":"s"}`;
    mais.hidden=tot<=lim;
    mais.querySelector("button").textContent=pt()?`Ver mais ${tot-lim} ↓`:`Show ${tot-lim} more ↓`;
  }
  sec.querySelectorAll(".or-tools button").forEach(b=>b.onclick=()=>{
    const g=Object.keys(b.dataset)[0], v=b.dataset[g];
    f[g]=f[g]===v&&g!=="st"?"":v;
    sec.querySelectorAll(`.or-tools button[data-${g}]`).forEach(x=>x.classList.toggle("on",x.dataset[g]===f[g]&&(g==="st"||f[g]!=="")));
    lim=12; aplica();
  });
  q.oninput=()=>{lim=12;aplica()};
  mais.querySelector("button").onclick=()=>{lim=1e9;aplica()};
  document.addEventListener("fz-lang",aplica);
  // cartões de números: aplicam o filtro e rolam até a lista
  const marca=()=>{
    sec.querySelectorAll(".or-tools button").forEach(x=>{const g=Object.keys(x.dataset)[0];x.classList.toggle("on",x.dataset[g]===f[g]&&(g==="st"||f[g]!==""))});
    sec.querySelectorAll(".sup button").forEach(x=>x.classList.toggle("on",x.dataset.st===f.st&&x.dataset.lv===f.lv));
  };
  sec.querySelectorAll(".sup button").forEach(b=>b.onclick=()=>{
    f.st=b.dataset.st; f.lv=b.dataset.lv; f.p=""; f.a=""; q.value=""; lim=1e9; marca(); aplica();
    sec.querySelector(".or-tools").scrollIntoView({behavior:"smooth",block:"start"});
  });
  sec.querySelectorAll(".or-tools button").forEach(b=>b.addEventListener("click",marca));
  aplica();

  // ---- grafo das orientações: ilhas por área ou por tipo; bolinhas = alunos ----
  const svg=sec.querySelector(".or-graf svg"), tip=sec.querySelector(".or-graf .rd-tip"); if(!svg) return;
  const NS="http://www.w3.org/2000/svg";
  const txt=(el,s)=>el.querySelector(s)?el.querySelector(s).cloneNode(true):null;
  const nomeDe=(lista,k)=>{const b=sec.querySelector(`.or-tools button[data-${lista}="${k}"]`);return b?[...b.querySelectorAll(pt()?".pt":".en")].map(x=>x.textContent).join(""):k};
  const COR={doutorado:"#8e96c8",mestrado:"#c9909f",tcc:"#d4a57e",iniciacao_cientifica:"#8fbaa0",especializacao:"#8eaacb",outros:"#d6bd72",
             edu:"#8e96c8",saude:"#c9909f",robo:"#d4a57e",ia:"#8eaacb",img:"#8fbaa0",soft:"#d6bd72",def:"#cdcdd4",outrosA:"#cdcdd4"};
  const cor=k=>COR[k]||"#cdcdd4";
  const alunos=itens.map((li,i)=>({i,li,a:li.dataset.a,lv:li.dataset.lv,st:li.dataset.st,
    nome:li.querySelector("b").textContent,tit:li.querySelector("p"),ano:li.querySelector(".oc-yr").textContent}));
  let modo=location.search.includes("og=lv")?"lv":"a";
  sec.querySelectorAll(".or-gmode button").forEach(x=>x.classList.toggle("on",x.dataset.g===modo));
  function desenha(){
    const chave=modo==="a"?"a":"lv", outra=modo==="a"?"lv":"a";
    const grupos=[...new Set(alunos.map(x=>x[chave]))].map(g=>({g,m:alunos.filter(x=>x[chave]===g)}))
      .sort((A,B)=>B.m.length-A.m.length);
    const rr=11, passo=2*rr+5;
    grupos.forEach((G,k)=>{   // girassol: pontos espalhados por igual dentro do círculo
      G.m.sort((x,y)=>x.i-y.i);   // mesma ordem da lista: a bolinha k é o k-ésimo cartão ao filtrar o grupo
      G.pts=G.m.map((x,j)=>{const r=passo*.62*Math.sqrt(j+.5),t=j*2.39996;return [r*Math.cos(t),r*Math.sin(t)]});
      G.R=passo*.62*Math.sqrt(G.m.length)+rr+16;
    });
    // ilhas em linhas (como texto): sem sobreposição e com espaço para o rótulo de cada uma
    const LARG=Math.max(1000,...grupos.map(G=>2*G.R)), linhas=[[]]; let w=0;
    grupos.forEach(G=>{const lw=Math.max(2*G.R,nomeDe(chave,G.g).length*8.2+30);G.lw=lw;
      if(w+lw>LARG&&linhas[linhas.length-1].length){linhas.push([]);w=0} linhas[linhas.length-1].push(G); w+=lw+34});
    let y=0;
    linhas.forEach(L=>{const h=Math.max(...L.map(G=>G.R)), tot=L.reduce((s,G)=>s+G.lw,0)+34*(L.length-1); let x=-tot/2;
      L.forEach(G=>{G.x=x+G.lw/2;G.y=y+34+h;x+=G.lw+34}); y+=2*h+56});
    const x0=Math.min(...grupos.map(G=>G.x-G.lw/2))-10,x1=Math.max(...grupos.map(G=>G.x+G.lw/2))+10,
          y0=Math.min(...grupos.map(G=>G.y-G.R))-40,y1=Math.max(...grupos.map(G=>G.y+G.R))+16;
    svg.setAttribute("viewBox",`${x0} ${y0} ${x1-x0} ${y1-y0}`);
    svg.innerHTML="";
    const el=(t,at,pai=svg)=>{const e=document.createElementNS(NS,t);for(const k in at)e.setAttribute(k,at[k]);pai.appendChild(e);return e};
    grupos.forEach(G=>{
      const g=el("g",{class:"og-ilha",tabindex:0});
      el("circle",{cx:G.x,cy:G.y,r:G.R,style:`--c:${cor(G.g==="outros"&&chave==="a"?"outrosA":G.g)}`},g);
      const t=el("text",{x:G.x,y:G.y-G.R-10,"text-anchor":"middle",class:"og-t"},g);
      t.textContent=`${nomeDe(chave,G.g).replace(/\s*\d+$/,"")} · ${G.m.length}`;
      g.onclick=()=>{f.st="";f.lv="";f.a="";f.p="";q.value="";f[chave]=G.g;lim=1e9;marca();aplica();sec.querySelector(".or-count").scrollIntoView({behavior:"smooth",block:"start"})};
      G.m.forEach((x,j)=>{
        const [px,py]=G.pts[j];
        const c=el("circle",{cx:G.x+px,cy:G.y+py,r:x.lv==="doutorado"?rr+3:x.lv==="mestrado"?rr+1.5:rr,class:"og-n"+(x.st==="and"?" and":""),style:`--c:${cor(x[outra]==="outros"&&outra==="a"?"outrosA":x[outra])}`});
        const nt=el("text",{x:G.x+px,y:G.y+py,dy:".35em","text-anchor":"middle",class:"og-num"});nt.textContent=j+1;
        c.addEventListener("pointerenter",()=>{
          tip.innerHTML=`<b>${j+1}. ${x.nome}</b><span>${nomeDe("lv",x.lv).replace(/\s*\d+$/,"")} · ${x.ano}${x.st==="and"?(pt()?" · em andamento":" · in progress"):""}</span><span class="tt"></span>`;
          tip.querySelector(".tt").textContent=x.tit.textContent; tip.hidden=false;
          const r=svg.getBoundingClientRect(),w=svg.parentNode.getBoundingClientRect(),k=r.width/(x1-x0);
          tip.style.left=Math.max(4,Math.min(w.width-tip.offsetWidth-4,(G.x+px-x0)*k+r.left-w.left-tip.offsetWidth/2))+"px";
          tip.style.top=Math.max(4,(G.y+py-y0)*k+r.top-w.top-tip.offsetHeight-14)+"px";
        });
        c.addEventListener("pointerleave",()=>tip.hidden=true);
        c.addEventListener("click",ev=>{ev.stopPropagation();f.st="";f.lv="";f.a="";f.p="";q.value="";lim=1e9;marca();aplica();
          x.li.scrollIntoView({behavior:"smooth",block:"center"});x.li.classList.remove("flash");void x.li.offsetWidth;x.li.classList.add("flash")});
      });
    });
    // legenda das cores das bolinhas
    const leg=sec.querySelector(".or-gcores")||sec.querySelector(".or-graf").insertBefore(document.createElement("div"),sec.querySelector(".or-gleg"));
    leg.className="or-gcores";
    leg.innerHTML=[...new Set(alunos.map(x=>x[outra]))].map(k=>`<span><i style="background:${cor(k==="outros"&&outra==="a"?"outrosA":k)}"></i>${nomeDe(outra,k).replace(/\s*\d+$/,"")}</span>`).join("")
      +`<span><i class="and"></i>${pt()?"em andamento":"in progress"}</span>`;
  }
  sec.querySelectorAll(".or-gmode button").forEach(b=>b.onclick=()=>{modo=b.dataset.g;sec.querySelectorAll(".or-gmode button").forEach(x=>x.classList.toggle("on",x===b));desenha()});
  document.addEventListener("fz-lang",desenha);
  desenha();
})();

/* rodapé: data da última execução do robô de atualização (GitHub Actions) */
(()=>{
  const el=document.getElementById("autoUpd"); if(!el) return;
  const url="https://api.github.com/repos/fzampirolli/fzampirolli.github.io/actions/workflows/atualizar.yml/runs?per_page=1&status=success";
  fetch(url).then(r=>r.ok?r.json():Promise.reject()).then(j=>{
    const run=(j.workflow_runs||[])[0]; if(!run) return;
    const d=new Date(run.updated_at), dias=Math.floor((Date.now()-d)/864e5);
    const pt=d.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric"}), en=d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    const ha=dias<1?["hoje","today"]:dias<2?["ontem","yesterday"]:[`há ${dias} dias`,`${dias} days ago`];
    el.querySelector(".when").innerHTML=` · <a href="${run.html_url}" target="_blank" rel="noopener"><span class="pt">última em ${pt} (${ha[0]})</span><span class="en">last run ${en} (${ha[1]})</span></a>`;
  }).catch(()=>{});
})();
