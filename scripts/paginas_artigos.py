#!/usr/bin/env python3
"""Gera uma página por publicação em publications/<slug>/index.html, com as meta tags
Highwire Press que o Google Scholar lê (citation_title, citation_author, citation_pdf_url...).

Para incluir outra publicação: acrescente um dicionário em PUBS, ponha o PDF em files/
e rode  python3 scripts/paginas_artigos.py  (também atualiza o sitemap.xml).
A página do artigo da CAE 2026 (publications/2025-intelligent-feedback/) é feita à mão e
não é tocada por este script.
"""
import html, json, re, datetime, pathlib

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://fzampirolli.github.io"
FZ = "Zampirolli, Francisco de Assis"

PUBS = [
    {
        "slug": "2023-mctest-livro",
        "tipo": "livro",
        "titulo": "MCTest: Como Criar e Corrigir Exames Parametrizados Automaticamente",
        "titulo_en": "MCTest: How to Automatically Create and Grade Parameterized Exams",
        "autores": [FZ],
        "data": "2023/09/07",
        "editora": "Edição do Autor, Santo André, SP",
        "isbn": "978-65-00-79086-3",
        "paginas": "220",
        "lingua": "pt",
        "pdf": "zampirolli2023-mctest-livro.pdf",
        "licenca": "CC BY-SA 4.0",
        "licenca_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "palavras": "MCTest; parameterized questions; automated assessment; automatic grading; Moodle; Virtual Programming Lab (VPL); multiple-choice tests; programming exercises",
        "resumo_en": (
            "This book consolidates more than a decade (since 2012) of experience with MCTest, an "
            "open-source web system developed at the Federal University of ABC (UFABC, Brazil) to "
            "create and automatically grade individualized exams. MCTest generates parameterized "
            "multiple-choice and open-ended questions, whose statements combine LaTeX with Python "
            "code, prints answer sheets that are graded by image processing, exports question banks "
            "to Moodle, and grades programming exercises through the Virtual Programming Lab (VPL) "
            "plugin. The 14 chapters are organized in four parts: MCTest fundamentals, question "
            "types, exam creation and management, and experiments reported in scientific articles "
            "(hybrid, fully remote and face-to-face courses). Written in Portuguese."
        ),
        "resumo_pt": (
            "Este livro consolida mais de uma década de experiência (desde 2012) com o MCTest, "
            "sistema web de código aberto da UFABC para criar e corrigir automaticamente exames "
            "individualizados: questões parametrizadas de múltipla escolha e dissertativas (LaTeX + "
            "Python), correção do quadro de respostas por processamento de imagens, exportação para "
            "o Moodle e exercícios de programação no VPL. São 14 capítulos em quatro partes: "
            "fundamentos, questões, exames e experimentos publicados em artigos científicos."
        ),
        "links": [("https://www.amazon.com/dp/B0CHL7DLKC", "Kindle (Amazon)"),
                  ("https://github.com/fzampirolli/mctest", "Código do MCTest (GitHub)"),
                  ("http://mctest.ufabc.edu.br/", "mctest.ufabc.edu.br")],
        "bibtex": """@book{zampirolli2023mctest,
  author    = {Zampirolli, Francisco de Assis},
  title     = {{MCTest}: Como Criar e Corrigir Exames Parametrizados Automaticamente},
  publisher = {Edi{\\c{c}}{\\~a}o do Autor},
  address   = {Santo Andr{\\'e}, SP, Brazil},
  year      = {2023},
  isbn      = {978-65-00-79086-3},
  url       = {https://fzampirolli.github.io/publications/2023-mctest-livro/}
}""",
    },
    {
        "slug": "2021-fie-parametric-questions-moodle",
        "tipo": "anais",
        "titulo": "Facilitating the Generation of Parametric Questions and their export to Moodle",
        "autores": [FZ, "Batista, Valério Ramos", "Pimentel, Edson Pinheiro", "Braga, Juliana"],
        "data": "2021/10/13",
        "evento": "2021 IEEE Frontiers in Education Conference (FIE)",
        "pag_ini": "1", "pag_fim": "8",
        "doi": "10.1109/FIE49875.2021.9637055",
        "lingua": "en",
        "pdf": "zampirolli2021-parametric-questions-moodle-fie.pdf",
        "nota": "Author's accepted manuscript. © 2021 IEEE. Personal use of this material is permitted. The final version is available at doi:10.1109/FIE49875.2021.9637055.",
        "palavras": "parametric questions; question banks; Moodle; MCTest; online assessment; Aiken; XML",
        "resumo_en": (
            "Online Education is becoming more and more disseminated in the present day, though it "
            "still has a hindrance concerning student assessment. This work presents a solution to "
            "create large Question Banks (QB) with parametric questions. This parametric question "
            "feature allows you to create more elaborate QB, where there are no duplicates of similar "
            "questions; besides, it allows you to easily generate many variations when rendering an "
            "exam for a student. These QB are generated through an innovative solution adapted to the "
            "open-source web system MCTest. There one can settle the automatic production of numerous "
            "test variations that may even come in thousands. Then MCTest emails the QB to the user "
            "in two formats, Aiken and XML, which can be imported by another system, e.g. by Moodle "
            "for a quiz."
        ),
        "links": [("https://github.com/fzampirolli/mctest", "Código do MCTest (GitHub)")],
    },
    {
        "slug": "2016-rbic-android-mctest",
        "tipo": "periodico",
        "titulo": "An Application for Automatic Multiple-Choice Test Grading on Android",
        "autores": ["China, Rodrigo Teiske", FZ, "Neves, Rogério Perino de Oliveira",
                    "Quilici-Gonzalez, José Artur"],
        "data": "2016",
        "revista": "Revista Brasileira de Iniciação Científica",
        "volume": "3", "numero": "2", "pag_ini": "4", "pag_fim": "25",
        "lingua": "en",
        "pdf": "china2016-android-mctest-rbic.pdf",
        "nota": "Author's final version. Published open access in Revista Brasileira de Iniciação Científica (IFSP).",
        "palavras": "multiple-choice tests; mobile devices; image processing; OpenCV; Android; MCTest",
        "resumo_en": (
            "There are currently several commercial automatic graders for multiple-choice test "
            "sheets, usually composed by a software and scanner bundle, resulting in high cost "
            "solutions. The popularity of devices such as laptops, tablets and smartphones with "
            "integrated cameras offer new possibilities to perform the same task at low costs. This "
            "paper presents an application for Android named “MCTest – Multiple Choice Test”, "
            "developed using the OpenCV library. The app was used for correcting hundreds of "
            "multiple-choice test sheets in real conditions and showed excellent results, precisely "
            "grading tests instantly and also providing statistical tools to analyze the results."
        ),
        "links": [],
    },
    {
        "slug": "2005-wei-interdisciplinaridade",
        "tipo": "anais",
        "titulo": "Interdisciplinaridade no Ensino de Ciência da Computação",
        "titulo_en": "Interdisciplinarity in Computer Science Teaching",
        "autores": ["Yamamoto, Flavio S.", "Silva, Aldy F. da", "Zanutto, Jefferson", FZ],
        "data": "2005",
        "evento": "Workshop sobre Educação em Computação (WEI), Anais do XXV Congresso da SBC, Unisinos, São Leopoldo, RS",
        "lingua": "pt",
        "pdf": "yamamoto2005-interdisciplinaridade-wei.pdf",
        "nota": "Versão dos autores.",
        "palavras": "interdisciplinarity; interlecture activities; word problems; computer science education",
        "resumo_en": (
            "The current educational methods emphasize the individual practice work which is "
            "fragmented in well defined lectures. In this paper we discuss the experience of "
            "proposing interlecture projects in order to change this current perspective. The "
            "students are exposed to practical problems whose solutions need the integration of "
            "knowledge from several areas as well as critical analysis. Through interdisciplinary "
            "activities and experimentation, students not only develop critical thinking skills but "
            "also learn to apply computing to other areas of study."
        ),
        "links": [],
    },
]

