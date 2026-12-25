"""Previsão de AMANHÃ para as cidades do cidades.txt, no mesmo formato de entrada.

Fonte principal: Climatempo (raspagem da página "amanhã" de cada cidade).
Fallback:        API Open-Meteo (cidade sem página/ID, rede fora, página fora do padrão).

Uso:
    python clima_simples.py cidades.txt [previsao.txt] [--sem-busca] [--sem-repetir]
                                        [--salvar-html PASTA]
    python clima_simples.py --mapear-rn      (uma vez: descobre os IDs das cidades do RN e grava no cache)

Se alguma cidade cair no fallback da Open-Meteo (ex.: site fora/404), o script espera
ESPERA_REPETIR segundos e tenta de novo essas cidades no Climatempo antes de entregar
(desliga com --sem-repetir).

Saída (cada "* Cidade" vira):
    Cidade            <- ganha " *" quando algum dado veio da Open-Meteo em vez do Climatempo

    MÁXIMA°
    MÍNIMA°

    Panorama
"""
import argparse
import json
import math
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import deque
from datetime import datetime, timedelta, timezone
from html import unescape
from pathlib import Path

PASTA = Path(__file__).resolve().parent
ARQ_IDS = PASTA / "climatempo_ids.json"      # cache de IDs descobertos (pode editar à mão)
UF = "rn"
TZ = timezone(timedelta(hours=-3))           # America/Fortaleza (sem horário de verão)
PAUSA = 0.8                                  # segundos entre requisições ao site
ESPERA_REPETIR = 45                          # espera antes da 2ª tentativa das cidades que falharam
                                             # (o 404 do site costuma ficar cacheado ~2 min)
MAX_PAGINAS_BUSCA = 10                       # páginas exploradas por cidade nova (uso diário)
MAX_PAGINAS_MAPA = 400                       # limite do --mapear-rn
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

# IDs do Climatempo conferidos nas páginas do site (chave = nome sem acento/espaço).
IDS_BASE = {
    "japi": 6306, "natal": 334, "mossoro": 333, "parnamirim": 2593, "saogoncalodoamarante": 2594,
    "macaiba": 1373, "extremoz": 6296, "saojosedemipibu": 2595,
    "grossos": 5649, "barauna": 5281, "areiabranca": 5894, "serradomel": 6323,
    "governadordixseptrosado": 5283,
    "caico": 1367, "touros": 6333, "saofernando": 6141, "timbaubadosbatistas": 5688,
    "saojosedoserido": 6326, "jardimdepiranhas": 5221, "saojoaodosabugi": 5331,
}

LINK_CIDADE = re.compile(r"/previsao-do-tempo/(?:[\w-]+/)?cidade/(\d+)/([a-z0-9-]+?)-" + UF + r"(?![a-z0-9])", re.I)
RE_CHUVA = re.compile(r"chuv|pancada|trovoad|garoa|temporal|tempestade", re.I)
RE_ICONE = re.compile(r"^(Sol|Noite|Nublado|Céu|Chuva|Pancadas|Trovoada|Garoa|Neblina|Nevoeiro|Tempestade)\b", re.I)
SOL_LIMPO = {"sol", "sol com algumas nuvens", "sol com poucas nuvens"}


def chave(nome):
    s = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)


# ------------------------------------------------------------------ rede
_ultima = [0.0]


def baixar(url, tentativas=2, timeout=20):
    ultimo = None
    for _ in range(tentativas):
        espera = PAUSA - (time.time() - _ultima[0])
        if espera > 0:
            time.sleep(espera)
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9",
                "Accept": "text/html,application/xhtml+xml"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                bruto = r.read()
                charset = r.headers.get_content_charset() or "utf-8"
            _ultima[0] = time.time()
            return bruto.decode(charset, errors="replace")
        except Exception as e:
            ultimo = e
            _ultima[0] = time.time()
            if _ + 1 < tentativas:
                time.sleep(1.5)
    raise ultimo


