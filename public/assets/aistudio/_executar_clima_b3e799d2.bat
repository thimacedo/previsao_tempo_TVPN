@echo off
setlocal
chcp 65001 >nul
set PYTHONUTF8=1

rem Roda na pasta onde este .bat esta (mantenha-o junto do clima_simples.py)
cd /d "%~dp0"

where python >nul 2>&1
if errorlevel 1 (
    echo Python nao encontrado. Instale o Python ou adicione-o ao PATH.
    pause
    exit /b 1
)

if not exist clima_simples.py (
    echo clima_simples.py nao encontrado em %cd%
    pause
    exit /b 1
)

if not exist cidades.txt (
    echo cidades.txt nao encontrado em %cd%
    pause
    exit /b 1
)

rem Primeira execucao: mapeia os IDs das cidades do RN no Climatempo (leva alguns minutos)
if not exist climatempo_ids.json (
    echo Primeira execucao: mapeando as cidades do RN no Climatempo...
    python clima_simples.py --mapear-rn
    echo.
)

echo Buscando a previsao de amanha...
echo.
python clima_simples.py cidades.txt previsao.txt
if errorlevel 1 (
    echo.
    echo O script terminou com erro. Veja as mensagens acima.
    pause
    exit /b 1
)

echo.
echo ------------------------------------------------------------
echo Resultado gravado em: %cd%\previsao.txt
echo Cidade com * = algum dado veio da Open-Meteo, nao do Climatempo.
echo ------------------------------------------------------------
pause
