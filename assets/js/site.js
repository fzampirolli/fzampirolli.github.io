(function(){
  const root=document.documentElement, $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const isPT=()=>root.lang==="pt-BR";

  // language
  const langBtn=$("#langBtn");
  if(langBtn) langBtn.onclick=()=>{root.lang=isPT()?"en":"pt-BR";try{localStorage.setItem("fz-lang",root.lang)}catch(e){}; renderPubs&&renderPubs();document.dispatchEvent(new Event("fz-lang"));};
  // theme
  const themeBtn=$("#themeBtn");
  const setIcon=()=>{if(themeBtn)themeBtn.textContent=root.dataset.theme==="dark"?"☀️":"🌙"};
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
  doi     = {10.1002/cae.70132}
}`;
  const cb=$("#citeBtn");
  if(cb) cb.onclick=async()=>{try{await navigator.clipboard.writeText(bib);toast(isPT()?"BibTeX copiado! 📋":"BibTeX copied! 📋")}catch(e){prompt("BibTeX",bib)}};

  // publications
  const list=$("#pubList"); let filt="sel", q="";
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  var renderPubs=window.renderPubs=function(){
    if(!list||!window.PUBS) return;
    const qq=q.toLowerCase();
    const items=PUBS.filter(p=>(filt==="all"||(filt==="sel"?p.s:p.k===filt)) && (!qq||(p.t+" "+p.a+" "+p.v).toLowerCase().includes(qq)));
    let html="", yr=null;
    for(const p of items){
      if(p.y!==yr){yr=p.y; html+=`<div class="pyear">${yr}</div>`}
      const local=p.d==="10.1002/cae.70132"?` · <a href="publications/2025-intelligent-feedback/">📄 ${isPT()?"PDF e detalhes":"PDF & details"}</a>`:"";
      html+=`<div class="pub ${p.k}"><b>${p.s?'<span class="star">★</span> ':''}${esc(p.t)}</b><span>${esc(p.a)}${p.v?" · <i>"+esc(p.v)+"</i>":""}</span>${p.d?`<a href="https://doi.org/${esc(p.d)}">doi:${esc(p.d)}</a>`:""}${local}</div>`;
    }
    list.innerHTML=html||`<p style="text-align:center;color:var(--muted)">${isPT()?"Nada encontrado 🤔":"Nothing found 🤔"}</p>`;
  };
  $$("#pubTools button").forEach(b=>b.onclick=()=>{$$("#pubTools button").forEach(x=>x.classList.remove("on"));b.classList.add("on");filt=b.dataset.f;renderPubs()});
  const qi=$("#pubQ"); if(qi) qi.oninput=()=>{q=qi.value; if(q&&filt==="sel"){filt="all";$$("#pubTools button").forEach(x=>x.classList.toggle("on",x.dataset.f==="all"))} renderPubs()};
  renderPubs();
})();

// orientações: filtro por nível e "ver todas"
(function(){
  const sec=document.getElementById("orientacoes"); if(!sec) return;
  const lista=sec.querySelector(".or-done"), mais=sec.querySelector(".or-more");
  if(!lista) return;
  sec.querySelectorAll(".or-f button").forEach(b=>b.onclick=()=>{
    sec.querySelectorAll(".or-f button").forEach(x=>x.classList.toggle("on",x===b));
    const lv=b.dataset.lv;
    lista.querySelectorAll("li").forEach(li=>li.hidden=!!lv&&li.dataset.lv!==lv);
    lista.classList.toggle("curto",!lv&&!lista.dataset.aberta);
    if(mais) mais.hidden=!!lv||!!lista.dataset.aberta;
  });
  if(mais) mais.querySelector("button").onclick=()=>{lista.dataset.aberta=1;lista.classList.remove("curto");mais.hidden=true};
})();
