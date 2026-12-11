#!/usr/bin/env python3
"""
Atualiza index.html e assets/js/pubs.js a partir de fontes públicas.

Uso: python3 scripts/gerar.py [--rtf ARQUIVO.rtf] [--sem-rede-lattes]

Fontes:
  Lattes   RTF baixado do próprio currículo (mais atual) ou, sem RTF, a API pública
           do Lattes (scripts/coletar_lattes.py, a mesma do vcad-site). A API só mostra
           o que já foi enviado ao CNPq.
  OpenAlex lista de publicações (pelo ORCID).
  Scholar  citações e h-index (se o Google bloquear, mantém os números atuais).
  SIGAA    disciplinas ministradas (portal público do docente).

Só reescreve os trechos entre <!--AUTO:nome--> e <!--/AUTO:nome--> do index.html.
Se uma fonte falhar, o trecho dela fica como está.
"""
import html, json, os, re, subprocess, sys, tempfile, unicodedata, urllib.request
from collections import Counter, OrderedDict
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(RAIZ, "index.html")
PUBS = os.path.join(RAIZ, "assets", "js", "pubs.js")
REDE = os.path.join(RAIZ, "assets", "js", "rede.js")
VISION = "https://vision.ufabc.edu.br"
LATTES_ID = "4127260763254001"
ORCID = "0000-0002-7707-1793"
SCHOLAR = "9jboxEoAAAAJ"
SIAPE = "1600876"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def log(*a):
    print("  ", *a)


def get(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "ignore")


def norm(t):
    t = unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def esc(t):
    return html.escape(str(t), quote=False)


def bi(pt, en=None):
    en = pt if en is None else en
    return f'<span class="pt">{pt}</span><span class="en">{en}</span>'


def troca(doc, nome, novo):
    a, b = f"<!--AUTO:{nome}-->", f"<!--/AUTO:{nome}-->"
    i, j = doc.index(a) + len(a), doc.index(b)
    return doc[:i] + novo + doc[j:]


def trecho(doc, nome):
    a, b = f"<!--AUTO:{nome}-->", f"<!--/AUTO:{nome}-->"
    return doc[doc.index(a) + len(a):doc.index(b)]


# ------------------------------------------------------------------ Lattes
def lattes_rtf(caminho):
    """Lê o RTF exportado pelo Lattes (convertido para texto com o LibreOffice)."""
    tmp = tempfile.mkdtemp()
    subprocess.run(["soffice", "--headless", "--convert-to", "txt:Text", "--outdir", tmp, caminho],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)
    txt = open(os.path.join(tmp, os.path.splitext(os.path.basename(caminho))[0] + ".txt"), encoding="utf-8").read()
    linhas = txt.splitlines()
    d = {"fonte": "RTF", "premios": [], "conc": Counter(), "and": Counter(), "bancas": Counter(), "softwares": 0}
    m = re.search(r"Curriculum Vitae\s*\n\s*([A-Za-zç]+/\d{4})", txt)
    d["data"] = m.group(1) if m else ""
    # prêmios: linhas "AAAA<TAB>descrição" depois do título da seção
    i = next(k for k, l in enumerate(linhas) if l.strip() == "Prêmios e títulos")
    for l in linhas[i + 1:]:
        if l.startswith("____"):
            break
        m = re.match(r"^(\d{4})\t(.+)$", l)
        if m:
            d["premios"].append({"ano": m.group(1), "descricao": m.group(2).strip()})
    d["lista"] = orientacoes_rtf(linhas)
    # totais de produção
    for l in linhas:
        m = re.match(r"^(.*?)\.*\t(\d+)\s*$", l)
        if not m:
            continue
        rot, n = m.group(1), int(m.group(2))
        tipo = ("mestrado" if "dissertação" in rot else "doutorado" if "tese" in rot else
                "especializacao" if "aperfeiçoamento" in rot else "tcc" if "trabalho de conclusão de curso" in rot else
                "iniciacao_cientifica" if "iniciação científica" in rot else "outros")
        if rot.startswith("Orientação concluída"):
            d["conc"][tipo] += n
        elif rot.startswith("Orientação em andamento"):
            d["and"][tipo] += n
        elif rot.startswith("Participação em banca"):
            chave = {"(mestrado)": "mestrado", "(doutorado)": "doutorado", "(graduação)": "graduacao",
                     "(professor titular)": "titular", "(livre-docência)": "livre_docencia",
                     "(concurso público)": "concurso"}
            for k, v in chave.items():
                if k in rot:
                    d["bancas"][v] += n
        elif rot.startswith("Programa de computador registrado"):
            d["softwares"] += n
    return d


