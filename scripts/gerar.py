#!/usr/bin/env python3
"""
Atualiza index.html e assets/js/pubs.js a partir de fontes públicas.

Uso: python3 scripts/gerar.py [--rtf ARQUIVO.rtf] [--sem-rede-lattes]

Fontes:
  Lattes   RTF baixado do próprio currículo (mais atual) ou, sem RTF, a API pública
           do Lattes (scripts/coletar_lattes.py, a mesma do vcad-site). A API só mostra
           o que já foi enviado ao CNPq.
  Lattes   também a lista de publicações e a rede de coautoria (sempre pela API).
  Scholar  citações e h-index (se o Google bloquear, mantém os números atuais).
  SIGAA    disciplinas ministradas (portal público do docente).

Só reescreve os trechos entre <!--AUTO:nome--> e <!--/AUTO:nome--> do index.html.
Se uma fonte falhar, o trecho dela fica como está.
"""
import hashlib, html, json, os, re, subprocess, sys, tempfile, urllib.request
from collections import Counter, OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coletar_lattes as C
import lattes_rede as LR
from coletar_lattes import norm
INDEX = os.path.join(RAIZ, "index.html")
PUBS = os.path.join(RAIZ, "assets", "js", "pubs.js")
REDE = os.path.join(RAIZ, "assets", "js", "rede.js")
VISION = "https://vision.ufabc.edu.br"
LATTES_ID = "4127260763254001"
SCHOLAR = "9jboxEoAAAAJ"
SIAPE = "1600876"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"


def log(*a):
    print("  ", *a)


def get(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "ignore")


def esc(t):
    return html.escape(str(t), quote=False)


def ic(nome):
    """Ícone de traço (classes .i/.i-nome do site.css)."""
    return f'<i class="i i-{nome}"></i>'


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


# tipos de produção que contam como publicação (lista do site, total do topo e rede)
TIPOS_PUB = ("artigos_periodicos", "livros_publicados", "capitulos_livros", "trabalhos_completos_congressos")
TP = {"artigos_periodicos": "per", "trabalhos_completos_congressos": "anais", "livros_publicados": "livro", "capitulos_livros": "cap"}


class Antigo(Exception):
    """O Lattes lido é mais antigo que o do site: não é falha, só não atualiza."""


# data do Lattes que gerou prêmios e orientações do site (comentário no <head> do index.html)
LATTES_DATA = re.compile(r"<!-- lattes: (\d{4}-\d{2}-\d{2}) \(\w+\) -->")


def lattes_api():
    with tempfile.TemporaryDirectory() as tmp:
        return _lattes_api(tmp)


def _lattes_api(tmp):
    cv, _ = C.coletar(LATTES_ID, tmp)
    d = {"cv": cv, "fonte": "API", "data": cv["informacoes_pessoais"]["atualizacao_cv"], "premios": cv["premios_titulos"],
         "conc": Counter({k: len(v) for k, v in cv["orientacoes"]["concluidas"].items()}),
         "and": Counter({k: len(v) for k, v in cv["orientacoes"]["em_andamento"].items()}),
         "bancas": Counter(), "softwares": len(cv["patentes_registros"]["programas_computador"])}
    pb = cv["producao_bibliografica"]
    d["pubs"] = sum(len(pb.get(k, [])) for k in TIPOS_PUB)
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
    cards = [(c["mestrado"], "mestrado", "mestrados concluídos", "MSc completed"),
             (c["iniciacao_cientifica"], "iniciacao_cientifica", "iniciações científicas", "undergrad research"),
             (c["tcc"], "tcc", "TCCs", "BSc theses"),
             (c["especializacao"], "especializacao", "especializações", "specializations")]
    h = '<div class="sup reveal">\n'
    for n, lv, pt, en in cards:
        h += f'      <button type="button" data-st="conc" data-lv="{lv}"><b>{n}</b>{bi(pt, en)}<i>{bi("ver alunos e trabalhos ↓", "see students & theses ↓")}</i></button>\n'
    h += (f'      <button type="button" class="now" data-st="and" data-lv=""><b>{a["doutorado"]} + {a["mestrado"]}</b>'
          f'{bi("doutorados + mestrados em andamento", "PhD + MSc in progress")}<i>{bi("ver alunos e trabalhos ↓", "see students & theses ↓")}</i></button>\n    </div>\n')
    partes_pt, partes_en = [], []
    for k, pt, en in [("mestrado", "de mestrado", "MSc"), ("doutorado", "de doutorado", "PhD"), ("graduacao", "de graduação", "BSc"),
                      ("titular", "de professor titular", "full-professor"), ("livre_docencia", "de livre-docência", "habilitation (livre-docência)")]:
        if b[k]:
            partes_pt.append(f"{b[k]} {pt}")
            partes_en.append(f"{b[k]} {en}")
    if partes_pt:
        jpt = ", ".join(partes_pt[:-1]) + " e " + partes_pt[-1] if len(partes_pt) > 1 else partes_pt[0]
        jen = ", ".join(partes_en[:-1]) + " and " + partes_en[-1] if len(partes_en) > 1 else partes_en[0]
        L["_bancas"] = f'<p class="reveal bancas">{bi(ic("scale") + " Bancas: " + jpt + ".", ic("scale") + " Committees: " + jen + " boards.")}</p>'
    return h + "    "


