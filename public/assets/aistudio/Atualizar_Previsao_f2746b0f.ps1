# PREVISÃO DO TEMPO RN
# Automação de um clique para DaVinci Resolve
# Reutiliza os scripts existentes no computador ILHA01.

$ErrorActionPreference = 'Stop'

$base = 'C:\Users\Public\Thiago'
$skill = 'C:\Users\ILHA01\.codex\skills\previsao-jornal-rn-resolve'
$runtime = 'C:\Users\ILHA01\Documents\Codex\2026-11-11\fa\work\resolve-ai-runtime'

$python = Join-Path $runtime '.venv\Scripts\python.exe'
$coletor = Join-Path $base 'clima_simples.py'
$cache = Join-Path $base 'climatempo_ids.json'
$cidades = Join-Path $base 'cidades.txt'

$aplicador = Join-Path $skill 'scripts\aplicar_previsao.py'
$enfileirador = Join-Path $skill 'scripts\enfileirar_blocos.py'

$data = (Get-Date).AddDays(1).ToString('yyyy-MM-dd')
$raiz = Join-Path $env:LOCALAPPDATA 'PrevisaoDoTempo'
$execucao = Join-Path $raiz "Execucoes\$data"
$temporario = Join-Path $execucao 'Coleta'
$saida = Join-Path $execucao 'Resolve'
$txt = Join-Path $execucao "previsao_$data.txt"
$log = Join-Path $execucao 'execucao.log'

New-Item -ItemType Directory -Force -Path $temporario, $saida |
    Out-Null

Start-Transcript -Path $log -Append | Out-Null

function Etapa($mensagem) {
    Write-Host "`n====================================" -ForegroundColor Cyan
    Write-Host $mensagem -ForegroundColor Cyan
    Write-Host "===================================="
}

function Verificar($arquivo) {
    if (-not (Test-Path -LiteralPath $arquivo -PathType Leaf)) {
        throw "Arquivo não encontrado: $arquivo"
    }
}

function ExecutarPython {
    param(
        [string]$Interpretador,
        [string[]]$Argumentos
    )

    $stdout = Join-Path $execucao 'python_stdout.log'
    $stderr = Join-Path $execucao 'python_stderr.log'

    $env:PYTHONIOENCODING = 'utf-8'

    # Construir argumentos preservando espaços nos caminhos
    $argumentosProcesso = foreach ($arg in $Argumentos) {
        if ($arg -match '[\s"]') {
            '"' + ($arg -replace '"', '\"') + '"'
        }
        else {
            $arg
        }
    }

    $processo = Start-Process `
        -FilePath $Interpretador `
        -ArgumentList $argumentosProcesso `
        -Wait `
        -PassThru `
        -NoNewWindow `
        -RedirectStandardOutput $stdout `
        -RedirectStandardError $stderr

    if (Test-Path $stdout) {
        Get-Content $stdout -Encoding UTF8 |
            ForEach-Object { Write-Host $_ }
    }

    if (Test-Path $stderr) {
        Get-Content $stderr -Encoding UTF8 |
            ForEach-Object { Write-Host $_ }
    }

    if ($processo.ExitCode -ne 0) {
        throw "Python terminou com erro. Código: $($processo.ExitCode)"
    }
}
try {
    Etapa '1. VERIFICANDO O SISTEMA'

    foreach ($arquivo in @(
        $coletor,
        $cache,
        $cidades,
        $python,
        $aplicador,
        $enfileirador
    )) {
        Verificar $arquivo
    }

    $pythonColeta = (Get-Command python -ErrorAction Stop).Source

    # Evita reutilizar resultados antigos.
    if (Test-Path $txt) {
        throw "Já existe previsão para $data. Verifique antes de substituir: $txt"
    }

    Etapa '2. PREPARANDO A COLETA'

    Copy-Item $coletor $temporario -Force
    Copy-Item $cache $temporario -Force
    Copy-Item $cidades $temporario -Force

    $scriptLocal = Join-Path $temporario 'clima_simples.py'
    $listaLocal = Join-Path $temporario 'cidades.txt'

    Etapa "3. CONSULTANDO A PREVISÃO DE $data"

    ExecutarPython -Interpretador $pythonColeta -Argumentos @(
        '-X', 'utf8',
        $scriptLocal,
        $listaLocal,
        $txt
    )

    Verificar $txt

    $conteudo = Get-Content $txt -Raw -Encoding UTF8

    if ([string]::IsNullOrWhiteSpace($conteudo)) {
        throw 'O arquivo de previsão está vazio.'
    }

    if ($conteudo -match '(?m)^\s*ERRO\s*-') {
        throw 'O coletor informou erro. Confira o TXT e o log.'
    }

    Etapa '4. CONFERINDO O BOLETIM'

    Write-Host $conteudo

    Write-Host "`nConfira as cidades, temperaturas e condições."
    Write-Host 'O arquivo será aplicado à timeline datada.'
    Write-Host 'A timeline original deve permanecer intacta.'

    $confirmacao = Read-Host 'Digite SIM para aplicar no Resolve'

    if ($confirmacao -ne 'SIM') {
        Write-Host 'Aplicação cancelada. TXT preservado.'
        return
    }

    Etapa '5. ATUALIZANDO O DAVINCI RESOLVE'

    Write-Host 'Projeto esperado: PREVISÃO DO TEMPO - JUNHO'
    Write-Host 'A ponte Resolve AI Bridge deve estar ativa.'

    ExecutarPython -Interpretador $python -Argumentos @(
        $aplicador,
        $txt,
        '--date', $data,
        '--runtime', $runtime,
        '--out', $saida
    )

    Etapa '6. PREPARANDO A FILA DE RENDERIZAÇÃO'

    $fila = Read-Host 'Enfileirar os quatro blocos? (S/N)'

    if ($fila -eq 'S') {
        ExecutarPython -Interpretador $python -Argumentos @(
            $enfileirador,
            '--runtime', $runtime,
            '--queue'
        )

        Write-Host 'Fila preparada. Confira os quatro jobs no Resolve.'
    }

    Etapa 'PROCESSO CONCLUÍDO'

    Write-Host "Previsão: $txt"
    Write-Host "Arquivos Resolve: $saida"
    Write-Host "Log: $log"
    Write-Host 'Renderização não iniciada automaticamente.'
}
catch {
    Write-Host "`nERRO: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Consulte o log: $log"
    exit 1
}
finally {
    Stop-Transcript | Out-Null
}