NIVEIS = [  # (cabeçalho no RTF, chave, rótulo pt, en)
    ("Teses de doutorado", "doutorado", "Doutorado", "PhD"),
    ("Dissertações de mestrado", "mestrado", "Mestrado", "MSc"),
    ("Monografias de conclusão de curso de aperfeiçoamento", "especializacao", "Especialização", "Specialization"),
    ("Trabalhos de conclusão de curso de graduação", "tcc", "TCC", "BSc thesis"),
    ("Iniciação científica", "iniciacao_cientifica", "Iniciação científica", "Undergrad research"),
    ("Orientação de outra natureza", "outros", "Outras", "Other"),
]
SIGLAS = {"Universidade Federal do ABC": "UFABC", "Serviço Nacional de Aprendizagem Comercial": "Senac", "Centro Universitário Senac": "Senac",
          "Conselho Nacional de Desenvolvimento Científico e Tecnológico": "CNPq", "Coordenação de Aperfeiçoamento de Pessoal de Nível Superior": "CAPES",
          "Financiadora de Estudos e Projetos": "FINEP", "Fundação de Amparo à Pesquisa do Estado de São Paulo": "FAPESP"}


def separa_nome(txt):
    """'Carlos M. Takara; Ana B. Silva. Título do trabalho' -> (nomes, título): corta no 1º '. ' que não segue uma inicial."""
    for i in range(len(txt) - 1):
        if txt[i] == "." and txt[i + 1] == " ":
            palavra = txt[:i].replace(";", " ").split()[-1] if txt[:i].split() else ""
            if len(palavra) > 1:
                return txt[:i].strip(), txt[i + 2:].strip()
    return "", txt


def orientacoes_rtf(linhas):
    out, estado, nivel = [], None, None
    for l in linhas:
        t = l.strip()
        if t == "Orientações e supervisões concluídas":
            estado = "conc"; continue
        if t == "Orientações e supervisões em andamento":
            estado = "and"; continue
        if estado and t.startswith("Demais trabalhos") or t == "Eventos":
            if estado: break
        if not estado:
            continue
        cab = next((n for n in NIVEIS if t.startswith(n[0])), None)
        if cab and not t[0].isdigit():
            nivel = cab[1]; continue
        m = re.match(r"^\d+\. (.+?)\. (\d{4})\. ([^-]+?) - (.+)$", t)
        if not (m and nivel):
            continue
        nome, titulo = separa_nome(m.group(1))
        resto = m.group(4)
        inst, _, ag = resto.partition(". Inst. financiadora: ")
        inst, ag = inst.strip().rstrip("."), ag.strip().rstrip(".")
        out.append({"estado": estado, "nivel": nivel, "nome": nome, "titulo": titulo, "ano": int(m.group(2)),
                    "inst": SIGLAS.get(inst, inst), "agencia": SIGLAS.get(ag, ag)})
    return out