AREAS_OR = [  # (chave, pt, en, regex no título normalizado) — a 1ª que casar vence
    ("saude", "Saúde e imagens médicas", "Health & medical imaging",
     r"retin|oncolog|celul|tecido|polipo|ressonancia|tubulo|diagnost|tea |medicament|biomecan|pseudocoma|ocular|medicina"),
    ("edu", "Educação e avaliação automática", "Education & automated assessment",
     r"mctest|multipla escolha|correcao|prova|quest|aluno|ensino|moodle|didatic|avaliacoes em papel"),
    ("robo", "Robótica e veículos autônomos", "Robotics & autonomous vehicles",
     r"veiculo|robo|autonom|solda"),
    ("ia", "Visão computacional e IA", "Computer vision & AI",
     r"neura|deep|aprendizado|visao computacional|reconhecimento|deteccao|linguagem natural|semantica distribucional|layoutlm|gesto|anomalia|caracteres|figuras"),
    ("img", "Processamento de imagens", "Image processing",
     r"imag|segmentac|cuda|gpu|grafo|video|ruido|codigo de barras|sensoriamento|jai|lista de compra"),
    ("soft", "Engenharia de software e sistemas", "Software engineering & systems",
     r"software|requisit|banco de dados|xml|mda|sistema|web|e business|aplicativo|empacotamento|projetos|interface|steiner|dados pessoais|supervisorios"),
]


def area_or(o):
    t = norm(o["titulo"]) + " "
    if not o["titulo"] or t.strip() == "a definir":
        return "def"
    return next((k for k, _, _, rx in AREAS_OR if re.search(rx, t)), "outros")


