import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Play,
  Send,
} from "lucide-react";
import {
  BRIDGE_SCHEMA_VERSION,
  formatCityCardName,
  formatCombinedTemperatures,
  formatPrevisaoTxt,
  generateResolveLuaScript,
  type ForecastBlock,
  type PublishedBulletin,
  type ResolveScriptMode,
  type ResolveTrackConfig,
} from "../shared/types";

interface BridgeLuaViewProps {
  blocks: ForecastBlock[];
  trackConfig: ResolveTrackConfig;
  targetDateIso: string;
  targetDateLabel: string;
  published: PublishedBulletin | null;
  hasUnpublishedChanges: boolean;
  endpoints: {
    baseUrl: string;
    json: string;
    txt: string;
    lua: string;
  };
  copiedKey: string | null;
  isPublishing: boolean;
  onCopy: (key: string, value: string) => void;
  onPublish: () => void;
}

type CodeTab = "lua" | "json" | "txt";

const SCRIPT_MODES: Array<{ id: ResolveScriptMode; label: string; hint: string }> = [
  {
    id: "diagnostico",
    label: "Diagnóstico",
    hint: "Inspeciona timeline, marcadores BLOCO1..BLOCO4, faixas V1–V10 e parâmetros de Panorama_PNM sem editar nada.",
  },
  {
    id: "simulacao",
    label: "Simulação",
    hint: "Valida JSON, UTF-8, compatibilidade dos títulos e lista cada alteração planejada sem gravar.",
  },
  {
    id: "aplicar",
    label: "Aplicar",
    hint: "Valida integralmente, aplica na timeline ativa e verifica cada valor lido de volta antes de confirmar sucesso.",
  },
];