# Prontas, mas fora do site até haver permissão para o PDF:
# CSEDU 2019: o PDF disponível é a versão da editora (© SCITEPRESS, all rights reserved);
# a política de autoarquivamento da SciTePress não foi confirmada (15/12/2026).
# Para publicar: confirmar com a editora (ou usar a versão do autor) e mover o item para PUBS.
PENDENTES = [
    {
        "slug": "2019-csedu-parametric-questions",
        "tipo": "anais",
        "titulo": "Online Generator and Corrector of Parametric Questions in Hard Copy Useful for the Elaboration of Thousands of Individualized Exams",
        "autores": [FZ, "Teubl, Fernando", "Batista, Valério Ramos"],
        "data": "2019/05/02",
        "evento": "11th International Conference on Computer Supported Education (CSEDU 2019), Volume 1",
        "pag_ini": "352", "pag_fim": "359",
        "doi": "10.5220/0007672603520359",
        "isbn_anais": "978-989-758-367-4",
        "lingua": "en",
        "pdf": "zampirolli2019-parametric-questions-csedu.pdf",
        "nota": "Copyright © 2019 by SCITEPRESS – Science and Technology Publications, Lda. Posted by the authors for personal and non-commercial use; the definitive version is available at doi:10.5220/0007672603520359.",
        "palavras": "automatic item generation; multiple choice questions; parametrized quizzes; parametric questions; MCTest; LaTeX; Python",
        "resumo_en": (
            "In this work we present a method to produce parametric questions, which can be useful for "
            "various classes and institutions. Our method generates exams with different texts but the "
            "same content, hence the same level of difficulty. We made several interfaces in order to "
            "gather information about institutions, programmers, courses, topics, classes, exams and "
            "questions. Our method makes questions belong to topics, which in their turn belong to "
            "courses. Hereby we detail our process of producing parametric questions, which utilizes a "
            "bit of LaTeX and mainly some parts in Python. With this programming language we define the "
            "parameters inside the statement of the questions. The presented results show that we were "
            "able to build an efficient system even in its first version defined on web pages written in "
            "Django. Our system is free and it offers to teachers and professors the possibility of "
            "generating and correcting tests in an automatic and comfortable way. Since the exams are "
            "printed with different texts but the same content, then even for hundreds or thousands of "
            "students the method will be fast, effective and also efficient."
        ),
        "links": [("https://github.com/fzampirolli/mctest", "Código do MCTest (GitHub)")],
    },
]