def html_lista_orientacoes(lista):
    rot = {k: (pt, en) for _, k, pt, en in NIVEIS}
    ordem = {k: i for i, (_, k, _, _) in enumerate(NIVEIS)}
    itens = sorted(lista, key=lambda o: (o["estado"] != "and", -o["ano"], ordem[o["nivel"]], o["nome"]))
    def periodo(a):
        return "p2020" if a >= 2020 else "p2010" if a >= 2010 else "p2000"
    def card(o):
        tit = esc(o["titulo"]) if o["titulo"] and o["titulo"].lower() != "a definir" else bi("Tema em definição", "Topic being defined")
        extra = " · ".join(dict.fromkeys(x for x in (o["inst"] if o["inst"] != "UFABC" else "", o["agencia"]) if x))
        busca = norm(o["nome"] + " " + o["titulo"])
        now = f'<span class="oc-now">{bi("em andamento", "in progress")}</span>' if o["estado"] == "and" else ""
        return (f'      <li class="oc lv-{o["nivel"]}" data-st="{o["estado"]}" data-lv="{o["nivel"]}" data-p="{periodo(o["ano"])}" data-a="{area_or(o)}" data-q="{busca}">'
                f'<div class="oc-top"><span class="lv">{bi(*rot[o["nivel"]])}</span>{now}<span class="oc-yr">{o["ano"] or ""}</span></div>'
                f'<b>{esc(o["nome"].replace(";", ","))}</b><p>{tit}</p>' + (f'<small>{esc(extra)}</small>' if extra else "") + "</li>\n")
    n = lambda f: sum(1 for o in lista if f(o))
    btn = lambda grp, val, pt, en, k, on="": f'<button data-{grp}="{val}" class="{on}">{bi(pt, en)} <em>{k}</em></button>'
    h = ('\n    <div class="or-graf reveal"><div class="or-seg or-gmode" role="group"><button data-g="a" class="on">'
         + bi(ic("compass") + " Por área", ic("compass") + " By area") + '</button><button data-g="lv">' + bi(ic("cap") + " Por tipo", ic("cap") + " By type") + '</button></div>'
         '<svg role="img" aria-label="Orientações por área"></svg><div class="rd-tip" hidden></div>'
         f'<p class="or-gleg">{bi("Cada bolinha é um aluno. Toque num grupo para filtrar a lista, ou num aluno para ver o trabalho.", "Each dot is a student. Tap a group to filter the list, or a student to see the thesis.")}</p></div>\n')
    h += '    <div class="or-tools">\n'
    h += '      <input type="search" class="or-q" placeholder="Nome ou tema… / name or topic…" aria-label="Buscar">\n'
    h += '      <div class="or-seg" role="group">' + btn("st", "", "Todas", "All", len(lista), "on") + \
         btn("st", "and", ic("sprout") + " Em andamento", ic("sprout") + " In progress", n(lambda o: o["estado"] == "and")) + \
         btn("st", "conc", ic("cap") + " Concluídas", ic("cap") + " Completed", n(lambda o: o["estado"] == "conc")) + '</div>\n'
    h += '      <div class="or-chips" role="group">'
    for _, k, pt, en in NIVEIS:
        if n(lambda o: o["nivel"] == k):
            h += f'<button data-lv="{k}" class="lv-{k}"><i></i>{bi(pt, en)} <em>{n(lambda o: o["nivel"] == k)}</em></button>'
    h += '</div>\n      <div class="or-chips per" role="group">'
    for val, pt, f in (("p2020", "2020 –", lambda a: a >= 2020), ("p2010", "2010 – 2019", lambda a: 2010 <= a < 2020), ("p2000", "2004 – 2009", lambda a: a < 2010)):
        h += f'<button data-p="{val}">{pt} <em>{n(lambda o: f(o["ano"]))}</em></button>'
    h += '</div>\n      <div class="or-chips ar" role="group">'
    nomes = [(k, pt, en) for k, pt, en, _ in AREAS_OR] + [("outros", "Outros temas", "Other topics"), ("def", "Tema em definição", "Topic being defined")]
    for k, pt, en in nomes:
        if n(lambda o: area_or(o) == k):
            h += f'<button data-a="{k}" class="ar-{k}"><i></i>{bi(pt, en)} <em>{n(lambda o: area_or(o) == k)}</em></button>'
    h += '</div>\n    </div>\n'
    h += '    <p class="or-count"></p>\n    <ul class="oc-grid">\n' + "".join(card(o) for o in itens) + '    </ul>\n'
    h += f'    <p class="or-more"><button class="btn ghost sm" type="button"></button></p>\n    '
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
    sem, cont, prim, pos = None, Counter(), {}, []
    for i, l in enumerate(t):
        if re.fullmatch(r"\d{4}\.\d", l):
            sem = l
        elif sem and re.fullmatch(r"[A-Z]{2,4}\d{3,4}-\d{2}", l) and i + 1 < len(t):   # graduação: MCZA027-13
            nome = t[i + 1]
            cont[nome] += 1
            prim[nome] = sem
        elif sem and re.fullmatch(r"[A-Z]{3}-\d{3}", l) and i + 1 < len(t):            # pós (PPG-CCM): CCM-312
            n = norm(t[i + 1])
            if "imagens" in n and "visao" in n:   # PI e VC (CCM-304, depois CCM-312)
                pos.append(sem)
    if sum(cont.values()) < 10:
        raise RuntimeError("SIGAA: poucas turmas encontradas (a página mudou?)")
    return cont, min(int(v[:4]) for v in prim.values()), sum(cont.values()), sorted(set(pos))


