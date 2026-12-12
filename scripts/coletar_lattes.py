#!/usr/bin/env python3
"""
Coleta os currículos dos docentes do VCAD na API pública da Plataforma Lattes (CNPq)
e grava um JSON por docente, no formato lido pelo gerar_dados.py.

Uso: python3 coletar_lattes.py <arquivo.list> <dir_saida>

  <arquivo.list>  linhas "ID_LATTES_16_DIGITOS , Nome" (as demais são ignoradas)
  <dir_saida>     recebe json/<id>.json (dados normalizados) e bruto/<id>/ (respostas da API)

Por que não o scriptLattes: em nov/2026 o CNPq trocou a página do currículo
(lattes.cnpq.br/<id> agora abre busca-cv-lattes.cnpq.br, um aplicativo que lê a API abaixo)
e a página antiga passou a exigir captcha. A API devolve as mesmas seções do XML do Lattes,
sem login, então não é mais preciso navegador (Chrome/ChromeDriver).

Só usa a biblioteca padrão do Python.
"""
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

API = "https://busca-cv-lattes-api.cnpq.br/busca-textual-api/v1/busca-curriculo/cv/{id}/{rota}"
FOTO = "https://busca-cv-lattes-api.cnpq.br/busca-textual-api/v1/foto-perfil/{id}"
PAUSA = 1.0          # segundos entre requisições (gentileza com o servidor do CNPq)
TENTATIVAS = 4
UA = "Mozilla/5.0 (X11; Linux x86_64) vcad-coletor-lattes"


