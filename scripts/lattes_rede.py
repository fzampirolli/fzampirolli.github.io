"""
Rede de coautoria e nomes a partir do currículo Lattes (JSON do coletar_lattes.py).

Copiado de vcad-site/producao/gerar_dados.py (mesma lógica do grafo de colaborações do
scriptLattes, Mena-Chalco & Cesar-Jr, 2009): coautores unidos por último sobrenome + inicial,
comunidades por modularidade (networkx).
"""
import re

from coletar_lattes import norm

try:
    import networkx as nx
    from networkx.algorithms.community import greedy_modularity_communities
except ImportError:
    nx = None

VAZIAS = set("""a o os as um uma uns umas de da do das dos e em no na nos nas por para pelo pela pelos pelas com sem
sobre entre ao aos à às que se sua seu suas seus como mais menos ou the of and in on for to with from by an at using
based via its into new towards toward study estudo analise analisis analysis approach method methods metodo
proposta sistema sistemas system systems uso aplicacao application applications abordagem utilizando partir caso
case un una el la los las del para en y desenvolvimento development avaliacao evaluation modelo model models""".split())

PARTICULAS = {"de", "da", "do", "das", "dos", "e", "del", "van", "von"}

SUFIXOS = {"junior", "jr", "filho", "neto", "sobrinho"}

def chave_pessoa(nome):
    """'ZAMPIROLLI, Francisco de Assis', 'Zampirolli, F. A.', 'F. A. Zampirolli' -> 'zampirolli|f'.
    Último sobrenome + inicial do primeiro nome: une variações de citação da mesma pessoa."""
    nome = (nome or "").strip().strip(".;")
    if not nome:
        return None
    if "," in nome:
        sobrenome, dados = nome.split(",", 1)
    else:
        partes = nome.split()
        sobrenome, dados = partes[-1], " ".join(partes[:-1])
    sob = [t for t in norm(sobrenome).split() if t not in PARTICULAS]
    while len(sob) > 1 and sob[-1] in SUFIXOS:
        sob.pop()
    ini = norm(dados).replace(" ", "")[:1]
    if not sob or not ini:
        return None
    return f"{sob[-1]}|{ini}"

def nome_legivel(cru):
    """'ZAMPIROLLI, FRANCISCO DE ASSIS' -> 'Francisco de Assis Zampirolli';
    'BROENS, M. C' -> 'M. C. Broens'; remove '(Org.)'."""
    cru = re.sub(r"\([^)]*\)", " ", cru or "").strip().strip(";")
    if "," in cru:
        sob, dados = (x.strip() for x in cru.split(",", 1))
        cru = f"{dados} {sob}".strip()
    out = []
    toks = cru.replace(".", ". ").split()
    for i, t in enumerate(toks):
        longe = 0 < i < len(toks) - 1 and len(toks[i - 1]) > 2 and len(toks[i + 1]) > 2
        if t == "e" or (t == "E" and longe):                           # "Oliveira e Silva", "Paiares E Silva"
            out.append("e")
        elif re.fullmatch(r"[A-Za-zÀ-ÿ]\.?", t):                     # inicial
            out.append(t[0].upper() + ".")
        elif t.lower() in {"de", "da", "do", "das", "dos"}:
            out.append(t.lower())
        elif t.isupper() or t.islower():
            out.append("-".join(x[:1].upper() + x[1:].lower() for x in t.split("-")))
        else:
            out.append(t)
    return " ".join(out)

def caixa_alta(t):
    """True se o texto está (quase) todo em maiúsculas."""
    letras = [c for c in t or "" if c.isalpha()]
    return bool(letras) and sum(c.isupper() for c in letras) / len(letras) > .8


def titulo_legivel(t):
    """Títulos todos em caixa alta viram frase: 'O ARDUINO COMO...' -> 'O arduino como...'."""
    t = re.sub(r"\s+", " ", (t or "")).strip()
    if caixa_alta(t):
        t = t[:1].upper() + t[1:].lower()
    return t

def ano(item, *chaves):
    for k in chaves:
        v = item.get(k)
        try:
            return int(str(v)[:4])
        except (TypeError, ValueError):
            continue
    return None