def html_pos(quads):
    """Turmas de pós de Processamento de Imagens e Visão Computacional, por quadrimestre."""
    q = "".join(f'<li title="{s[-1]}º quadrimestre de {s[:4]}">{s[:4]}<small>Q{s[-1]}</small></li>' for s in quads)
    return ('<div class="pos">' + bi(f"Na pós-graduação (PPG-CCM): <b>Processamento de Imagens e Visão Computacional</b>, {len(quads)} turmas:",
                                     f"Graduate program (PPG-CCM): <b>Image Processing and Computer Vision</b>, {len(quads)} classes:")
            + f'<ol class="quads">{q}</ol></div>')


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


MINUSC = LR.PARTICULAS | {"em", "na", "no", "of", "and", "in", "on", "for", "the", "to", "a"}


def veiculo(v):
    """'COMPUTER APPLICATIONS IN ENGINEERING EDUCATION' -> 'Computer Applications in Engineering Education'."""
    v = re.sub(r"\s+", " ", v or "").strip()
    if " " not in v or not LR.caixa_alta(v):
        return v                                   # sigla sozinha ("INDUSCON") ou já em caixa mista
    out = []
    for i, w in enumerate(v.split()):
        lw = w.lower()
        out.append(w if w.startswith("(") else lw if i and lw in MINUSC else lw[:1].upper() + lw[1:])
    return re.sub(r"\b(Ieee|Acm|Sbc|Ufabc|Usp|Ii|Iii|Iv|Xx[ivx]*|X[ivx]*)\b", lambda m: m.group(1).upper(), " ".join(out))


def iniciais(nome):
    """'Francisco de Assis Zampirolli' -> 'fa' (prenomes, sem partículas, sobrenome final e Junior/Filho)."""
    t = [w for w in norm(nome).split() if w not in LR.PARTICULAS]
    while len(t) > 1 and t[-1] in LR.SUFIXOS:
        t.pop()
    return "".join(w[0] for w in t[:-1])


def subseq(a, b):
    it = iter(b)
    return all(c in it for c in a)


def nomes_completos(cv):
    """Forma mais completa de cada autor: 'F. A. Zampirolli' -> 'Francisco de Assis Zampirolli'.
    Mesma pessoa = mesmo último sobrenome + inicial (como na rede) e iniciais compatíveis
    (evita trocar 'C. P. Silva' por 'Clayton de Oliveira Silva')."""
    crus = [cv["informacoes_pessoais"]["nome_completo"]]
    for t in TIPOS_PUB:
        for it in cv["producao_bibliografica"].get(t, []):
            crus += (it.get("autores") or "").split(";")
    crus += [o.get("orientando", "") for g in cv["orientacoes"].values() for lst in g.values() for o in lst]
    por_chave = {}
    for cru in crus:
        k = LR.chave_pessoa(cru)
        if k:
            por_chave.setdefault(k, set()).add(LR.nome_legivel(cru))
    def completo(cru):
        nome = LR.nome_legivel(cru)
        ini = iniciais(nome)
        cands = sorted(por_chave.get(LR.chave_pessoa(cru), ()), key=lambda n: (-len(n.replace(".", "")), n))
        return next((c for c in cands if subseq(ini, iniciais(c)) or subseq(iniciais(c), ini)), nome)
    return completo


def publicacoes(cv):
    """Periódicos, anais completos, livros e capítulos do Lattes (sem repetir o mesmo título)."""
    pb = cv["producao_bibliografica"]
    nomes = nomes_completos(cv)
    out, vistos = [], set()
    for tipo in TIPOS_PUB:
        for it in pb.get(tipo, []):
            chave = norm(it.get("titulo"))
            if not chave or chave in vistos:
                continue
            vistos.add(chave)
            t = LR.titulo_legivel(it["titulo"])
            d = it.get("doi") or ""
            v = it.get("revista") or it.get("evento") or it.get("livro") or it.get("editora") or ""
            p = dict(y=LR.ano(it, "ano") or 0, t=t,
                     a=", ".join(nomes(x) for x in (it.get("autores") or "").split(";") if x.strip()),
                     v=veiculo(v), d=d, u=it.get("url") or "", k="edu" if EDU.search(t) else "vis", s=d in DESTAQUES)
            p["tp"] = TP[tipo]              # tipo (filtro e gráfico; "livro" ganha o rótulo Livro/Book)
            out.append(p)
    out.sort(key=lambda p: (-p["y"], p["t"]))
    if len(out) < 30:
        raise RuntimeError("Lattes: poucas publicações (a API mudou?)")
    return out