e = lambda s: html.escape(str(s), quote=True)


def meta(nome, valor):
    return f'<meta name="{nome}" content="{e(valor)}">' if valor else ""


def nome_direto(a):  # "Sobrenome, Nome" -> "Nome Sobrenome"
    s, _, n = a.partition(", ")
    return f"{n} {s}".strip()


def bibtex(p):
    if p.get("bibtex"):
        return p["bibtex"]
    chave = re.sub(r"\W", "", p["autores"][0].split(",")[0].lower()) + p["data"][:4] + \
        re.sub(r"\W", "", p["titulo"].split()[0].lower())
    campos = [("author", " and ".join(p["autores"])), ("title", p["titulo"])]
    if p["tipo"] == "periodico":
        tipo = "article"
        campos += [("journal", p["revista"]), ("volume", p.get("volume")), ("number", p.get("numero"))]
    else:
        tipo = "inproceedings"
        campos += [("booktitle", p["evento"])]
    if p.get("pag_ini"):
        campos.append(("pages", f'{p["pag_ini"]}--{p["pag_fim"]}'))
    campos += [("year", p["data"][:4]), ("doi", p.get("doi")),
               ("url", f'{SITE}/publications/{p["slug"]}/')]
    corpo = ",\n".join(f"  {k:<9} = {{{v}}}" for k, v in campos if v)
    return f"@{tipo}{{{chave},\n{corpo}\n}}"