def lattes_api():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import coletar_lattes as C
    tmp = tempfile.mkdtemp()
    cv, _ = C.coletar(LATTES_ID, tmp)
    d = {"fonte": "API", "data": cv["informacoes_pessoais"]["atualizacao_cv"], "premios": cv["premios_titulos"],
         "conc": Counter({k: len(v) for k, v in cv["orientacoes"]["concluidas"].items()}),
         "and": Counter({k: len(v) for k, v in cv["orientacoes"]["em_andamento"].items()}),
         "bancas": Counter(), "softwares": len(cv["patentes_registros"]["programas_computador"])}
    pb = cv["producao_bibliografica"]
    d["pubs"] = sum(len(pb.get(k, [])) for k in ("artigos_periodicos", "trabalhos_completos_congressos", "livros_publicados", "capitulos_livros"))
    d["lista"] = [{"estado": "conc" if est == "concluidas" else "and", "nivel": niv, "nome": o.get("orientando", ""),
                   "titulo": o.get("titulo", ""), "ano": int(o.get("ano") or 0), "inst": "", "agencia": SIGLAS.get(o.get("agencia", ""), o.get("agencia", ""))}
                  for est, grupos in cv["orientacoes"].items() for niv, lst in grupos.items() for o in lst]
    raiz = C.Api(LATTES_ID, os.path.join(tmp, "b")).xml("bancas")
    tags = Counter(e.tag for e in raiz.iter()) if raiz is not None else Counter()
    d["bancas"].update({"mestrado": tags["PARTICIPACAO-EM-BANCA-DE-MESTRADO"],
                        "doutorado": tags["PARTICIPACAO-EM-BANCA-DE-DOUTORADO"],
                        "graduacao": tags["PARTICIPACAO-EM-BANCA-DE-GRADUACAO"],
                        "titular": tags["BANCA-JULGADORA-PARA-PROFESSOR-TITULAR"],
                        "livre_docencia": tags["BANCA-JULGADORA-PARA-LIVRE-DOCENCIA"],
                        "concurso": tags["BANCA-JULGADORA-PARA-CONCURSO-PUBLICO"]})
    return d


# textos revisados dos prêmios já conhecidos: (ano, início normalizado) -> (título pt, en, detalhe pt, en)
PREMIOS = {
    ("2024", "melhor artigo"): ("Melhor artigo · EduComp", "Best paper · EduComp",
                                "A Practical Digital Image Processing Course with morph.py", "A Practical Digital Image Processing Course with morph.py"),
    ("2020", "mencao honrosa pelo prototipo"): ("Menção honrosa · Apps.edu (WCBIE)", "Honorable mention · Apps.edu (WCBIE)",
                                "Reconhecimento facial para validar o aluno em questionários do Moodle", "Face recognition to validate students in Moodle quizzes"),
    ("2019", "2o lugar com o projeto"): ("2º lugar · Workshop de Inovação CAPES/EaD", "2nd place · CAPES Distance Education Innovation Workshop",
                                "Aplicativos acessíveis para alunos com deficiência visual e auditiva", "Accessible apps for visually and hearing-impaired students"),
    ("2018", "mencao honrosa ao trabalho"): ("Menção honrosa · WEI/SBC", "Honorable mention · WEI/SBC",
                                "Reestruturação de disciplinas de Computação segundo as DCN de 2016", "Restructuring CS course descriptions under Brazil's 2016 curriculum guidelines"),
    ("2014", "segundo lugar no eixo"): ("2º lugar · Simpósio de Iniciação Científica da UFABC", "2nd place · UFABC Undergraduate Research Symposium",
                                "Correção automática de testes com processamento de imagem e vídeo no Android", "Automatic test grading with image and video processing on Android"),
    ("2010", "primeiro lugar dos temas"): ("1º lugar · Congresso Paulista de Otorrinolaringologia", "1st place · São Paulo Otolaryngology Congress",
                                "Modelo biomecânico computadorizado aplicado em laringes", "Computerized biomechanical model applied to larynges"),
    ("1996", "primeiro lugar no concurso"): ("1º lugar · Concurso de Software do IME-USP", "1st place · IME-USP Software Contest",
                                "Extensão da MMach, toolbox de morfologia matemática", "Extension of MMach, a mathematical morphology toolbox"),
}


