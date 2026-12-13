#!/usr/bin/env python3
"""Gera invest/dados.json para a página pública de ranking de ações (invest/index.html).

Só dados PÚBLICOS de mercado, nenhum dado pessoal:
  - Fundamentus: indicadores de todas as ações da B3 (tabela geral) e o setor de cada uma;
  - Yahoo Finance: histórico de preços e dividendos (invest/hist/TICKER.json) das ações com liquidez.
O ranking (filtros, pesos e notas) é calculado no navegador, a partir deste arquivo.

Uso: python3 scripts/invest_dados.py [--sem-setores] [--sem-historico]
Se uma fonte falhar, reaproveita o que já estava no dados.json anterior.
"""
import datetime as dt
import json
import math
import re
import statistics
import sys
import time
from pathlib import Path

import lxml.html
import requests

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "invest" / "dados.json"
HIST = RAIZ / "invest" / "hist"
LIQ_HIST = 500_000

UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)"}
FUND_URL = "https://www.fundamentus.com.br/resultado.php"
FUND_SETORES_URL = "https://www.fundamentus.com.br/buscaavancada.php"
YAHOO_CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{}.SA"

COLUNAS = {
    "Papel": "ticker", "Cotação": "cotacao", "P/L": "pl", "P/VP": "pvp",
    "Div.Yield": "dy", "Mrg Ebit": "mrg_ebit", "Mrg. Líq.": "mrg_liq",
    "Liq. Corr.": "liq_corr", "ROIC": "roic", "ROE": "roe",
    "Liq.2meses": "liquidez", "Patrim. Líq": "patrimonio",
    "Dív.Líq/ Patrim.": "div_pl", "Cresc. Rec.5a": "cresc_rec",
}
PERCENTUAIS = {"dy", "mrg_ebit", "mrg_liq", "roic", "roe", "cresc_rec"}

s = requests.Session()
s.headers.update(UA)


def _num(txt, pct=False):
    txt = txt.replace("%", "").replace(".", "").replace(",", ".").strip()
    try:
        v = float(txt)
    except ValueError:
        return None
    return v / 100 if pct else v


def fundamentos():
    r = s.get(FUND_URL, timeout=30)
    r.raise_for_status()
    tab = lxml.html.fromstring(r.text).xpath("//table")[0]
    campos = [COLUNAS.get(th.text_content().strip()) for th in tab.xpath(".//thead//th")]
    dados = []
    for tr in tab.xpath(".//tbody/tr"):
        a = {}
        for campo, td in zip(campos, tr.xpath("./td")):
            txt = td.text_content().strip()
            if campo == "ticker":
                a[campo] = txt
            elif campo:
                a[campo] = _num(txt, campo in PERCENTUAIS)
        if a.get("ticker"):
            dados.append(a)
    if len(dados) < 100:
        raise RuntimeError("tabela do Fundamentus incompleta")
    return dados


def setores():
    r = s.get(FUND_SETORES_URL, timeout=30)
    r.encoding = "iso-8859-1"
    bloco = re.search(r'<select[^>]*name="setor".*?</select>', r.text, re.S)
    opcoes = re.findall(r'<option value="(\d+)"[^>]*>([^<]+)</option>', bloco.group(0) if bloco else "")
    mapa, falhas = {}, 0
    for cod, nome in opcoes:
        for tentativa in range(3):
            try:
                p = s.get(FUND_URL, params={"setor": cod}, timeout=30)
                p.raise_for_status()
                if not p.text.strip():
                    raise RuntimeError("resposta vazia")
                for t in lxml.html.fromstring(p.text).xpath("//table//tbody/tr/td[1]//a/text()"):
                    mapa[t.strip()] = nome.strip()
                break
            except Exception:
                time.sleep(10 * (tentativa + 1))
        else:
            falhas += 1
        time.sleep(3)  # o Fundamentus limita requisições seguidas
    print(f"[setores] {len(mapa)} ações, {falhas} setores com falha", flush=True)
    if len(mapa) < 300 or falhas >= 5:
        raise RuntimeError("cobertura de setores baixa")
    return mapa