def pagina(p):
    url = f'{SITE}/publications/{p["slug"]}/'
    pdf = f'{SITE}/files/{p["pdf"]}'
    tags = [meta("citation_title", p["titulo"])]
    tags += [meta("citation_author", a) for a in p["autores"]]
    tags += [meta("citation_publication_date", p["data"]), meta("citation_language", p["lingua"])]
    if p["tipo"] == "livro":
        tags += [meta("citation_publisher", p["editora"]), meta("citation_isbn", p["isbn"])]
    elif p["tipo"] == "periodico":
        tags += [meta("citation_journal_title", p["revista"]), meta("citation_volume", p.get("volume")),
                 meta("citation_issue", p.get("numero")), meta("citation_issn", p.get("issn"))]
    else:
        tags += [meta("citation_conference_title", p["evento"]), meta("citation_isbn", p.get("isbn_anais"))]
    tags += [meta("citation_firstpage", p.get("pag_ini")), meta("citation_lastpage", p.get("pag_fim")),
             meta("citation_doi", p.get("doi")), meta("citation_keywords", p["palavras"]),
             meta("citation_pdf_url", pdf), meta("citation_abstract_html_url", url)]
    if p.get("licenca_url"):
        tags.append(meta("DC.rights", p["licenca_url"]))
    tags = "\n".join(t for t in tags if t)

    autores = ", ".join(nome_direto(a) for a in p["autores"])
    ano = p["data"][:4]
    if p["tipo"] == "livro":
        onde = f'{e(p["editora"])}, {ano}. ISBN {e(p["isbn"])}. {e(p["paginas"])} p.'
        tipo_ld = "Book"
    elif p["tipo"] == "periodico":
        onde = f'<i>{e(p["revista"])}</i>, {e(p["volume"])}({e(p["numero"])}), {e(p["pag_ini"])}–{e(p["pag_fim"])}, {ano}.'
        tipo_ld = "ScholarlyArticle"
    else:
        pg = f', pp. {e(p["pag_ini"])}–{e(p["pag_fim"])}' if p.get("pag_ini") else ""
        onde = f'<i>{e(p["evento"])}</i>{pg}, {ano}.'
        tipo_ld = "ScholarlyArticle"

    ld = {"@context": "https://schema.org", "@type": tipo_ld, "name": p["titulo"],
          "author": [{"@type": "Person", "name": nome_direto(a)} for a in p["autores"]],
          "datePublished": p["data"].replace("/", "-"), "inLanguage": p["lingua"],
          "url": url, "isAccessibleForFree": True, "abstract": p["resumo_en"]}
    if p.get("titulo_en"):
        ld["alternateName"] = p["titulo_en"]
    if p.get("isbn"):
        ld["isbn"] = p["isbn"]
    if p.get("doi"):
        ld["sameAs"] = f'https://doi.org/{p["doi"]}'
    if p.get("licenca_url"):
        ld["license"] = p["licenca_url"]

    botoes = [f'<a class="btn primary" href="/files/{e(p["pdf"])}"><i class="i i-file"></i> Download PDF</a>']
    if p.get("doi"):
        botoes.append(f'<a class="btn ghost" href="https://doi.org/{e(p["doi"])}"><i class="i i-link"></i> doi:{e(p["doi"])}</a>')
    botoes += [f'<a class="btn ghost" href="{e(u)}"><i class="i i-link"></i> {e(t)}</a>' for u, t in p["links"]]

    en = f'<p class="authors" lang="en"><i>{e(p["titulo_en"])}</i></p>' if p.get("titulo_en") else ""
    pt = (f'<section class="abs" lang="pt"><h2 style="font-size:1.3rem;margin-bottom:.5em">Resumo</h2>'
          f'<p>{e(p["resumo_pt"])}</p></section>') if p.get("resumo_pt") else ""
    selo = f'Open access · {e(p["licenca"])}' if p.get("licenca") else "Open access"
    nota = p.get("nota") or (f'Distribuído sob a licença <a href="{e(p["licenca_url"])}">{e(p["licenca"])}</a>.'
                             if p.get("licenca_url") else "")
    titulo_pag = f'{p["titulo"]} · {nome_direto(p["autores"][0]).split()[-1]}{" et al." if len(p["autores"]) > 1 else ""} ({ano})'
    return f"""<!doctype html>
<html lang="{p["lingua"]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(titulo_pag)}</title>
<meta name="description" content="{e(p["resumo_en"][:300])}">
<!-- Highwire Press tags for Google Scholar (gerado por scripts/paginas_artigos.py) -->
{tags}
<meta property="og:title" content="{e(p["titulo"])}">
<meta property="og:image" content="{SITE}/assets/img/francisco.webp">
<link rel="canonical" href="{url}">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,600;1,9..144,400;1,9..144,500&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<script>try{{var t=localStorage.getItem("fz-theme");if(t)document.documentElement.dataset.theme=t}}catch(e){{}}</script>
<link rel="stylesheet" href="/assets/css/site.css">
<script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False)}
</script>
</head>
<body>
<header class="topbar solid"><nav class="nav wrap"><a class="brand" href="/"><i>FZ</i><span>Zampirolli</span></a><a class="btn ghost sm" href="/#publicacoes">← Publications</a></nav></header>
<main class="wrap article">
  <span class="eyebrow">{selo}</span>
  <h1>{e(p["titulo"])}</h1>
  {en}
  <p class="authors">{e(autores)}</p>
  <p>{onde}</p>
  <div class="cta">
    {chr(10).join("    " + b for b in botoes).strip()}
  </div>
  <section class="abs" lang="en">
    <h2 style="font-size:1.3rem;margin-bottom:.5em">Abstract</h2>
    <p>{e(p["resumo_en"])}</p>
    <p><b>Keywords:</b> {e(p["palavras"])}.</p>
  </section>
  {pt}
  <h2 style="font-size:1.3rem;margin-bottom:.5em">How to cite</h2>
<pre>{e(bibtex(p))}</pre>
  <p style="color:var(--muted);font-size:.9rem">{nota}</p>
</main>
</body>
</html>
"""