def norm(txt):
    txt = unicodedata.normalize("NFKD", txt or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", txt).strip()


def limpa(v):
    """Desfaz entidades HTML (o Lattes às vezes as escapa duas vezes: '&amp;quot;', '&amp;#09;')
    e junta espaços/tabulações; aplicado a todas as strings coletadas."""
    if isinstance(v, str):
        for _ in range(3):
            u = html.unescape(v)
            if u == v:
                break
            v = u
        return re.sub(r"\s+", " ", v).strip()
    if isinstance(v, list):
        return [limpa(x) for x in v]
    if isinstance(v, dict):
        return {k: limpa(x) for k, x in v.items()}
    return v


class Api:
    def __init__(self, id_lattes, dir_bruto):
        self.id = id_lattes
        self.bruto = dir_bruto
        os.makedirs(dir_bruto, exist_ok=True)

    def _pedir(self, rota, corpo=None):
        url = API.format(id=self.id, rota=rota)
        dados = json.dumps(corpo).encode() if corpo is not None else None
        cab = {"User-Agent": UA, "Accept": "application/json, application/xml, */*"}
        if dados is not None:
            cab["Content-Type"] = "application/json"
        erro = None
        for n in range(TENTATIVAS):
            try:
                req = urllib.request.Request(url, data=dados, headers=cab, method="POST" if dados else "GET")
                with urllib.request.urlopen(req, timeout=60) as r:
                    texto = r.read().decode("utf-8")
                time.sleep(PAUSA)
                arq = re.sub(r"[^a-z0-9]+", "_", re.sub(r"idiomaAplicacao=\d", "", rota).lower()).strip("_")
                with open(os.path.join(self.bruto, arq), "w", encoding="utf-8") as f:
                    f.write(texto)
                return texto
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                erro = e
                if isinstance(e, urllib.error.HTTPError) and e.code == 404:
                    break
                time.sleep(10 * (n + 1))
        raise RuntimeError(f"falha em {url}: {erro}")

    def json(self, rota, corpo=None):
        t = self._pedir(rota, corpo)
        return json.loads(t) if t.strip() else None

    def xml(self, secao):
        t = self._pedir(f"secao.xml?secao={secao}")
        return ET.fromstring(t) if t.strip() else None


# ---------------- normalização ----------------

def pessoas(item):
    """Coautores da obra, sem o 'et al.' que às vezes aparece como se fosse um nome."""
    return [c for c in item.get("coautores") or [] if norm(c.get("nomeCitacaoBibliografica")) not in ("et al", "et al e", "")]


def autores(item):
    return "; ".join((c.get("nomeCitacaoBibliografica") or "").strip() for c in pessoas(item))


def doi(item):
    """DOI puro, em minúsculas ('10.1002/cae.70132'); o site monta o link https://doi.org/."""
    m = re.search(r"(10\.\d{4,9}/\S+)", item.get("urlProducao") or "")
    return m.group(1).rstrip(".,;]").lower() if m else ""


def link(item):
    """Endereço da obra (página do livro, PDF…), usado quando não há DOI."""
    u = (item.get("urlProducao") or (item.get("complementos") or {}).get("homepage") or "").strip().strip("[]")
    return u if u.startswith("http") else ""


def referencia(item):
    """Livro: 'Editora, ano'; capítulo: 'In: Organizadores. Título do livro'."""
    cap = (item.get("capitulosLivro") or [{}])[0]
    if cap.get("referenciaCapituloFormatada"):
        return re.sub(r"\.\s*\d*\s*ed\..*$", "", cap["referenciaCapituloFormatada"]).strip()
    return (item.get("nomeEditora") or "").strip()


def obra(item, **extra):
    # "coautores": nome de citação + ID Lattes (quando o coautor foi vinculado no Lattes; usado para a foto)
    d = doi(item)
    return {"titulo": (item.get("tituloProducao") or "").strip(), "ano": item.get("anoProducao") or "",
            "doi": d, "url": "" if d else link(item), "autores": autores(item),
            "coautores": [{"nome": (c.get("nomeCitacaoBibliografica") or "").strip(), "id": c.get("nroIdCnpq") or ""}
                          for c in pessoas(item)], **extra}


def producoes(api):
    seqs = (api.json("producao/sequencias") or {}).get("seqs") or []
    itens = api.json("producao/por-sequencias?idiomaAplicacao=1", seqs) if seqs else []
    pb = {"artigos_periodicos": [], "trabalhos_completos_congressos": [], "livros_publicados": [],
          "capitulos_livros": [], "outras": []}
    pt = {"softwares_sem_patente": []}
    for it in itens or []:
        sub, nome = it.get("subTipoproducao") or "", it.get("producaoNomeTipo") or ""
        if sub.startswith("Artigos Completos publicados em peri"):
            pb["artigos_periodicos"].append(obra(it, revista=it.get("tituloPeriodicoPublic") or it.get("nmePeriodico") or ""))
        elif sub.startswith("Trabalhos publicados em anais") and nome == "Completo":
            pb["trabalhos_completos_congressos"].append(obra(it, evento=it.get("nomeEvento") or it.get("tituloDosAnaisOuProcedings") or ""))
        elif nome.startswith("Livro") or nome.startswith("Organização de obra"):
            pb["livros_publicados"].append(obra(it, editora=referencia(it)))
        elif nome.startswith("Capítulo"):
            pb["capitulos_livros"].append(obra(it, livro=referencia(it)))
        elif sub.startswith("Programas de Computador"):
            pt["softwares_sem_patente"].append(obra(it))
        elif it.get("tipoProducao") == "Produção Bibliográfica":
            # resumos, apresentações, textos em jornais…: só entram no grafo de coautoria
            pb["outras"].append(obra(it, tipo=f"{sub} / {nome}"))
    return pb, pt


def tipo_orientacao(txt):
    """txt: tag do XML + natureza, normalizados."""
    if "pos doutorado" in txt:
        return "pos_doutorado"
    if "outra natureza" in txt:
        return "outros"
    for chave, tipo in (("doutorado", "doutorado"), ("mestrado", "mestrado"),
                        ("especializacao", "especializacao"), ("aperfeicoamento", "especializacao"),
                        ("iniciacao cientifica", "iniciacao_cientifica"), ("graduacao", "tcc")):
        if chave in txt:
            return tipo
    return None


def orientacoes(raiz, avisos):
    """Seção ORIENTACOES do XML do Lattes (a API JSON omite o nome do orientando em parte delas)."""
    out = {"concluidas": {}, "em_andamento": {}}
    for bloco, grupo in (("ORIENTACOES-CONCLUIDAS", "concluidas"), ("ORIENTACOES-EM-ANDAMENTO", "em_andamento")):
        for sec in raiz.iter(bloco) if raiz is not None else []:
            for o in sec:
                basicos = next((e for e in o if e.tag.startswith("DADOS-BASICOS")), None)
                det = next((e for e in o if e.tag.startswith("DETALHAMENTO")), None)
                if basicos is None or det is None:
                    continue
                tipo = tipo_orientacao(norm(basicos.get("NATUREZA")) + " " + norm(o.tag))
                if tipo is None:
                    avisos.append(f"orientação de tipo desconhecido → outros: {o.tag} / {basicos.get('NATUREZA')}")
                    tipo = "outros"
                out[grupo].setdefault(tipo, []).append({
                    # concluídas usam ORIENTADO; em andamento, ORIENTANDO (e às vezes misturam)
                    "orientando": (det.get("NOME-DO-ORIENTANDO") or det.get("NOME-DO-ORIENTADO") or "").strip(),
                    "id_lattes": det.get("NUMERO-ID-ORIENTANDO") or det.get("NUMERO-ID-ORIENTADO") or "",
                    "titulo": (basicos.get("TITULO-DO-TRABALHO") or basicos.get("TITULO") or "").strip(),
                    "ano": basicos.get("ANO") or "",
                    "agencia": (det.get("NOME-DA-AGENCIA") or "").strip(),
                    "papel": det.get("TIPO-DE-ORIENTACAO") or det.get("TIPO-DE-ORIENTACAO-CONCLUIDA") or "",
                })
    return out


NATUREZA = {"PESQUISA": "projetos_pesquisa", "EXTENSAO": "projetos_extensao", "DESENVOLVIMENTO": "projetos_desenvolvimento"}
ALUNOS = [("NUMERO-GRADUACAO", "graduação"), ("NUMERO-ESPECIALIZACAO", "especialização"),
          ("NUMERO-MESTRADO-ACADEMICO", "mestrado"), ("NUMERO-MESTRADO-PROF", "mestrado"),
          ("NUMERO-DOUTORADO", "doutorado"), ("NUMERO_TECNICO_NIVEL_MEDIO", "técnico")]


def projetos(raiz):
    out = {v: [] for v in NATUREZA.values()}
    vistos = set()
    for p in raiz.iter("PROJETO-DE-PESQUISA") if raiz is not None else []:
        a = p.attrib
        chave = NATUREZA.get(a.get("NATUREZA", ""))
        if not chave:
            continue
        k = (norm(a.get("NOME-DO-PROJETO")), a.get("ANO-INICIO"))
        if k in vistos:
            continue
        vistos.add(k)
        alunos = {}
        for campo, rotulo in ALUNOS:
            try:
                q = int(a.get(campo) or 0)
            except ValueError:
                q = 0
            if q:
                alunos[rotulo] = alunos.get(rotulo, 0) + q
        situacao = a.get("SITUACAO", "")
        fim = a.get("ANO-FIM", "")
        out[chave].append({
            "nome": (a.get("NOME-DO-PROJETO") or "").strip(),
            "ano_inicio": a.get("ANO-INICIO", ""),
            "ano_conclusao": "Atual" if situacao == "EM_ANDAMENTO" or not fim or fim == "0" else fim,
            "situacao": situacao,
            "descricao": (a.get("DESCRICAO-DO-PROJETO") or "").strip(),
            "alunos": alunos,
            "financiadores": [{"nome": f.get("NOME-INSTITUICAO", ""), "natureza": f.get("NATUREZA", "")}
                              for f in p.iter("FINANCIADOR-DO-PROJETO")],
            "integrantes": [{"nome": i.get("NOME-COMPLETO", ""), "id_lattes": i.get("NRO-ID-CNPQ", ""),
                             "papel": "Coordenador" if i.get("FLAG-RESPONSAVEL") == "SIM" else "Integrante"}
                            for i in p.iter("INTEGRANTES-DO-PROJETO")],
        })
    return out


def coletar(id_lattes, saida):
    api = Api(id_lattes, os.path.join(saida, "bruto", id_lattes))
    avisos = []
    est = api.json("estrutura") or {}
    cv = json.loads(est.get("cvdoc") or "{}")
    dg = cv.get("DADOS-GERAIS") or {}
    if not dg.get("NOME-COMPLETO"):
        raise RuntimeError(f"{id_lattes}: currículo sem DADOS-GERAIS (a API mudou?)")
    dt = cv.get("DATA-ATUALIZACAO") or ""
    presenca = (api.json("secoes/has-content?idiomaAplicacao=1") or {}).get("presence") or {}

    areas = []
    raiz = api.xml("areas-atuacao") if presenca.get("areas-atuacao") else None
    for a in raiz.iter("AREA-DE-ATUACAO") if raiz is not None else []:
        areas.append({"area": a.get("NOME-DA-AREA-DO-CONHECIMENTO", ""),
                      "subarea": a.get("NOME-DA-SUB-AREA-DO-CONHECIMENTO", ""),
                      "especialidade": a.get("NOME-DA-ESPECIALIDADE", "")})

    premios = []
    raiz = api.xml("premios-titulos")   # o has-content às vezes diz false mesmo havendo prêmios
    for p in raiz.iter("PREMIO-TITULO") if raiz is not None else []:
        nome, ent = (p.get("NOME-DO-PREMIO-OU-TITULO") or "").strip(), (p.get("NOME-DA-ENTIDADE-PROMOTORA") or "").strip()
        premios.append({"ano": p.get("ANO-DA-PREMIACAO", ""),
                        "descricao": f"{nome}, {ent}." if ent else f"{nome}."})

    pb, pt = producoes(api)
    registrados = [obra(p) for p in (api.json("patentes?idiomaAplicacao=1") or [])
                   if norm(p.get("tpoProducao")) == "programa de computador"]

    d = {
        "informacoes_pessoais": {
            "id_lattes": id_lattes,
            "nome_completo": dg["NOME-COMPLETO"].strip(),
            "nome_citacoes": dg.get("NOME-EM-CITACOES-BIBLIOGRAFICAS", ""),
            "atualizacao_cv": f"{dt[:2]}/{dt[2:4]}/{dt[4:]}" if len(dt) == 8 else "",
        },
        "areas_de_atuacao": areas,
        "producao_bibliografica": pb,
        "producao_tecnica": pt,
        "patentes_registros": {"programas_computador": registrados},
        "orientacoes": orientacoes(api.xml("orientacoes"), avisos),
        "premios_titulos": premios,
        **projetos(api.xml("atuacoes")),
    }
    d = limpa(d)
    os.makedirs(os.path.join(saida, "json"), exist_ok=True)
    with open(os.path.join(saida, "json", f"{id_lattes}.json"), "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    return d, avisos


def tem_foto(id_lattes):
    """True se o currículo tem foto publicada (a API responde 404 quando não tem)."""
    req = urllib.request.Request(FOTO.format(id=id_lattes), headers={"User-Agent": UA}, method="HEAD")
    for n in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status == 200
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return False
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            pass
        time.sleep(5 * (n + 1))
    return None   # não deu para saber: o site tenta carregar e, se falhar, mostra o círculo


def fotos(saida, ids_docentes):
    """Verifica quais coautores (com ID Lattes) têm foto; grava fotos.json {id: true/false}."""
    ids = set()
    for arq in os.listdir(os.path.join(saida, "json")):
        d = json.load(open(os.path.join(saida, "json", arq), encoding="utf-8"))
        for itens in d["producao_bibliografica"].values():
            for it in itens:
                ids |= {c["id"] for c in it.get("coautores") or [] if re.fullmatch(r"\d{16}", c.get("id") or "")}
        for g in d["orientacoes"].values():
            for itens in g.values():
                ids |= {o["id_lattes"] for o in itens if re.fullmatch(r"\d{16}", o.get("id_lattes") or "")}
    ids -= set(ids_docentes)
    out = {}
    for i in sorted(ids):
        out[i] = tem_foto(i)
        time.sleep(PAUSA / 3)
    with open(os.path.join(saida, "fotos.json"), "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(f"fotos: {sum(1 for v in out.values() if v)} de {len(out)} coautores com currículo vinculado têm foto")


def main(lista, saida):
    ids = []
    for linha in open(lista, encoding="utf-8"):
        m = re.match(r"\s*(\d{16})\b", linha)
        if m:
            ids.append(m.group(1))
    if not ids:
        sys.exit(f"nenhum ID Lattes em {lista}")
    falhas = []
    for i, mid in enumerate(ids, 1):
        try:
            d, avisos = coletar(mid, saida)
            pb = d["producao_bibliografica"]
            n_or = sum(len(v) for g in d["orientacoes"].values() for v in g.values())
            print(f"[{i}/{len(ids)}] {d['informacoes_pessoais']['nome_completo']} "
                  f"(CV de {d['informacoes_pessoais']['atualizacao_cv']}): "
                  f"{len(pb['artigos_periodicos'])} periódicos, {len(pb['trabalhos_completos_congressos'])} congressos, "
                  f"{n_or} orientações, {len(d['premios_titulos'])} prêmios")
            for a in avisos:
                print(f"    aviso: {a}")
        except Exception as e:   # segue com os demais; o atualizar.sh confere o total antes de publicar
            falhas.append(mid)
            print(f"[{i}/{len(ids)}] ERRO em {mid}: {e}", file=sys.stderr)
    if falhas:
        sys.exit(f"falha na coleta de {len(falhas)} docente(s): {', '.join(falhas)}")
    fotos(saida, ids)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