INDICES = {"IBOV": "%5EBVSP"}  # Ibovespa: ^BVSP no Yahoo


def yahoo(ticker, faixa, intervalo):
    """Fechamentos [[t, preço]] e dividendos [[t, valor]] do Yahoo Finance."""
    url = YAHOO_CHART.replace("{}.SA", INDICES[ticker]) if ticker in INDICES else YAHOO_CHART.format(ticker)
    r = s.get(url, params={"range": faixa, "interval": intervalo, "events": "div"}, timeout=20)
    r.raise_for_status()
    res = r.json()["chart"]["result"][0]
    closes = res["indicators"]["quote"][0].get("close") or []
    casas = lambda v: round(v, 4 if v < 1 else 2)
    pts = [[t, casas(c)] for t, c in zip(res.get("timestamp") or [], closes) if c]
    divs = sorted([ev["date"], round(float(ev["amount"] or 0), 6)]
                  for ev in ((res.get("events") or {}).get("dividends") or {}).values())
    return pts, divs


def historico(ticker):
    """Séries do gráfico da página da ação (diária 2 anos, semanal 10 anos, mensal desde o início)
    e dividendos. Os dividendos vêm da mesma consulta do portal local (10 anos, mensal): o Yahoo
    devolve eventos diferentes conforme o período pedido."""
    out = {}
    for chave, faixa, intervalo in (("m", "max", "1mo"), ("d", "2y", "1d"), ("w", "10y", "1wk"), ("_m10", "10y", "1mo")):
        out[chave], divs = yahoo(ticker, faixa, intervalo)
        time.sleep(0.3)
    out["v"] = divs
    return out


def anos_e_precos(h):
    ano = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).year
    anos, precos = {}, {}
    for t, v in h["v"]:
        anos[ano(t)] = anos.get(ano(t), 0.0) + v
    for t, c in h["_m10"]:
        precos.setdefault(ano(t), []).append(c)
    return anos, {k: sum(v) / len(v) for k, v in precos.items()}, (min(precos) if precos else None)


def metricas_div(anos, precos, primeiro_ano, ano_ref):
    """Mesma lógica do portal local (invest/dividendos.py)."""
    primeiro = max(primeiro_ano or ano_ref - 9, ano_ref - 9)
    serie = [(a, anos.get(a, 0.0)) for a in range(primeiro + 1, ano_ref + 1)]  # 1º ano é parcial
    if not serie or not any(v > 0 for _, v in serie):
        return None
    seguidos = 0
    for _, v in reversed(serie):
        if v <= 0:
            break
        seguidos += 1
    ult5 = [v for _, v in serie[-5:]]
    dys = [anos.get(a, 0.0) / precos[a] for a, _ in serie[-5:] if precos.get(a)]
    cresc = None
    if len(serie) >= 6:
        rec, ant = (serie[-1][1] + serie[-2][1]) / 2, (serie[-5][1] + serie[-6][1]) / 2
        if ant > 0 and rec > 0:
            cresc = (rec / ant) ** (1 / 4) - 1
    regular = None
    if len(ult5) >= 3 and statistics.mean(ult5) > 0:
        regular = max(0.0, 1 - statistics.pstdev(ult5) / statistics.mean(ult5))
    cortes = sum(1 for (_, v0), (_, v1) in zip(serie[-6:], serie[-5:]) if v0 > 0 and v1 < 0.7 * v0)
    return {
        "anos_seguidos": seguidos, "dy_medio": sum(dys) / len(dys) if dys else None,
        "cresc_div": cresc, "regularidade": regular, "cortes": cortes,
        "serie": [[a, round(v, 4)] for a, v in serie],
    }


def arred(v, n=4):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    return round(v, n)