def item_premio(ano, tpt, ten, dpt, den, cls=""):
    return (f'      <li class="reveal{cls}"><span class="yr">{ano}</span><div class="box"><b>{bi(tpt, ten)}</b>'
            f'<small>{bi(dpt, den)}</small></div></li>\n')


def html_premios(premios):
    inov = [p for p in premios if norm(p["descricao"]).startswith("premio ufabc de inovacao")]
    outros = [p for p in premios if p not in inov]
    blocos = []  # (ano de ordenação, html)
    for p in outros:
        chave = next((k for k in PREMIOS if k[0] == p["ano"] and norm(p["descricao"]).startswith(k[1])), None)
        if chave:
            blocos.append((int(p["ano"]), item_premio(p["ano"], *PREMIOS[chave])))
        else:  # prêmio novo: "Nome, Entidade." -> título = entidade, detalhe = nome
            desc = p["descricao"].rstrip(".")
            nome, _, ent = desc.rpartition(", ")
            nome, ent = (nome or desc), (ent if nome else "")
            blocos.append((int(p["ano"]), item_premio(p["ano"], esc(ent or nome), esc(ent or nome),
                                                       esc(nome if ent else ""), esc(nome if ent else ""))))
    if inov:
        anos = sorted({int(p["ano"]) for p in inov})
        softs = []
        for p in sorted(inov, key=lambda p: p["ano"]):
            m = re.search(r"software:?\s*(.+?)(?:\s+-\s+|,\s*UFABC|\.$)", p["descricao"])
            nome = (m.group(1) if m else p["descricao"]).strip()
            nome = re.sub(r"\s+em python$", " Python", nome)
            softs.append(f"{nome} ({p['ano']})")
        faixa = f"{anos[0]}<br>–{anos[-1]}" if len(anos) > 1 else str(anos[0])
        lista = ", ".join(esc(s) for s in softs)
        blocos.append((anos[-1] + 0.5, item_premio(faixa, f"Prêmio UFABC de Inovação · {len(inov)} vezes",
                                                   f"UFABC Innovation Award · {len(inov)} times", lista, lista, " big")))
    blocos.sort(key=lambda b: -b[0])
    return "\n" + "".join(h for _, h in blocos)


def html_orientacoes(L):
    c, a, b = L["conc"], L["and"], L["bancas"]
    cards = [(c["mestrado"], "mestrados concluídos", "MSc completed"),
             (c["iniciacao_cientifica"], "iniciações científicas", "undergrad research"),
             (c["tcc"], "TCCs", "BSc theses"),
             (c["especializacao"], "especializações", "specializations")]
    h = '<div class="sup reveal">\n'
    for n, pt, en in cards:
        h += f'      <div><b>{n}</b>{bi(pt, en)}</div>\n'
    h += f'      <div class="now"><b>{a["doutorado"]} + {a["mestrado"]}</b>{bi("doutorados + mestrados em andamento", "PhD + MSc in progress")}</div>\n    </div>\n'
    partes_pt, partes_en = [], []
    for k, pt, en in [("mestrado", "de mestrado", "MSc"), ("doutorado", "de doutorado", "PhD"), ("graduacao", "de graduação", "BSc"),
                      ("titular", "de professor titular", "full-professor"), ("livre_docencia", "de livre-docência", "habilitation (livre-docência)")]:
        if b[k]:
            partes_pt.append(f"{b[k]} {pt}")
            partes_en.append(f"{b[k]} {en}")
    if partes_pt:
        jpt = ", ".join(partes_pt[:-1]) + " e " + partes_pt[-1] if len(partes_pt) > 1 else partes_pt[0]
        jen = ", ".join(partes_en[:-1]) + " and " + partes_en[-1] if len(partes_en) > 1 else partes_en[0]
        L["_bancas"] = f'<p class="reveal bancas">{bi("🧑‍⚖️ Bancas: " + jpt + ".", "🧑‍⚖️ Committees: " + jen + " boards.")}</p>'
    return h + "    "


