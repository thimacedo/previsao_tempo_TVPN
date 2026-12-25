r"""DaVinci Resolve: aplica previsao.txt na timeline de previsão do tempo.

Onde colocar (Windows):
  %APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Edit\
Rodar: Workspace > Scripts > Edit > resolve_previsao   (saída em Workspace > Console)

Formatos aceitos no previsao.txt (o clima_simples.py gera o 1º):
  1) Multilinha:
         Cidade             <- pode terminar com " *" (veio da Open-Meteo)
         (vazio)
         MÁXIMA°
         MÍNIMA°
         (vazio)
         Panorama
  2) Linha única (legado):  * Cidade: MÁXIMA° / MÍNIMA° - Panorama

Cidade com "ERRO" ou panorama fora de Ensolarado/Nublado/Chuvoso é ignorada
(com aviso no Console) e não altera a timeline.
"""
import re
from pathlib import Path

# ================== CONFIGURAÇÃO (ajuste à sua timeline) ==================
ARQUIVO = r"C:\caminho\para\previsao.txt"  # previsao.txt gerado pelo executar_clima.bat
DRY_RUN = True            # True = só mostra o que faria; mude para False para aplicar
TRILHA_BASE = 1           # trilha com "BASE PREVISÃO DO TEMPO.mp4" (1 clipe = 1 bloco)

# Uma entrada por posição da cidade na tela (1ª, 2ª, 3ª). Números = trilhas V.
# "icones": uma trilha por panorama; o script liga a certa e desliga as outras.
SLOTS = [
    {"nome": 3, "max": 4,  "min": 11, "icones": {"Ensolarado": 14, "Nublado": 2, "Chuvoso": 15}},
    {"nome": 6, "max": 7,  "min": 12, "icones": {"Ensolarado": 5,  "Nublado": 16, "Chuvoso": 17}},
    {"nome": 9, "max": 10, "min": 13, "icones": {"Ensolarado": 18, "Nublado": 8, "Chuvoso": 19}},
]
# ==========================================================================

try:
    resolve  # o Resolve injeta este objeto quando roda em Workspace > Scripts
except NameError:
    try:
        from DaVinciResolveScript import scriptapp
        resolve = scriptapp("Resolve")
    except ImportError:
        resolve = None

PANORAMAS = ("Ensolarado", "Nublado", "Chuvoso")
LINHA = re.compile(r"^\*\s*(.+?):\s*(-?\d+)°\s*/\s*(-?\d+)°\s*-\s*(\w+)\s*$")
TEMP = re.compile(r"^-?\d+\s*°$")


def achar_arquivo():
    """Usa ARQUIVO se existir; senão tenta um previsao.txt ao lado deste script."""
    candidatos = [Path(ARQUIVO)]
    try:
        candidatos.append(Path(__file__).resolve().parent / "previsao.txt")
    except NameError:
        pass
    for c in candidatos:
        if c.is_file():
            return c
    return None


def ler_previsao(caminho):
    """Lê os dois formatos e devolve [[{cidade, max, min, pan}, ...], ...]."""
    blocos = []
    linhas = Path(caminho).read_text(encoding="utf-8").splitlines()

    def add(nome, mx, mn, pan):
        blocos[-1].append({"cidade": nome, "max": mx, "min": mn, "pan": pan})

    i, n = 0, len(linhas)
    while i < n:
        s = linhas[i].strip()
        if not s:
            i += 1
            continue
        if s.lower().startswith("bloco"):
            blocos.append([])
            i += 1
            continue
        m = LINHA.match(s)
        if m:                                    # formato legado de linha única
            if not blocos:
                print("Linha fora de bloco ignorada:", s)
            else:
                add(m[1], int(m[2]), int(m[3]), m[4])    # 1º número = MÁXIMA
            i += 1
            continue
        if not blocos:
            print("Linha fora de bloco ignorada:", s)
            i += 1
            continue
        # formato multilinha: esta linha é o nome da cidade
        cidade = re.sub(r"^\s*\*+\s*", "", s)    # tolera "* Cidade" digitado à mão
        cidade = re.sub(r"\s*\*\s*$", "", cidade)  # tira o " *" do fallback
        j = i + 1
        while j < n and not linhas[j].strip():
            j += 1
        if j >= n or not TEMP.match(linhas[j].strip()):
            print(f"Cidade sem temperaturas, ignorada: {cidade}")
            i += 1
            continue
        mx = int(linhas[j].strip().rstrip("°").strip())
        j += 1
        while j < n and not linhas[j].strip():
            j += 1
        if j >= n or not TEMP.match(linhas[j].strip()):
            print(f"Cidade com só uma temperatura, ignorada: {cidade}")
            i += 1
            continue
        mn = int(linhas[j].strip().rstrip("°").strip())
        j += 1
        while j < n and not linhas[j].strip():
            j += 1
        pan = linhas[j].strip() if j < n else ""
        add(cidade, mx, mn, pan)
        i = j + 1
    return blocos