def main():
    args = set(sys.argv[1:])
    antigo = json.loads(SAIDA.read_text()) if SAIDA.exists() else {}
    ant_acoes = {a["ticker"]: a for a in antigo.get("acoes", [])}
    falhas = []

    try:
        fund = fundamentos()
        ts_fund = dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes")
    except Exception as e:
        print(f"[fundamentus] FALHOU: {e}", flush=True)
        if not ant_acoes:
            raise
        falhas.append("fundamentus")
        fund, ts_fund = list(ant_acoes.values()), antigo.get("atualizado")

    mapa_set = None
    if "--sem-setores" not in args:
        try:
            mapa_set = setores()
        except Exception as e:
            print(f"[setores] FALHOU: {e}", flush=True)
            falhas.append("setores")
    if mapa_set is None:
        mapa_set = {t: a.get("setor") for t, a in ant_acoes.items() if a.get("setor")}

    ano_ref = dt.date.today().year - 1
    acoes = []
    for a in fund:
        t = a["ticker"]
        x = {k: (a.get(k) if k == "ticker" else arred(a.get(k))) for k in COLUNAS.values()}
        x["setor"] = mapa_set.get(t) or (ant_acoes.get(t) or {}).get("setor")
        # métricas de dividendos: só para quem tem chance de passar nos filtros (liquidez e lucro)
        if (a.get("liquidez") or 0) >= 1_000_000 and (a.get("pl") or 0) > 0 and (a.get("dy") or 0) > 0:
            x["div"] = (ant_acoes.get(t) or {}).get("div")
            x["_buscar_div"] = True
        # gráfico de preços: ações com liquidez mínima de R$ 0,5 mi/dia
        x["hist"] = (a.get("liquidez") or 0) >= LIQ_HIST
        acoes.append(x)

    if "--sem-historico" not in args:
        HIST.mkdir(parents=True, exist_ok=True)
        alvo = [x for x in acoes if x["hist"]]
        erros = 0
        for x in alvo:
            try:
                h = historico(x["ticker"])
                if x.get("_buscar_div"):
                    x["div"] = metricas_div(*anos_e_precos(h), ano_ref)
                h.pop("_m10")
                (HIST / f"{x['ticker']}.json").write_text(json.dumps(h, separators=(",", ":")))
            except Exception:
                erros += 1  # mantém o histórico anterior, se havia
        print(f"[historico] {len(alvo)} ações, {erros} falhas", flush=True)
        if alvo and erros > len(alvo) / 2:
            falhas.append("historico")
        # índice Ibovespa (gráfico da página inicial)
        try:
            h = historico("IBOV")
            h.pop("_m10")
            h["v"] = []
            (HIST / "IBOV.json").write_text(json.dumps(h, separators=(",", ":")))
        except Exception as e:
            print(f"[ibovespa] FALHOU: {e}", flush=True)
            falhas.append("ibovespa")
        # apaga gráficos de ações que saíram da bolsa
        vivos = {x["ticker"] for x in acoes} | set(INDICES)
        for f in HIST.glob("*.json"):
            if f.stem not in vivos:
                f.unlink()
    for x in acoes:
        x["hist"] = x["hist"] and (HIST / f"{x['ticker']}.json").exists()
        if not x["hist"]:
            x.pop("hist")
        x.pop("_buscar_div", None)
        if x.get("div"):
            d = x["div"]
            for k in ("dy_medio", "cresc_div", "regularidade"):
                d[k] = arred(d.get(k))
        else:
            x.pop("div", None)

    acoes.sort(key=lambda x: x["ticker"])
    SAIDA.parent.mkdir(exist_ok=True)
    SAIDA.write_text(json.dumps({"atualizado": ts_fund, "ano_ref": ano_ref, "acoes": acoes},
                                ensure_ascii=False, separators=(",", ":")))
    print(f"[ok] {len(acoes)} ações → {SAIDA.relative_to(RAIZ)} ({SAIDA.stat().st_size // 1024} KB)", flush=True)
    if falhas:
        print(f"[aviso] fontes com falha: {', '.join(falhas)}", flush=True)
        sys.exit(2)


if __name__ == "__main__":
    main()