def main():
    hoje = datetime.date.today().isoformat()
    for p in PUBS:
        assert (RAIZ / "files" / p["pdf"]).exists(), p["pdf"]
        d = RAIZ / "publications" / p["slug"]
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(pagina(p), encoding="utf-8")
        print("ok", d.relative_to(RAIZ))
    # sitemap: mantém o que existe e acrescenta páginas e PDFs que faltarem
    sm = RAIZ / "sitemap.xml"
    txt = sm.read_text(encoding="utf-8")
    novos = ""
    for p in PUBS:
        for loc in (f'{SITE}/publications/{p["slug"]}/', f'{SITE}/files/{p["pdf"]}'):
            if f"<loc>{loc}</loc>" not in txt:
                novos += f"  <url><loc>{loc}</loc><lastmod>{hoje}</lastmod></url>\n"
    if novos:
        sm.write_text(txt.replace("</urlset>", novos + "</urlset>"), encoding="utf-8")
        print("sitemap atualizado")
    # ?v=<hash> dos CSS/JS no index.html (senão o navegador segue com o site.js antigo em cache)
    import sys
    sys.path.insert(0, str(RAIZ / "scripts"))
    from gerar import versiona
    idx = RAIZ / "index.html"
    doc = idx.read_text(encoding="utf-8")
    if versiona(doc) != doc:
        idx.write_text(versiona(doc), encoding="utf-8")
        print("index.html: versões de CSS/JS atualizadas")


if __name__ == "__main__":
    main()