def html_lista_orientacoes(lista):
    rot = {k: (pt, en) for _, k, pt, en in NIVEIS}
    def item(o, cls):
        tit = esc(o["titulo"]) if o["titulo"] and o["titulo"].lower() != "a definir" else bi("Tema em definição", "Topic being defined")
        extra = " · ".join(x for x in (o["inst"] if o["inst"] != "UFABC" else "", o["agencia"]) if x)
        return (f'      <li class="{cls} lv-{o["nivel"]}" data-lv="{o["nivel"]}"><span class="lv">{bi(*rot[o["nivel"]])}</span>'
                f'<span class="yr">{o["ano"] or ""}</span><b>{esc(o["nome"].replace(";", ","))}</b><span class="tt">{tit}</span>'
                + (f'<small>{esc(extra)}</small>' if extra else "") + "</li>\n")
    ordem = {k: i for i, (_, k, _, _) in enumerate(NIVEIS)}
    andam = sorted([o for o in lista if o["estado"] == "and"], key=lambda o: (ordem[o["nivel"]], -o["ano"], o["nome"]))
    conc = sorted([o for o in lista if o["estado"] == "conc"], key=lambda o: (-o["ano"], ordem[o["nivel"]], o["nome"]))
    h = f'\n    <h3 class="or-h">{bi("🌱 Em andamento", "🌱 In progress")} <em>{len(andam)}</em></h3>\n    <ul class="or-now">\n'
    h += "".join(item(o, "reveal") for o in andam) + "    </ul>\n"
    h += f'    <h3 class="or-h">{bi("🎓 Concluídas", "🎓 Completed")} <em>{len(conc)}</em></h3>\n    <div class="or-f" role="group">'
    h += f'<button data-lv="" class="on">{bi("Todas", "All")} <em>{len(conc)}</em></button>'
    for _, k, pt, en in NIVEIS:
        n = sum(1 for o in conc if o["nivel"] == k)
        if n:
            h += f'<button data-lv="{k}">{bi(pt, en)} <em>{n}</em></button>'
    h += '</div>\n    <ol class="or-done curto">\n' + "".join(item(o, "") for o in conc) + "    </ol>\n"
    h += f'    <p class="or-more"><button class="btn ghost sm" type="button">{bi("Ver todas ↓", "Show all ↓")}</button></p>\n    '
    return h


# ------------------------------------------------------------------ SIGAA
DISC = {  # nome no SIGAA -> (rótulo pt, rótulo en)
    "PROCESSAMENTO DA INFORMAÇÃO": ("Processamento da Informação", "Intro to Programming"),
    "ENGENHARIA DE SOFTWARE": ("Engenharia de Software", "Software Engineering"),
    "PROCESSAMENTO DIGITAL DE IMAGENS": ("Proc. Digital de Imagens", "Digital Image Processing"),
    "BASES COMPUTACIONAIS DA CIÊNCIA": ("Bases Computacionais da Ciência", "Computational Foundations"),
    "PROGRAMAÇÃO ORIENTADA A OBJETOS": ("Programação Orientada a Objetos", "Object-Oriented Programming"),
    "PROGRAMAÇÃO ESTRUTURADA": ("Programação Estruturada", "Structured Programming"),
    "VISÃO COMPUTACIONAL": ("Visão Computacional", "Computer Vision"),
    "GEOMETRIA ANALÍTICA": ("Geometria Analítica", "Analytic Geometry"),
    "SISTEMAS DE INFORMAÇÃO": ("Sistemas de Informação", "Information Systems"),
    "SISTEMAS MULTIMÍDIA": ("Sistemas Multimídia", "Multimedia Systems"),
    "PROCESSAMENTO DE IMAGENS UTILIZANDO GPU": ("Processamento de Imagens em GPU", "GPU Image Processing"),
}