def item_no_bloco(tl, trilha, base):
    for it in tl.GetItemListInTrack("video", trilha) or []:
        if it.GetStart() < base.GetEnd() and it.GetEnd() > base.GetStart():
            return it
    return None


def set_texto(item, texto):
    comp = item.GetFusionCompByIndex(1)
    if not comp:
        return False
    for t in comp.GetToolList(False).values():
        if t.GetAttrs().get("TOOLS_RegID") == "TextPlus":
            t.SetInput("StyledText", texto)
            return True
    return False


def main():
    if resolve is None:
        print("Rode dentro do DaVinci Resolve: Workspace > Scripts > Edit > resolve_previsao.")
        return
    projeto = resolve.GetProjectManager().GetCurrentProject()
    if not projeto:
        print("ERRO: nenhum projeto aberto no Resolve.")
        return
    tl = projeto.GetCurrentTimeline()
    if not tl:
        print("ERRO: nenhuma timeline aberta.")
        return

    arq = achar_arquivo()
    if not arq:
        print(f"ERRO: previsao.txt não encontrado. Configurado em ARQUIVO: {ARQUIVO}")
        return
    print(f"Lendo: {arq}")
    blocos = ler_previsao(arq)
    if not any(blocos):
        print("AVISO: nenhuma cidade lida do arquivo — confira o formato do previsao.txt.")
        return

    bases = sorted(tl.GetItemListInTrack("video", TRILHA_BASE) or [], key=lambda i: i.GetStart())
    if len(bases) < len(blocos):
        print(f"ERRO: {len(blocos)} blocos no txt, mas só {len(bases)} clipes na V{TRILHA_BASE}.")
        return

    for n, (cidades, base) in enumerate(zip(blocos, bases), 1):
        if not cidades:
            print(f"[B{n}] bloco sem cidades no previsao.txt")
            continue
        for pos, c in enumerate(cidades):
            if pos >= len(SLOTS):
                print(f"[B{n}] {c['cidade']}: sem slot configurado para a posição {pos + 1}")
                continue
            slot = SLOTS[pos]
            if c["pan"] not in PANORAMAS:
                print(f"[B{n}] {c['cidade']}: panorama '{c['pan']}' inválido — cidade ignorada")
                continue
            textos = {"nome": c["cidade"], "max": f"{c['max']}°", "min": f"{c['min']}°"}
            for campo, texto in textos.items():
                it = item_no_bloco(tl, slot[campo], base)
                if not it:
                    print(f"[B{n}] {c['cidade']}: sem clipe '{campo}' na V{slot[campo]}")
                elif DRY_RUN:
                    print(f"[B{n}] V{slot[campo]} {campo} -> {texto}")
                elif not set_texto(it, texto):
                    print(f"[B{n}] V{slot[campo]}: não achei o Text+ (campo '{campo}')")
            for pan, trilha in slot["icones"].items():
                it = item_no_bloco(tl, trilha, base)
                if not it:
                    print(f"[B{n}] {c['cidade']}: sem ícone '{pan}' na V{trilha}")
                elif DRY_RUN:
                    print(f"[B{n}] V{trilha} {pan} -> {'LIGA' if pan == c['pan'] else 'desliga'}")
                else:
                    it.SetClipEnabled(pan == c["pan"])
    print("Fim (DRY_RUN)." if DRY_RUN else "Fim.")


main()