def get_json(url, **params):
    req = urllib.request.Request(url + ("?" + urllib.parse.urlencode(params) if params else ""),
                                 headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)


# ------------------------------------------------------- cache de IDs
def carregar_ids():
    ids, explorados = dict(IDS_BASE), set()
    try:
        dados = json.loads(ARQ_IDS.read_text(encoding="utf-8-sig"))
        ids.update({k: int(v) for k, v in dados.get("ids", {}).items()})
        explorados = set(int(x) for x in dados.get("explorados", []))
    except FileNotFoundError:
        pass
    except Exception as e:
        print(f"AVISO: cache {ARQ_IDS.name} ilegível ({e}); ignorando.", file=sys.stderr)
    return ids, explorados


def salvar_ids(ids, explorados):
    try:
        ARQ_IDS.write_text(json.dumps({"ids": ids, "explorados": sorted(explorados)},
                                      ensure_ascii=False, indent=1), encoding="utf-8")
    except Exception as e:
        print(f"AVISO: não consegui gravar {ARQ_IDS.name}: {e}", file=sys.stderr)


def url_amanha(cid, slug):
    return f"https://www.climatempo.com.br/previsao-do-tempo/amanha/cidade/{cid}/{slug}-{UF}"


def descobrir_id(k, ids, explorados, limite=MAX_PAGINAS_BUSCA):
    """Procura o ID da cidade 'k' nos links de 'Proximidades' das páginas já conhecidas.
    k=None e limite grande = mapeia tudo que for alcançável (usado por --mapear-rn)."""
    fila = deque(i for i in dict.fromkeys(ids.values()) if i not in explorados)
    tentados, paginas, falhas = set(), 0, 0
    try:
        while fila and paginas < limite:
            cid = fila.popleft()
            if cid in explorados or cid in tentados:
                continue
            tentados.add(cid)
            paginas += 1
            print(f"    [busca {paginas}/{limite}] ID {cid} | {len(ids)} cidades conhecidas",
                  file=sys.stderr, flush=True)
            try:
                html = baixar(url_amanha(cid, "x"), tentativas=1, timeout=12)
            except Exception as e:
                falhas += 1
                print(f"    [busca] ID {cid} falhou: {e}", file=sys.stderr, flush=True)
                if falhas >= 3:
                    raise ConnectionError("site não respondeu 3 vezes seguidas")
                continue
            falhas = 0
            explorados.add(cid)
            for novo, slug in LINK_CIDADE.findall(html):
                kn = chave(slug)
                if kn not in ids:
                    ids[kn] = int(novo)
                    fila.append(int(novo))
            if k and k in ids:
                print(f"    [busca] achado: {k} = {ids[k]}", file=sys.stderr, flush=True)
                return ids[k]
    finally:
        salvar_ids(ids, explorados)
    if k is None:
        return None
    raise LookupError(f"ID não encontrado em {paginas} páginas (rode --mapear-rn uma vez)")


# ------------------------------------------------------------ parsing
def meta(html, nome):
    for m in re.finditer(r"<meta\b[^>]*>", html, re.I):
        tag = m.group(0)
        n = re.search(r'(?:name|property)\s*=\s*["\']([^"\']+)["\']', tag, re.I)
        if n and n.group(1).lower() == nome.lower():
            c = re.search(r'content\s*=\s*["\']([^"\']*)["\']', tag, re.I)
            return unescape(c.group(1)).strip() if c else None
    return None


def so_texto(html):
    h = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", html)
    h = re.sub(r"(?s)<[^>]+>", " ", h)
    return re.sub(r"\s+", " ", unescape(h))


def panorama_site(chance, manha, tarde):
    """Classifica somente períodos presentes; ausência não significa céu nublado."""
    if not (manha and tarde):
        return None
    if any(RE_CHUVA.search(t) for t in (manha, tarde)):
        return "Nublado"
    if all(t.lower() in SOL_LIMPO for t in (manha, tarde)):
        return "Ensolarado"
    if any(re.search(r"neblina|nevoeiro", t, re.I) for t in (manha, tarde)):
        return "Nublado"
    if any(re.search(r"nublad|nuvens", t, re.I) for t in (manha, tarde)):
        return "Nublado"
    return None