def sigaa():
    s = get(f"https://sig.ufabc.edu.br/sigaa/public/docente/disciplinas.jsf?siape={SIAPE}")
    s = re.sub(r"(?s)<(script|style).*?</\1>", "", s)
    s = re.sub(r"<br\s*/?>|</(div|p|li|tr|td|h\d)>", "\n", s)
    t = [l.strip() for l in html.unescape(re.sub(r"<[^>]+>", " ", s)).split("\n")]
    t = [re.sub(r"\s+", " ", l) for l in t if l.strip()]
    sem, cont, prim = None, Counter(), {}
    for i, l in enumerate(t):
        if re.fullmatch(r"\d{4}\.\d", l):
            sem = l
        elif sem and re.fullmatch(r"[A-Z]{2,4}\d{3,4}-\d{2}", l) and i + 1 < len(t):
            nome = t[i + 1]
            cont[nome] += 1
            prim[nome] = sem
    if sum(cont.values()) < 10:
        raise RuntimeError("SIGAA: poucas turmas encontradas (a página mudou?)")
    return cont, min(int(v[:4]) for v in prim.values()), sum(cont.values())


def html_disciplinas(cont):
    top = cont.most_common(7)
    mx = top[0][1]
    h = "\n"
    for nome, n in top:
        pt, en = DISC.get(nome, (nome.title(), nome.title()))
        h += f'        <div class="bar"><span>{bi(pt, en)}</span><i data-n="{n}" data-max="{mx}"></i><b>{n}</b></div>\n'
    return h


# ------------------------------------------------------------------ OpenAlex / Scholar
EDU = re.compile(r"assess|programming|course|exam|question|moodle|student|teach|gamif|enem|crammer|trace|adaptive|testing|"
                 r"descritivos|cs1|computação|grading|tests|distance learning|feedback|blended|music|estratégias", re.I)
DESTAQUES = {"10.1002/cae.70132", "10.1002/cae.22385", "10.1002/cae.22029", "10.5753/rbie.2025.5009", "10.1109/hpcs.2017.123",
             "10.1109/sibgra.2002.1167137", "10.1007/s10846-018-0953-y", "10.5753/cbie.sbie.2020.1573", "10.5753/educomp.2024.237274"}
ANO_CORRETO = {"10.1002/cae.70132": 2026}   # OpenAlex usa a data online; aqui vale o ano do volume
IGNORAR = {"Ciência da Computação"}


def openalex():
    url = (f"https://api.openalex.org/works?filter=author.orcid:{ORCID}&per-page=200"
           "&select=title,publication_year,doi,primary_location,authorships,type")
    r = json.loads(get(url))
    out = []
    for w in r["results"]:
        t = w["title"]
        if not t or t in IGNORAR or w.get("type") in ("software", "dataset"):
            continue
        doi = (w["doi"] or "").replace("https://doi.org/", "")
        src = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
        src = re.sub(r"^Anais do \.\.\. [^/]*/", "", src)
        out.append(dict(y=ANO_CORRETO.get(doi, w["publication_year"]), t=t,
                        a=", ".join(a["author"]["display_name"] for a in w["authorships"]),
                        v=src, d=doi, k="edu" if EDU.search(t) else "vis", s=doi in DESTAQUES))
    out.sort(key=lambda p: -p["y"])
    if len(out) < 30:
        raise RuntimeError("OpenAlex: poucas publicações (algo mudou?)")
    return out


def scholar():
    s = get(f"https://scholar.google.com/citations?user={SCHOLAR}&hl=en")
    n = re.findall(r'gsc_rsb_std">(\d+)<', s)
    if len(n) < 3:
        raise RuntimeError("Scholar bloqueou ou mudou o layout")
    return int(n[0]), int(n[2])