def rede_ego(d, mid, tipos, chaves_membro, nomes_membro):
    """Todos os coautores de um docente, agrupados em: vcad (docentes do laboratório),
    aluno (orientandos do próprio docente, casados pelo nome) e ext (demais)."""
    proprio = chaves_membro[mid]
    outros_vcad = {k: m for m, ks in chaves_membro.items() if m != mid for k in ks}
    alunos, ids = {}, {}   # ids: chave da pessoa -> {ID Lattes: vezes}
    for grupo in ("concluidas", "em_andamento"):
        for itens in d["orientacoes"][grupo].values():
            for o in itens:
                k = chave_pessoa(o.get("orientando"))
                if k:
                    alunos.setdefault(k, o["orientando"].strip())
                    if re.fullmatch(r"\d{16}", o.get("id_lattes") or ""):
                        ids.setdefault(k, {}).setdefault(o["id_lattes"], 0)
                        ids[k][o["id_lattes"]] += 1
    pessoas, vistos, pares, palavras, grafia = {}, set(), {}, {}, {}
    for itens in tipos.values():
        for it in itens:
            titulo = norm(it.get("titulo"))
            if titulo in vistos:          # a mesma obra listada duas vezes no Lattes
                continue
            vistos.add(titulo)
            a = ano(it, "ano")
            ja = set()
            autores = it.get("coautores") or [{"nome": x, "id": ""} for x in (it.get("autores") or "").split(";")]
            for au in autores:
                cru = au["nome"]
                k = chave_pessoa(cru)
                if not k or k in proprio or k in ja:
                    continue
                ja.add(k)
                if re.fullmatch(r"\d{16}", au.get("id") or "") and au["id"] != mid:
                    ids.setdefault(k, {}).setdefault(au["id"], 0)
                    ids[k][au["id"]] += 1
                p = pessoas.setdefault(k, {"c": 0, "a0": a, "a1": a, "nomes": []})
                p["c"] += 1
                p["nomes"].append(cru.strip())
                if a:
                    p["a0"] = min(p["a0"] or a, a)
                    p["a1"] = max(p["a1"] or a, a)
            ks = sorted(ja)
            termos = set()
            for orig in re.findall(r"\w+", (it.get("titulo") or "").lower()):
                w = norm(orig)
                if len(w) > 3 and w not in VAZIAS and not w.isdigit():
                    termos.add(w)
                    grafia.setdefault(w, {}).setdefault(orig, 0)
                    grafia[w][orig] += 1
            for k in ks:
                cont = palavras.setdefault(k, {})
                for w in termos:
                    cont[w] = cont.get(w, 0) + 1
            for i in range(len(ks)):
                for j in range(i + 1, len(ks)):
                    pares[(ks[i], ks[j])] = pares.get((ks[i], ks[j]), 0) + 1
    lista, grupos = [], {"vcad": 0, "aluno": 0, "ext": 0}
    chave_de = {}
    for k, p in pessoas.items():
        g = "vcad" if k in outros_vcad else "aluno" if k in alunos else "ext"
        grupos[g] += 1
        if g == "vcad":
            nome = nomes_membro[outros_vcad[k]]
        elif g == "aluno":
            nome = nome_legivel(alunos[k])
        else:
            nome = max((nome_legivel(n) for n in p["nomes"]), key=len)
        reg = {"n": nome, "c": p["c"], "g": g, "a0": p["a0"], "a1": p["a1"]}
        if g == "vcad":                                   # L: ID Lattes (link para o currículo e foto)
            reg["L"] = outros_vcad[k]
        elif k in ids:
            reg["L"] = max(ids[k], key=ids[k].get)
        chave_de[id(reg)] = k
        lista.append(reg)
    lista.sort(key=lambda r: (-r["c"], r["n"]))
    # comunidades de coautoria: o próprio docente fica de fora (ele liga todo mundo e
    # dominaria o agrupamento); quem só publicou com o docente fica no grupo -1
    comunidades = []
    pos = {chave_de[id(r)]: i for i, r in enumerate(lista)}
    for r in lista:
        r["k"] = -1
    if nx is not None and pares:
        G = nx.Graph()
        for (a, b), w in pares.items():
            G.add_edge(a, b, weight=w)
        comms = greedy_modularity_communities(G, weight="weight")
        comms = sorted(comms, key=lambda cm: (-sum(lista[pos[x]]["c"] for x in cm), -len(cm), min(cm)))   # min: desempate estável
        for k, cm in enumerate(comms):
            membros_cm = sorted((lista[pos[x]] for x in cm), key=lambda r: (-r["c"], r["n"]))
            for r in membros_cm:
                r["k"] = k
            # tema: palavras mais frequentes nos títulos das publicações com essa comunidade
            soma = {}
            for x in cm:
                for w, q in palavras.get(x, {}).items():
                    soma[w] = soma.get(w, 0) + q
            temas = [max(grafia[w], key=grafia[w].get) for w, q in sorted(soma.items(), key=lambda t: (-t[1], t[0])) if q > 1][:3]
            comunidades.append({"k": k, "rotulo": membros_cm[0]["n"], "n": len(cm), "temas": temas})
    # ligações entre coautores (índices em "todos")
    arestas = sorted([pos[a], pos[b], w] for (a, b), w in pares.items())
    return {"total": len(lista), "grupos": grupos, "todos": lista, "comunidades": comunidades, "arestas": arestas}