def periodos_site(html):
    """Lê os ícones de Manhã e Tarde no bloco 'periods-icons__today' (Madrugada/Manhã/Tarde/Noite),
    associando cada ícone ao rótulo do período. Se o bloco ou os rótulos mudarem, devolve (None, None)."""
    i = html.find("periods-icons__today")
    if i < 0:
        return None, None
    pares = re.findall(r'title\s*=\s*"([^"]*)"[^>]*>\s*<p[^>]*periods-text[^>]*>\s*([^<]+?)\s*</p>',
                       html[i:i + 4000], re.S)
    per = {}
    for titulo, rotulo in pares[:4]:
        titulo = unescape(titulo).strip()
        if RE_ICONE.match(titulo):
            per[chave(rotulo)] = titulo
    if len(pares) < 4 or "manha" not in per or "tarde" not in per:
        return None, None
    return per["manha"], per["tarde"]


def extrair_site(html, nome, hoje=None):
    hoje = hoje or datetime.now(TZ).date()
    amanha = hoje + timedelta(days=1)

    t = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    titulo = unescape(t.group(1)).strip() if t else ""
    m = re.search(r"Amanh[ãa]\s+em\s+(.+?)\s*\(([A-Za-z]{2})\)", titulo)
    if not m:
        raise ValueError("título da página fora do padrão")
    if chave(m.group(1)) != chave(nome) or m.group(2).lower() != UF:
        raise ValueError(f"página é de {m.group(1)} ({m.group(2)}), não de {nome}")

    txt = so_texto(html)
    d = re.search(r"Amanh[ãa]\s+em\s+(\d{2})/(\d{2})", txt)
    if not d:
        raise ValueError("data da página não encontrada (não dá para garantir que é de amanhã)")
    if (int(d[1]), int(d[2])) != (amanha.day, amanha.month):
        raise ValueError(f"página é de {d[1]}/{d[2]}, esperado {amanha:%d/%m}")

    mx, mn = meta(html, "tmax"), meta(html, "tmin")
    try:
        mx, mn = int(float(mx)), int(float(mn))
    except (TypeError, ValueError):
        f = re.search(r"temperaturas entre (\d+)°\s*e\s*(\d+)°", txt)
        if not f:
            raise ValueError("temperaturas não encontradas")
        mn, mx = int(f[1]), int(f[2])
    if not (-10 <= mn <= mx <= 55):
        raise ValueError(f"temperaturas incoerentes (mín {mn}, máx {mx})")

    c = re.search(r"(\d+)\s*%\s*de chance", txt)
    chance = int(c[1]) if c else None
    try:
        if chance is None and float(meta(html, "chuvamm")) == 0:
            chance = 0
    except (TypeError, ValueError):
        pass

    manha, tarde = periodos_site(html)
    return {"max": mx, "min": mn, "panorama": panorama_site(chance, manha, tarde),
            "chance": chance, "manha": manha, "tarde": tarde}


# --------------------------------------------------------- fallback API
def panorama_codigo(codigo, chuva=None):
    if codigo in (0, 1):
        return "Ensolarado"
    if codigo in (2, 3, 45, 48):
        return "Nublado"
    if codigo in (51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99):
        return "Nublado"
    raise ValueError(f"condição meteorológica sem ícone compatível: {codigo!r}")


def achar_cidade_api(nome):
    res = get_json("https://geocoding-api.open-meteo.com/v1/search",
                   name=nome, count=10, language="pt", countryCode="BR").get("results", [])
    for r in res:
        if (r.get("admin1") == "Rio Grande do Norte"
                and r.get("country_code") == "BR"
                and chave(r.get("name", "")) == chave(nome)):
            return r
    return None                          # não usa homônimo de outro estado