def scholar():
    s = get(f"https://scholar.google.com/citations?user={SCHOLAR}&hl=en")
    n = re.findall(r'gsc_rsb_std">(\d+)<', s)
    if len(n) < 3:
        raise RuntimeError("Scholar bloqueou ou mudou o layout")
    return int(n[0]), int(n[2])


# ------------------------------------------------------------------ rede de coautoria (Lattes)
# docentes do VCAD (aparecem como grupo próprio na visão "Tipo")
VCAD = {"0876784307984755": "José Artur Quilici Gonzalez", "9058592189458524": "Victoria Alejandra Salazar Herrera",
        "3238408117360208": "João Marcelo Borovina Josko", "2522596827406251": "Guiou Kobayashi",
        "0302011461580302": "Paulo Sergio Silva Rodrigues", LATTES_ID: "Francisco de Assis Zampirolli"}


def rede(cv):
    """Coautores das publicações do Lattes; comunidades por modularidade (networkx)."""
    if LR.nx is None:
        raise RuntimeError("instale o networkx: pip install networkx")
    pb = cv["producao_bibliografica"]
    ip = cv["informacoes_pessoais"]
    meus = (ip.get("nome_citacoes") or "").split(";")
    chaves = {m: {k for k in map(LR.chave_pessoa, [n, *(meus if m == LATTES_ID else [])]) if k} for m, n in VCAD.items()}
    E = LR.rede_ego(cv, LATTES_ID, {t: pb.get(t, []) for t in TIPOS_PUB}, chaves, VCAD)
    # foto: retrato do VCAD (se o site estiver no ar) ou a foto do próprio Lattes
    arte = {}
    try:
        js = get(f"{VISION}/vcad/js/data.js", timeout=20)
        for bloco in js.split('nome: "')[1:]:
            f = re.search(r'foto:\s*"([^"]+)"', bloco)
            l = re.search(r"lattes\.cnpq\.br/(\d{16})", bloco)
            if f and l:
                arte[l.group(1)] = f"{VISION}/vcad/img/{f.group(1)}-arte.webp"
    except Exception:
        pass
    sem_arte = sorted({t["L"] for t in E["todos"] if t.get("L") and t["L"] not in arte})
    with ThreadPoolExecutor(max_workers=8) as ex:            # HEAD em paralelo: quem tem foto no Lattes
        tem = dict(zip(sem_arte, ex.map(C.tem_foto, sem_arte)))
    def foto(lid):
        return arte.get(lid) or (C.FOTO.format(id=lid) if tem.get(lid) is not False and lid else "")
    nos = [{"n": t["n"], "c": t["c"], "g": t["g"], "a0": t.get("a0"), "a1": t.get("a1"), "k": t["k"],
            "lattes": t.get("L", ""), "foto": foto(t.get("L", ""))} for t in E["todos"]]
    # "atualizado" = data do currículo, não do dia (sem commit semanal à toa)
    out = {"atualizado": ip.get("atualizacao_cv", ""), "total": E["total"], "grupos": E["grupos"],
           "comunidades": [{"k": c["k"], "rotulo": c["rotulo"], "n": c["n"], "temas": c["temas"]} for c in E["comunidades"]],
           "nos": nos, "arestas": E["arestas"]}
    if len(nos) < 10:
        raise RuntimeError("rede: poucos coautores (a API do Lattes mudou?)")
    with open(REDE, "w", encoding="utf-8") as f:
        f.write(f"// Gerado por scripts/gerar.py a partir do Lattes {LATTES_ID} (currículo de {out['atualizado']}).\n")
        f.write("window.REDE=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    return out


def html_stats(cur):
    return f"""
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['cit']}">{cur['cit']}</b>{bi("citações", "citations")}<i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['h']}">{cur['h']}</b><span>h-index</span><i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://scholar.google.com/citations?user={SCHOLAR}&amp;hl=pt-BR" target="_blank" rel="noopener" title="Google Scholar"><b data-count="{cur['pubs']}" data-plus>{cur['pubs']}+</b>{bi("publicações", "publications")}<i class="src">Google Scholar ↗</i></a>
      <a class="stat" href="https://sig.ufabc.edu.br/sigaa/public/docente/disciplinas.jsf?siape={SIAPE}" target="_blank" rel="noopener" title="SIGAA"><b data-count="{cur['turmas']}">{cur['turmas']}</b>{bi("turmas na UFABC", "classes taught")}<i class="src">SIGAA ↗</i></a>
      <a class="stat" href="http://lattes.cnpq.br/{LATTES_ID}" target="_blank" rel="noopener" title="Lattes"><b data-count="{cur['orient']}">{cur['orient']}</b>{bi("orientações concluídas", "supervisions completed")}<i class="src">Lattes ↗</i></a>"""


def versiona(doc):
    """?v=<hash do conteúdo> em CSS/JS: o navegador baixa de novo só quando o arquivo muda."""
    def v(m):
        caminho = os.path.join(RAIZ, m.group(2))
        h = hashlib.md5(open(caminho, "rb").read()).hexdigest()[:8] if os.path.exists(caminho) else "0"
        return f'{m.group(1)}{m.group(2)}?v={h}"'
    return re.sub(r'((?:href|src)=")(assets/(?:css|js)/[a-z-]+\.(?:css|js))(?:\?v=[^"]*)?"', v, doc)


# ------------------------------------------------------------------ principal
def main():
    args = sys.argv[1:]
    rtf = args[args.index("--rtf") + 1] if "--rtf" in args else None
    doc = orig = open(INDEX, encoding="utf-8").read()
    resumo, falhas = [], []
    estrito = "--estrito" in args   # GitHub Actions: termina com erro se uma fonte quebrar

    # números atuais (mantidos se a fonte falhar)
    stats = trecho(doc, "stats")
    cur = {k: int(v) for k, v in zip(["cit", "h", "pubs", "turmas", "orient"], re.findall(r'data-count="(\d+)"', stats))}

    if "--so-scholar" in args:      # scripts/scholar.sh (semanal neste PC: o Scholar bloqueia o GitHub)
        cur["cit"], cur["h"] = scholar()
        log(f"{cur['cit']} citações, h-index {cur['h']}")
        novo = troca(doc, "stats", html_stats(cur))
        if novo != doc:
            open(INDEX, "w", encoding="utf-8").write(novo)
        print("Atualizado: Scholar" if novo != doc else "Nada mudou.")
        return

    print("Lattes…")
    L = None
    try:
        L = lattes_rtf(rtf) if rtf else lattes_api()
        log(f"fonte {L['fonte']} ({L['data']}): {len(L['premios'])} prêmios, orientações concluídas {sum(L['conc'][k] for k in ('mestrado','especializacao','tcc','iniciacao_cientifica'))}")
        # proteção: a API mostra só o que foi enviado ao CNPq; não troca dados mais novos (de um RTF) por mais velhos
        novo = date.fromtimestamp(os.path.getmtime(rtf)) if rtf else date(*map(int, reversed(L["data"].split("/"))))
        m = LATTES_DATA.search(doc)
        atual = date.fromisoformat(m.group(1)) if m else date.min
        if novo < atual:
            raise Antigo(f"Lattes da {L['fonte']} ({novo}) é mais antigo que o do site ({atual}); "
                         "envie o currículo ao CNPq ou rode com o RTF")
        doc = LATTES_DATA.sub(f"<!-- lattes: {novo} ({L['fonte']}) -->", doc) if m else doc.replace("<head>", f"<head>\n<!-- lattes: {novo} ({L['fonte']}) -->", 1)
        doc = troca(doc, "premios", html_premios(L["premios"]) + "    ")
        doc = troca(doc, "orientacoes", html_orientacoes(L))
        if L.get("lista"):
            doc = troca(doc, "lista-orientacoes", html_lista_orientacoes(L["lista"]) + L.get("_bancas", ""))
        ninov = sum(1 for p in L["premios"] if norm(p["descricao"]).startswith("premio ufabc de inovacao"))
        doc = troca(doc, "softwares", "<p>" + bi(f"{L['softwares']} programas de computador registrados e {ninov} Prêmios UFABC de Inovação.",
                                                f"{L['softwares']} registered software programs and {ninov} UFABC Innovation Awards.") + "</p>")
        cur["orient"] = sum(L["conc"][k] for k in ("mestrado", "especializacao", "tcc", "iniciacao_cientifica", "doutorado"))
        resumo.append(f"Lattes ({L['fonte']} {L['data']})")
    except Antigo as e:
        log("mantendo o atual:", e)
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)
        falhas.append("Lattes")

    # publicações e rede vêm sempre da API (o RTF não traz coautores nem DOI)
    API = L if L and "cv" in L else None
    try:
        API = API or (lattes_api() if rtf else None)     # sem RTF, a API já foi lida (ou falhou) acima
    except Exception as e:
        log("API do Lattes: FALHOU, mantendo publicações e rede atuais:", e)
        falhas.append("API do Lattes")

    # total de publicações: periódicos + trabalhos completos em anais + livros + capítulos (API do Lattes)
    try:
        n = API["pubs"]
        cur["pubs"] = n // 10 * 10
        log(f"{n} publicações no Lattes (periódicos, anais completos, livros e capítulos)")
    except Exception as e:
        log("total de publicações: FALHOU, mantendo o atual:", e)

    print("SIGAA…")
    try:
        cont, ano0, total, quads = sigaa()
        log(f"{total} turmas desde {ano0}")
        doc = troca(doc, "disciplinas", html_disciplinas(cont))
        if quads:
            doc = troca(doc, "pos", html_pos(quads))
            log(f"pós: {len(quads)} turmas de PI e VC ({', '.join(quads)})")
        doc = troca(doc, "ensino-titulo", "<h2>" + bi(f'<span class="grad">{total} turmas</span> desde {ano0}',
                                                      f'<span class="grad">{total} classes</span> since {ano0}') + "</h2>")
        cur["turmas"] = total
        resumo.append("SIGAA")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)
        falhas.append("SIGAA")

    print("Publicações (Lattes)…")
    try:
        pubs = publicacoes(API["cv"])
        with open(PUBS, "w", encoding="utf-8") as f:
            f.write(f"// Gerado por scripts/gerar.py a partir do Lattes {LATTES_ID} (currículo de {API['data']}).\n")
            f.write("window.PUBS=" + json.dumps(pubs, ensure_ascii=False, indent=0) + ";\n")
        log(f"{len(pubs)} publicações (periódicos, anais completos, livros e capítulos)")
        resumo.append("publicações")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)
        falhas.append("publicações")

    print("Rede de coautoria (Lattes)…")
    try:
        R = rede(API["cv"])
        log(f"{R['total']} coautores, {len(R['comunidades'])} comunidades")
        resumo.append("rede")
    except Exception as e:
        log("FALHOU, mantendo a atual:", e)
        falhas.append("rede")

    print("Google Scholar…")
    try:
        cur["cit"], cur["h"] = scholar()
        log(f"{cur['cit']} citações, h-index {cur['h']}")
        resumo.append("Scholar")
    except Exception as e:
        log("FALHOU, mantendo o atual:", e)

    doc = troca(doc, "stats", html_stats(cur))

    if falhas:
        print("Fontes com falha:", ", ".join(falhas))
    if versiona(doc) == orig:          # nada mudou (nem pubs.js/rede.js, que entram pelo ?v=)
        print("Nada mudou.")
        sys.exit(1 if estrito and falhas else 0)

    doc = versiona(doc)
    with open(INDEX, "w", encoding="utf-8") as f:
        f.write(doc)
    print("Atualizado:", ", ".join(resumo) or "nada")
    if estrito and falhas:
        sys.exit(1)


if __name__ == "__main__":
    main()
