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
  formatPrevisaoTxt,
  generateResolveLuaScript,
  type ForecastBlock,
  type PublishedBulletin,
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

type CodeTab = "lua" | "txt" | "json";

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
  const [dryRun, setDryRun] = useState(true);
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
      schemaVersion: "1.0",
      targetDate: targetDateIso,
      targetDateLabel,
      timezone: "America/Fortaleza",
      publishedAt: published?.publishedAt ?? null,
      panoramas: ["Ensolarado", "Nublado"],
      resolveTrackConfig: trackConfig,
      blocks: blocks.map((block) => ({
        blockNumber: block.blockNumber,
        title: block.title,
        cities: block.cities.map((c, idx) => ({
          slot: idx + 1,
          city: c.city,
          displayName: c.city + (c.hasFallback ? " *" : ""),
          max: c.max,
          min: c.min,
          maxLabel: c.max !== null ? `${c.max}°` : "--",
          minLabel: c.min !== null ? `${c.min}°` : "--",
          panorama: c.panorama,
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
        dryRun,
      }),
    [endpoints.baseUrl, trackConfig, dryRun]
  );

  const activeCode =
    codeTab === "lua" ? previewLua : codeTab === "txt" ? previewTxt : previewJson;

  const luaEndpointWithMode = `${endpoints.lua}?dryRun=${dryRun ? "1" : "0"}`;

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
    a.download = "tempo_rn_bridge.lua";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadActive = () => {
    const filename =
      codeTab === "lua"
        ? "tempo_rn_bridge.lua"
        : codeTab === "txt"
          ? `previsao_${targetDateIso}.txt`
          : `previsao_${targetDateIso}.json`;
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
            Integração HTTP · DaVinci Resolve Fusion / Edit Scripting
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Bridge Lua & Endpoints ao Vivo
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            O script Lua no DaVinci Resolve consulta diretamente o endpoint HTTP desta página,
            lê os 4 blocos validados pela redação e preenche os clipes Text+ e ícones de
            Ensolarado/Nublado na timeline ativa.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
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
                ? "Atualizar publicação"
                : "Publicar boletim agora"}
          </button>
          <button
            type="button"
            onClick={handleDownloadLua}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar tempo_rn_bridge.lua
          </button>
        </div>
      </div>

      {/* Live endpoints table */}
      <section className="bg-surface border border-hairline rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-ink">
            Endereços HTTP para consulta externa
          </div>
          <div className="text-xs text-ink-muted font-mono tabular-nums">
            {published
              ? `Publicado em ${new Date(published.publishedAt).toLocaleString("pt-BR")}`
              : "Ainda não publicado — clique em Publicar boletim agora"}
          </div>
        </div>

        <div className="divide-y divide-hairline">
          {[
            {
              key: "bridge-json",
              name: "JSON Estruturado",
              desc: "Blocos, slots, temperaturas, fontes e mapa de trilhas V1–V19",
              url: endpoints.json,
            },
            {
              key: "bridge-txt",
              name: "previsao.txt (Padrão RN)",
              desc: "Formato de 7 linhas compatível com a bridge Lua e resolve_previsao.py",
              url: endpoints.txt,
            },
            {
              key: "bridge-lua",
              name: "Script Lua Dinâmico",
              desc: "Código Lua pronto já apontando para este servidor",
              url: luaEndpointWithMode,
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

      {/* Main Inspector + Installation Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            {/* Interactive segmented tabs */}
            <div className="inline-flex items-center gap-1 p-1 bg-paper border border-hairline rounded-md">
              {(
                [
                  { id: "lua", label: "Script Lua (.lua)" },
                  { id: "txt", label: "previsao.txt" },
                  { id: "json", label: "JSON Estruturado" },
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

            <div className="flex items-center gap-3">
              {codeTab === "lua" && (
                <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={dryRun}
                    onChange={(e) => setDryRun(e.target.checked)}
                    className="accent-broadcast rounded-xs"
                  />
                  <span>
                    <code className="font-mono">DRY_RUN = {dryRun ? "true" : "false"}</code>
                  </span>
                </label>
              )}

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

          <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-ink bg-paper/60 max-h-[540px] overflow-y-auto">
            <code>{activeCode}</code>
          </pre>
        </div>

        {/* Concise setup guide */}
        <aside className="lg:col-span-4 bg-surface border border-hairline rounded-lg p-5 space-y-4">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-ink">
              Instalação na ilha (Resolve)
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              O script Lua usa o <code className="font-mono">curl</code> nativo do Windows 10/11
              e macOS — sem instalar bibliotecas externas no DaVinci Resolve.
            </p>
          </div>

          <ol className="space-y-3.5 text-xs text-ink leading-relaxed border-t border-hairline pt-4">
            <li className="space-y-1">
              <div className="font-semibold">1. Salve o script Lua na pasta de Edit Scripts</div>
              <p className="text-ink-muted">
                No Windows, salve <code className="font-mono text-ink">tempo_rn_bridge.lua</code>{" "}
                em:
              </p>
              <div className="p-2 bg-paper border border-hairline rounded-xs font-mono text-[11px] break-all text-ink-muted">
                %APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Edit\
              </div>
            </li>

            <li className="space-y-1">
              <div className="font-semibold">2. Publique o boletim revisado aqui</div>
              <p className="text-ink-muted">
                Após conferir as 12 cidades na aba <strong>Boletim</strong>, clique em{" "}
                <strong>Publicar na Bridge Lua</strong> para atualizar{" "}
                <code className="font-mono text-ink">/api/bridge/latest.txt</code> e{" "}
                <code className="font-mono text-ink">/api/bridge/latest.json</code>.
              </p>
            </li>

            <li className="space-y-1">
              <div className="font-semibold">3. Execute dentro do DaVinci Resolve</div>
              <p className="text-ink-muted">
                Abra a timeline datada do boletim e acesse{" "}
                <code className="font-mono text-ink">
                  Workspace &gt; Scripts &gt; Edit &gt; tempo_rn_bridge
                </code>
                . Acompanhe o log em <code className="font-mono text-ink">Workspace &gt; Console</code>.
              </p>
            </li>

            <li className="space-y-1 pt-2 border-t border-hairline">
              <div className="font-semibold">Modo simulação (DRY_RUN)</div>
              <p className="text-ink-muted">
                Por segurança, o download padrão vem com{" "}
                <code className="font-mono text-ink">DRY_RUN = true</code>. Desmarque a caixa ao
                lado antes de baixar quando quiser que o script grave diretamente na timeline.
              </p>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