def previsao_api(nome, hoje=None):
    hoje = hoje or datetime.now(TZ).date()
    alvo = (hoje + timedelta(days=1)).isoformat()
    c = achar_cidade_api(nome)
    if not c:
        raise LookupError("cidade com nome exato não encontrada no RN na API")
    d = get_json("https://api.open-meteo.com/v1/forecast",
                 latitude=c["latitude"], longitude=c["longitude"],
                 daily="weather_code,temperature_2m_max,temperature_2m_min",
                 timezone="America/Fortaleza", start_date=alvo, end_date=alvo)["daily"]
    if d.get("time", []).count(alvo) != 1:
        raise ValueError(f"API sem data única correspondente a amanhã: {alvo}")
    i = d["time"].index(alvo)
    mx, mn, codigo = (d[k][i] for k in
                     ("temperature_2m_max", "temperature_2m_min", "weather_code"))
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v)
           for v in (mx, mn, codigo)):
        raise ValueError("API retornou dados ausentes ou inválidos")
    if not -10 <= mn <= mx <= 55:
        raise ValueError("API retornou temperaturas incoerentes")
    return {"max": round(mx), "min": round(mn), "panorama": panorama_codigo(codigo)}


# ------------------------------------------------------------ orquestração
def buscar_site(nome, estado, opts):
    ids, explorados = estado
    k = chave(nome)
    cid = ids.get(k) or descobrir_id(k, ids, explorados, limite=getattr(opts, "limite_busca", MAX_PAGINAS_BUSCA))
    html = baixar(url_amanha(cid, k))
    if opts.salvar_html:
        pasta = Path(opts.salvar_html)
        pasta.mkdir(parents=True, exist_ok=True)
        (pasta / f"{k}_{cid}.html").write_text(html, encoding="utf-8")
    return extrair_site(html, nome)


def previsao_amanha(nome, estado, opts):
    """Retorna (máx, mín, panorama, fonte)."""
    parcial = None
    try:
        d = buscar_site(nome, estado, opts)
        if d["panorama"] is not None:
            return f"{d['max']}°", f"{d['min']}°", d["panorama"], "Climatempo"
        parcial = d
        motivo = "panorama indisponível no Climatempo"
    except Exception as e:
        motivo = f"site falhou: {e}"
    try:
        d = previsao_api(nome)
        return f"{d['max']}°", f"{d['min']}°", d["panorama"], f"API Open-Meteo ({motivo})"
    except Exception as e:
        if parcial is not None:
            return f"{parcial['max']}°", f"{parcial['min']}°", f"ERRO - {motivo}; API: {e}", "falha"
        return "--", "--", f"ERRO - {motivo}; API: {e}", "falha"


def tentar_cidade(cidade, estado, opts):
    """Busca a previsão de uma cidade e devolve (bloco de 7 linhas, fonte)."""
    mx, mn, pan, fonte = previsao_amanha(cidade, estado, opts)
    print(f"    {mx} / {mn} / {pan}  [{fonte}]", file=sys.stderr, flush=True)
    usou_api = fonte.startswith("API Open-Meteo")
    bloco = [cidade + (" *" if usou_api else ""), "", mx, mn, "", pan, ""]
    return bloco, fonte