export function BridgeLuaView({
  blocks,
  trackConfig,
  targetDateIso,
  targetDateLabel,
  published,
  hasUnpublishedChanges,
  endpoints,
  copiedKey,
  isPublishing,
  onCopy,
  onPublish,
}: BridgeLuaViewProps) {
  const [codeTab, setCodeTab] = useState<CodeTab>("lua");
  const [scriptMode, setScriptMode] = useState<ResolveScriptMode>("simulacao");
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    endpoint: string;
    status: number;
    ok: boolean;
    bytes: number;
    checkedAt: string;
  } | null>(null);
  const [probing, setProbing] = useState(false);

  const previewTxt = useMemo(() => formatPrevisaoTxt(blocks), [blocks]);

  const previewJson = useMemo(() => {
    const payload = {
      schemaVersion: published?.schemaVersion ?? BRIDGE_SCHEMA_VERSION,
      publicationId: published?.publicationId ?? "aguardando_publicacao",
      contentHash: published?.contentHash ?? null,
      targetDate: targetDateIso,
      targetDateLabel,
      timezone: "America/Fortaleza",
      publishedAt: published?.publishedAt ?? null,
      panoramas: ["Ensolarado", "Nublado"],
      resolveTrackConfig: trackConfig,
      blocks: blocks.map((block) => ({
        blockNumber: block.blockNumber,
        marker: trackConfig.blockMarkers[block.blockNumber - 1] ?? `BLOCO${block.blockNumber}`,
        title: block.title,
        cities: block.cities.map((c, idx) => ({
          slot: idx + 1,
          city: c.city,
          cardName: formatCityCardName(c.city, trackConfig.maxCityNameChars),
          displayName: c.city + (c.hasFallback ? " *" : ""),
          max: c.max,
          min: c.min,
          maxLabel: c.max !== null ? `${c.max}°` : "--°",
          minLabel: c.min !== null ? `${c.min}°` : "--°",
          temperaturesLabel: formatCombinedTemperatures(c.max, c.min),
          panorama: c.panorama,
          summary: c.summary,
          source: c.source,
          hasFallback: c.hasFallback,
          error: c.error,
        })),
      })),
    };
    return JSON.stringify(payload, null, 2);
  }, [blocks, published, targetDateIso, targetDateLabel, trackConfig]);

  const previewLua = useMemo(
    () =>
      generateResolveLuaScript({
        endpointBaseUrl: endpoints.baseUrl,
        trackConfig,
        mode: scriptMode,
        allowDuplicatePublication: allowDuplicate,
      }),
    [endpoints.baseUrl, trackConfig, scriptMode, allowDuplicate]
  );

  const activeCode =
    codeTab === "lua" ? previewLua : codeTab === "json" ? previewJson : previewTxt;

  const luaEndpointWithMode = `${endpoints.lua}?mode=${scriptMode}${
    allowDuplicate ? "&allowDuplicate=1" : ""
  }`;

  const activeModeInfo =
    SCRIPT_MODES.find((m) => m.id === scriptMode) ?? SCRIPT_MODES[1];

  const handleTestEndpoint = async (url: string, label: string) => {
    setProbing(true);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const text = await res.text();
      setProbeResult({
        endpoint: label,
        status: res.status,
        ok: res.ok,
        bytes: new TextEncoder().encode(text).length,
        checkedAt: new Date().toLocaleTimeString("pt-BR"),
      });
    } catch {
      setProbeResult({
        endpoint: label,
        status: 0,
        ok: false,
        bytes: 0,
        checkedAt: new Date().toLocaleTimeString("pt-BR"),
      });
    } finally {
      setProbing(false);
    }
  };

  const handleDownloadLua = () => {
    const blob = new Blob([previewLua], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tempo_rn_bridge_resolve21.lua";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadActive = () => {
    const filename =
      codeTab === "lua"
        ? "tempo_rn_bridge_resolve21.lua"
        : codeTab === "json"
          ? `previsao_${targetDateIso}.json`
          : `previsao_${targetDateIso}.txt`;
    const mime =
      codeTab === "json"
        ? "application/json;charset=utf-8"
        : "text/plain;charset=utf-8";
    const blob = new Blob([activeCode], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & publication gate */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <p className="text-xs text-ink-muted">
            DaVinci Resolve 21 · JSON Schema {BRIDGE_SCHEMA_VERSION} · 10 Faixas (V1–V10) ·
            Panorama_PNM
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Bridge Lua & Endpoints ao Vivo
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            O script Lua consome <code className="font-mono">/api/bridge/latest.json</code> com
            decodificador JSON embutido, valida os marcadores{" "}
            <code className="font-mono">BLOCO1–BLOCO4</code> na timeline ativa, aplica os{" "}
            <code className="font-mono">Text+</code> combinados (máx/mín) e controla o gerador{" "}
            <code className="font-mono">{trackConfig.panoramaGeneratorName}</code> com verificação
            pós-gravação.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onPublish}
            disabled={isPublishing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
          >
            <Send className="w-3.5 h-3.5" />
            {isPublishing
              ? "Publicando..."
              : published && !hasUnpublishedChanges
                ? "Verificar / Republicar"
                : "Publicar boletim agora"}
          </button>
          <button
            type="button"
            onClick={handleDownloadLua}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar .lua (Windows)
          </button>
        </div>
      </div>

      {/* Publication metadata & live endpoints table */}
      <section className="bg-surface border border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-ink">
            Endereços HTTP para consulta externa
          </div>
          <div className="text-xs text-ink-muted font-mono tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {published ? (
              <>
                <span className="text-ink font-medium">{published.publicationId}</span>
                <span aria-hidden="true">·</span>
                <span>v{published.schemaVersion}</span>
                <span aria-hidden="true">·</span>
                <span>{published.targetDate}</span>
                <span aria-hidden="true">·</span>
                <span>{new Date(published.publishedAt).toLocaleString("pt-BR")}</span>
              </>
            ) : (
              <span>Ainda não publicado — clique em Publicar boletim agora</span>
            )}
          </div>
        </div>

        <div className="divide-y divide-hairline">
          {[
            {
              key: "bridge-json",
              name: "JSON Principal (Bridge Lua)",
              desc: "Fonte primária do script Lua: publicationId, blocos, temperaturas combinadas e 10 faixas V1–V10",
              url: endpoints.json,
            },
            {
              key: "bridge-lua",
              name: "Script Lua Resolve 21",
              desc: `Código Lua pronto (${activeModeInfo.label}) com decodificador JSON embutido para Windows`,
              url: luaEndpointWithMode,
            },
            {
              key: "bridge-txt",
              name: "previsao.txt (Compatibilidade)",
              desc: "Formato de texto auxiliar compatível com fluxos legados",
              url: endpoints.txt,
            },
          ].map((item) => (
            <div
              key={item.key}
              className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold text-ink">{item.name}</span>
                  <span className="text-xs text-ink-muted">{item.desc}</span>
                </div>
                <div className="mt-1 font-mono text-xs text-ink-muted truncate">
                  {item.url}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTestEndpoint(item.url, item.name)}
                  disabled={probing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3" />
                  Testar
                </button>
                <button
                  type="button"
                  onClick={() => onCopy(item.key, item.url)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === item.key ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar
                    </>
                  )}
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir
                </a>
              </div>
            </div>
          ))}
        </div>

        {probeResult && (
          <div className="px-5 py-2.5 bg-paper border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className={probeResult.ok ? "text-ink" : "text-broadcast font-medium"}>
              Teste [{probeResult.endpoint}]: HTTP {probeResult.status || "ERRO"} ·{" "}
              {probeResult.ok
                ? `${probeResult.bytes} bytes recebidos`
                : "Publique o boletim antes de consultar pela bridge"}
            </span>
            <span className="text-ink-muted">Verificado às {probeResult.checkedAt}</span>
          </div>
        )}
      </section>

      {/* Main Inspector + Windows Installation Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            {/* Code tabs */}
            <div className="inline-flex items-center gap-1 p-1 bg-paper border border-hairline rounded-md">
              {(
                [
                  { id: "lua", label: "Script Lua (.lua)" },
                  { id: "json", label: "latest.json (v2.0)" },
                  { id: "txt", label: "previsao.txt" },
                ] as Array<{ id: CodeTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCodeTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                    codeTab === tab.id
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onCopy(`code-${codeTab}`, activeCode)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedKey === `code-${codeTab}` ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar código
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadActive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar
              </button>
            </div>
          </div>

          {/* Mode selector bar for Lua tab */}
          {codeTab === "lua" && (
            <div className="px-5 py-3 bg-paper/70 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-ink">Modo do script:</span>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-surface border border-hairline rounded-md">
                    {SCRIPT_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setScriptMode(m.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                          scriptMode === m.id
                            ? "bg-ink text-white"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {activeModeInfo.hint}
                </p>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer select-none whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                  className="accent-broadcast rounded-xs"
                />
                <span>Permitir reaplicação duplicada</span>
              </label>
            </div>
          )}

          <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-ink bg-paper/60 max-h-[540px] overflow-y-auto">
            <code>{activeCode}</code>
          </pre>
        </div>

        {/* Concise Windows DaVinci Resolve 21 setup guide */}
        <aside className="lg:col-span-4 bg-surface border border-hairline rounded-lg p-5 space-y-4">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-ink">
              Instalação no Windows (Resolve 21)
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Script autônomo com decodificador JSON embutido e{" "}
              <code className="font-mono">curl.exe</code> nativo do Windows 10/11 — sem instalar
              bibliotecas externas.
            </p>
          </div>

          <ol className="space-y-3.5 text-xs text-ink leading-relaxed border-t border-hairline pt-4">
            <li className="space-y-1">
              <div className="font-semibold">1. Salve na pasta de Edit Scripts</div>
              <p className="text-ink-muted">
                Baixe <code className="font-mono text-ink">tempo_rn_bridge_resolve21.lua</code> e
                copie para:
              </p>
              <div className="p-2 bg-paper border border-hairline rounded-xs font-mono text-[11px] break-all text-ink-muted">
                %APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Edit\
              </div>
            </li>

            <li className="space-y-1">
              <div className="font-semibold">2. Confira marcadores e 10 faixas na timeline ativa</div>
              <p className="text-ink-muted">
                Mantenha a timeline do boletim aberta e ativa (o script nunca cria nem duplica
                timelines) com os marcadores{" "}
                <code className="font-mono text-ink">BLOCO1</code>,{" "}
                <code className="font-mono text-ink">BLOCO2</code>,{" "}
                <code className="font-mono text-ink">BLOCO3</code> e{" "}
                <code className="font-mono text-ink">BLOCO4</code> e as faixas{" "}
                <code className="font-mono text-ink">V1–V10</code>.
              </p>
            </li>

            <li className="space-y-1">
              <div className="font-semibold">3. Fluxo recomendado no Resolve 21</div>
              <p className="text-ink-muted">
                Rode primeiro em <strong>Diagnóstico</strong> para conferir o ID do parâmetro de{" "}
                <code className="font-mono text-ink">{trackConfig.panoramaGeneratorName}</code>,
                depois em <strong>Simulação</strong> e por fim em <strong>Aplicar</strong> via{" "}
                <code className="font-mono text-ink">
                  Workspace &gt; Scripts &gt; Edit &gt; tempo_rn_bridge_resolve21
                </code>
                .
              </p>
            </li>

            <li className="space-y-1 pt-2 border-t border-hairline">
              <div className="font-semibold">Segurança, nomes longos & salvamento</div>
              <p className="text-ink-muted">
                Antes de gravar qualquer clipe, o script valida projeto/timeline da ilha, JSON,
                UTF-8, faixas e compatibilidade dos <code className="font-mono text-ink">Text+</code>{" "}
                e <code className="font-mono text-ink">{trackConfig.panoramaGeneratorName}</code>.
                Nomes acima de {trackConfig.maxCityNameChars} caracteres quebram de forma balanceada
                em duas linhas; após aplicar e conferir 100% dos campos, o projeto é salvo
                automaticamente no DaVinci Resolve.
              </p>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