# ------------------------------------------------------------------ rede de coautoria (vision.ufabc.edu.br)
def rede():
    """Rede de coautores calculada toda semana pelo vcad-site (comunidades por modularidade)."""
    P = json.loads(get(f"{VISION}/vcad/data/producao.json"))
    E = P["ego"][LATTES_ID]
    js = get(f"{VISION}/vcad/js/data.js")
    fotos = {}
    for bloco in js.split('nome: "')[1:]:
        f = re.search(r'foto:\s*"([^"]+)"', bloco)
        l = re.search(r"lattes\.cnpq\.br/(\d{16})", bloco)
        if f and l:
            fotos[l.group(1)] = f"{VISION}/vcad/img/{f.group(1)}-arte.webp"
    nos = []
    for t in E["todos"]:
        lid = t.get("id") or t.get("L") or ""
        foto = fotos.get(lid) or (f"https://busca-cv-lattes-api.cnpq.br/busca-textual-api/v1/foto-perfil/{lid}" if t.get("F") else "")
        nos.append({"n": t["n"], "c": t["c"], "g": t["g"], "a0": t.get("a0"), "a1": t.get("a1"), "k": t["k"],
                    "lattes": lid, "foto": foto})
    out = {"atualizado": P.get("atualizado_em", ""), "total": E["total"], "grupos": E["grupos"],
           "comunidades": [{"k": c["k"], "rotulo": c["rotulo"], "n": c["n"], "temas": c["temas"]} for c in E["comunidades"]],
           "nos": nos, "arestas": E["arestas"]}
    if len(nos) < 10:
        raise RuntimeError("rede: poucos coautores (o producao.json mudou?)")
    with open(REDE, "w", encoding="utf-8") as f:
        f.write(f"// Gerado por scripts/gerar.py a partir de {VISION}/vcad/data/producao.json (atualizado em {out['atualizado']}).\n")
        f.write("window.REDE=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    return out


# ------------------------------------------------------------------ principal
def main():
    args = sys.argv[1:]
    rtf = args[args.index("--rtf") + 1] if "--rtf" in args else None
    doc = open(INDEX, encoding="utf-8").read()
    hoje = date.today()
    resumo = []

    # números atuais (mantidos se a fonte falhar)
    stats = trecho(doc, "stats")
    cur = {k: int(v) for k, v in zip(["cit", "h", "pubs", "turmas", "orient"], re.findall(r'data-count="(\d+)"', stats))}

    print("Lattes…")
    L = None
    try:
        L = lattes_rtf(rtf) if rtf else lattes_api()
        log(f"fonte {L['fonte']} ({L['data']}): {len(L['premios'])} prêmios, orientações concluídas {sum(L['conc'][k] for k in ('mestrado','especializacao','tcc','iniciacao_cientifica'))}")
        doc = troca(doc, "premios", html_premios(L["premios"]) + "    ")
        doc = troca(doc, "orientacoes", html_orientacoes(L))
        if L.get("lista"):
            doc = troca(doc, "lista-orientacoes", html_lista_orientacoes(L["lista"]) + L.get("_bancas", ""))
        ninov = sum(1 for p in L["premios"] if norm(p["descricao"]).startswith("premio ufabc de inovacao"))
        doc = troca(doc, "softwares", "<p>" + bi(f"{L['softwares']} programas de computador registrados e {ninov} Prêmios UFABC de Inovação.",
                                                f"{L['softwares']} registered software programs and {ninov} UFABC Innovation Awards.") + "</p>")
        cur["orient"] = sum(L["conc"][k] for k in ("mestrado", "especializacao", "tcc", "iniciacao_cientifica", "doutorado"))
        resumo.append(f"Lattes ({L['fonte']} {L['data']})")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)

    # total de publicações: periódicos + trabalhos completos em anais + livros + capítulos (API do Lattes)
    try:
        n = L["pubs"] if L and "pubs" in L else lattes_api()["pubs"]
        cur["pubs"] = n // 10 * 10
        log(f"{n} publicações no Lattes (periódicos, anais completos, livros e capítulos)")
    except Exception as e:
        log("total de publicações: FALHOU, mantendo o atual:", e)

    print("SIGAA…")
    try:
        cont, ano0, total = sigaa()
        log(f"{total} turmas desde {ano0}")
        doc = troca(doc, "disciplinas", html_disciplinas(cont))
        doc = troca(doc, "ensino-titulo", "<h2>" + bi(f'<span class="grad">{total} turmas</span> desde {ano0}',
                                                      f'<span class="grad">{total} classes</span> since {ano0}') + "</h2>")
        cur["turmas"] = total
        resumo.append("SIGAA")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)

    print("OpenAlex…")
    try:
        pubs = openalex()
        with open(PUBS, "w", encoding="utf-8") as f:
            f.write(f"// Gerado por scripts/gerar.py a partir do OpenAlex (ORCID {ORCID}) em {hoje:%Y-%m-%d}.\n")
            f.write("window.PUBS=" + json.dumps(pubs, ensure_ascii=False, indent=0) + ";\n")
        log(f"{len(pubs)} publicações com DOI/registro no OpenAlex")
        resumo.append("OpenAlex")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)

    print("Rede de coautoria (vision)…")
    try:
        R = rede()
        log(f"{R['total']} coautores, {len(R['comunidades'])} comunidades (dados de {R['atualizado']})")
        resumo.append("rede")
    except Exception as e:
        log("FALHOU, mantendo a atual:", e)

    print("Google Scholar…")
    fonte_cit = None
    try:
        cur["cit"], cur["h"] = scholar()
        fonte_cit = hoje
        log(f"{cur['cit']} citações, h-index {cur['h']}")
        resumo.append("Scholar")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)

    doc = troca(doc, "stats", f"""
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['cit']}">{cur['cit']}</b>{bi("citações", "citations")}<i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['h']}">{cur['h']}</b><span>h-index</span><i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['pubs']}" data-plus>{cur['pubs']}+</b>{bi("publicações", "publications")}<i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://sig.ufabc.edu.br/sigaa/public/docente/disciplinas.jsf?siape={SIAPE}" target="_blank" rel="noopener" title="SIGAA"><b data-count="{cur['turmas']}">{cur['turmas']}</b>{bi("turmas na UFABC", "classes taught")}<i class="src">SIGAA ↗</i></a>
      <a class="stat" href="http://lattes.cnpq.br/{LATTES_ID}" target="_blank" rel="noopener" title="Lattes"><b data-count="{cur['orient']}">{cur['orient']}</b>{bi("orientações concluídas", "supervisions completed")}<i class="src">Lattes ↗</i></a>""")

    rod = trecho(doc, "rodape")
    if fonte_cit:
        rod = re.sub(r"Dados de citação do Google Scholar, [a-z]{3}/\d{4}", f"Dados de citação do Google Scholar, {MESES[hoje.month-1]}/{hoje.year}", rod)
        rod = re.sub(r"Citation data from Google Scholar, [A-Z][a-z]{2} \d{4}", f"Citation data from Google Scholar, {MONTHS[hoje.month-1]} {hoje.year}", rod)
    rod = re.sub(r" Página atualizada em [\d/]+\.| Page updated on [\d-]+\.", "", rod)
    rod = rod.replace("</span><span class=\"en\">", f" Página atualizada em {hoje:%d/%m/%Y}.</span><span class=\"en\">", 1)
    rod = rod.replace("</span></small>", f" Page updated on {hoje:%Y-%m-%d}.</span></small>") if rod.endswith("</span></small>") else rod
    doc = troca(doc, "rodape", rod)

    with open(INDEX, "w", encoding="utf-8") as f:
        f.write(doc)
    print("Atualizado:", ", ".join(resumo) or "nada")


if __name__ == "__main__":
    main()