def processar(texto, estado=None, opts=None):
    estado = estado or carregar_ids()
    opts = opts or argparse.Namespace(so_api=False, debug=False, salvar_html=None,
                                      sem_repetir=False)
    repetir = not getattr(opts, "sem_repetir", False) and not opts.so_api

    saida = []
    pos_por_nome = {}                 # cidade -> posições onde o bloco de 7 linhas começa
    ordem = []                        # cidades na ordem de aparição (sem repetir)
    fontes = {}                       # cidade -> fonte final

    # ---------------- 1ª passada ----------------
    for linha in texto.splitlines():
        s = linha.strip()
        if s and s[0] in "*-•":
            cidade = s.lstrip("*-• ").strip()
            print(f"  > {cidade}", file=sys.stderr, flush=True)
            bloco, fonte = tentar_cidade(cidade, estado, opts)
            pos_por_nome.setdefault(cidade, []).append(len(saida))
            if cidade not in fontes:
                ordem.append(cidade)
            fontes[cidade] = fonte
            saida += bloco
        elif s:
            saida += [s, ""]

    # ---------------- 2ª passada (site instável / 404 cacheado) ----------------
    if repetir:
        pendentes = sorted(c for c in ordem
                           if fontes[c] == "falha" or fontes[c].startswith("API Open-Meteo"))
        if pendentes:
            print(f"\n  Site falhou para {len(pendentes)} cidade(s): {', '.join(pendentes)}",
                  file=sys.stderr, flush=True)
            print(f"  Aguardando {ESPERA_REPETIR}s para tentar de novo no Climatempo...",
                  file=sys.stderr, flush=True)
            time.sleep(ESPERA_REPETIR)
            melhorados = []
            for cidade in pendentes:
                print(f"  > {cidade} (2ª tentativa)", file=sys.stderr, flush=True)
                bloco, fonte = tentar_cidade(cidade, estado, opts)
                if fonte != "falha" and (fontes[cidade] == "falha" or fonte.startswith("Climatempo")):
                    for pos in pos_por_nome[cidade]:
                        saida[pos:pos + 7] = bloco
                    fontes[cidade] = fonte
                    if fonte.startswith("Climatempo"):
                        melhorados.append(cidade)
                else:
                    det = "segue sem dados (ERRO)." if fonte == "falha" \
                        else "segue com os dados da Open-Meteo."
                    print(f"    {det}", file=sys.stderr, flush=True)
            if melhorados:
                print("  Recuperados do Climatempo na 2ª tentativa: " + ", ".join(melhorados),
                      file=sys.stderr, flush=True)

    com_asterisco = [c for c in ordem if fontes[c].startswith("API Open-Meteo")]
    salvar_ids(*estado)
    if com_asterisco:
        print("\n  Com * (dados da Open-Meteo, não do Climatempo): " + ", ".join(com_asterisco),
              file=sys.stderr, flush=True)
    return "\n".join(saida) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("entrada", nargs="?")
    ap.add_argument("saida", nargs="?", default="previsao.txt")
    ap.set_defaults(so_api=False)
    ap.add_argument("--sem-busca", action="store_true", help="não procura ID de cidade nova (usa a API nela)")
    ap.add_argument("--mapear-rn", action="store_true", help="mapeia os IDs das cidades do RN e grava no cache")
    ap.add_argument("--salvar-html", metavar="PASTA", help="grava o HTML baixado de cada cidade (diagnóstico)")
    ap.add_argument("--sem-repetir", action="store_true",
                    help="não tenta de novo no Climatempo as cidades que caíram na API")
    opts = ap.parse_args()
    opts.limite_busca = 0 if opts.sem_busca else MAX_PAGINAS_BUSCA

    if opts.mapear_rn:
        ids, explorados = carregar_ids()
        print(f"Mapeando cidades do RN a partir de {len(ids)} IDs conhecidos (pode levar alguns minutos)...",
              file=sys.stderr)
        descobrir_id(None, ids, explorados, limite=MAX_PAGINAS_MAPA)
        print(f"Pronto: {len(ids)} cidades no cache ({ARQ_IDS.name}).", file=sys.stderr)
        return
    if not opts.entrada:
        ap.error("informe o arquivo de cidades (ex.: cidades.txt) ou use --mapear-rn")

    resultado = processar(Path(opts.entrada).read_text(encoding="utf-8-sig"), opts=opts)
    open(opts.saida, "w", encoding="utf-8").write(resultado)
    print(resultado)
    if "ERRO -" in resultado:
        print("ATENÇÃO: previsão incompleta; revisar antes de usar no jornal.", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
