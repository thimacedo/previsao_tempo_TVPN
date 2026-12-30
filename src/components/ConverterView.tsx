import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardPaste,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Send,
  Sun,
} from "lucide-react";
import {
  JORNALISMO_SAMPLE_MESSAGE,
  convertedBlocksToForecastBlocks,
  parseJornalismoForecastMessage,
} from "../shared/jornalismoParser";
import {
  BRIDGE_SCHEMA_VERSION,
  formatCityCardName,
  formatCombinedTemperatures,
  formatPrevisaoTxt,
  generateResolveLuaScript,
  type EditorialRulesConfig,
  type ForecastBlock,
  type Panorama,
  type PublishedBulletin,
  type ResolveTrackConfig,
} from "../shared/types";

interface ConverterViewProps {
  editorialRules: EditorialRulesConfig;
  trackConfig: ResolveTrackConfig;
  targetDateIso: string;
  targetDateLabel: string;
  published: PublishedBulletin | null;
  endpoints: {
    baseUrl: string;
    json: string;
    txt: string;
    lua: string;
  };
  copiedKey: string | null;
  isPublishing: boolean;
  onCopy: (key: string, value: string) => void;
  onConvertAndPublish: (blocks: ForecastBlock[], publishNow: boolean) => Promise<void>;
  onOpenBridgeTab: () => void;
}

type PreviewTab = "blocos" | "txt" | "json";

export function ConverterView({
  editorialRules,
  trackConfig,
  targetDateIso,
  targetDateLabel,
  published,
  endpoints,
  copiedKey,
  isPublishing,
  onCopy,
  onConvertAndPublish,
  onOpenBridgeTab,
}: ConverterViewProps) {
  const [rawText, setRawText] = useState("");
  const [panoramaOverrides, setPanoramaOverrides] = useState<Record<string, Panorama>>({});
  const [previewTab, setPreviewTab] = useState<PreviewTab>("blocos");
  const [justPublishedId, setJustPublishedId] = useState<string | null>(null);

  const parsed = useMemo(
    () => parseJornalismoForecastMessage(rawText, editorialRules),
    [rawText, editorialRules]
  );

  const convertedBlocks = useMemo(
    () => convertedBlocksToForecastBlocks(parsed.blocks, panoramaOverrides),
    [parsed.blocks, panoramaOverrides]
  );

  const previewTxt = useMemo(
    () => (convertedBlocks.length > 0 ? formatPrevisaoTxt(convertedBlocks) : ""),
    [convertedBlocks]
  );

  const previewJson = useMemo(() => {
    if (convertedBlocks.length === 0) return "";
    const payload = {
      schemaVersion: BRIDGE_SCHEMA_VERSION,
      publicationId: published?.publicationId ?? "gerado_ao_publicar",
      targetDate: targetDateIso,
      targetDateLabel,
      timezone: "America/Fortaleza",
      panoramas: ["Ensolarado", "Nublado"],
      resolveTrackConfig: trackConfig,
      blocks: convertedBlocks.map((block) => ({
        blockNumber: block.blockNumber,
        marker:
          trackConfig.blockMarkers[block.blockNumber - 1] ?? `BLOCO${block.blockNumber}`,
        title: block.title,
        cities: block.cities.map((c, idx) => ({
          slot: idx + 1,
          city: c.city,
          cardName: formatCityCardName(c.city, trackConfig.maxCityNameChars),
          displayName: c.city,
          max: c.max,
          min: c.min,
          maxLabel: c.max !== null ? `${c.max}°` : "--°",
          minLabel: c.min !== null ? `${c.min}°` : "--°",
          temperaturesLabel: formatCombinedTemperatures(c.max, c.min),
          panorama: c.panorama,
          summary: c.summary,
          source: c.source,
          hasFallback: false,
          error: null,
        })),
      })),
    };
    return JSON.stringify(payload, null, 2);
  }, [convertedBlocks, published?.publicationId, targetDateIso, targetDateLabel, trackConfig]);

  const counts = useMemo(() => {
    let sunny = 0;
    let cloudy = 0;
    for (const b of convertedBlocks) {
      for (const c of b.cities) {
        if (c.panorama === "Ensolarado") sunny += 1;
        else if (c.panorama === "Nublado") cloudy += 1;
      }
    }
    return { sunny, cloudy };
  }, [convertedBlocks]);

  const handleRawTextChange = (value: string) => {
    setRawText(value);
    setPanoramaOverrides({});
    setJustPublishedId(null);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) handleRawTextChange(clip);
    } catch {
      // Clipboard may require direct Ctrl+V inside iframe
    }
  };

  const handleTogglePanorama = (cityId: string, current: Panorama) => {
    setPanoramaOverrides((prev) => ({
      ...prev,
      [cityId]: current === "Ensolarado" ? "Nublado" : "Ensolarado",
    }));
  };

  const handleRunConvert = async (publishNow: boolean) => {
    if (convertedBlocks.length === 0 || parsed.totalCities === 0) return;
    await onConvertAndPublish(convertedBlocks, publishNow);
    if (publishNow) {
      setJustPublishedId("ok");
    }
  };

  const handleDownloadLuaAplicar = () => {
    const script = generateResolveLuaScript({
      endpointBaseUrl: endpoints.baseUrl,
      trackConfig,
      mode: "aplicar",
      allowDuplicatePublication: false,
    });
    const blob = new Blob([script], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tempo_rn_bridge_resolve21.lua";
    a.click();
    URL.revokeObjectURL(url);
  };

  const isReadyToPublish = parsed.blocks.length > 0 && parsed.totalCities > 0;

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
            <span>Conversão Direta · Sem Consulta Climatempo</span>
            <span aria-hidden="true">·</span>
            <span>{targetDateLabel}</span>
            <span aria-hidden="true">·</span>
            <span>Schema {BRIDGE_SCHEMA_VERSION} (Resolve 21)</span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Converter Lista do Jornalismo & Publicar Lua
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Quando o jornalismo já envia as previsões completas (mínima, máxima e texto), cole a
            mensagem abaixo para converter automaticamente para o padrão da TV e publicar direto no
            endpoint do script Lua.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleRunConvert(false)}
            disabled={!isReadyToPublish || isPublishing}
            className="px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Carregar no Boletim
          </button>
          <button
            type="button"
            onClick={() => void handleRunConvert(true)}
            disabled={!isReadyToPublish || isPublishing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-broadcast hover:bg-broadcast-hover rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            {isPublishing ? "Convertendo e publicando..." : "Converter e Publicar Lua"}
          </button>
        </div>
      </div>

      {/* Confirmation bar right after publishing */}
      {justPublishedId && published && (
        <div className="bg-surface border border-hairline-strong rounded-lg px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-ink">
              Boletim convertido e publicado na Bridge Lua ({published.publicationId})
            </div>
            <div className="text-xs text-ink-muted font-mono tabular-nums">
              {endpoints.json} · {published.targetDate} ·{" "}
              {new Date(published.publishedAt).toLocaleTimeString("pt-BR")}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCopy("converter-json-url", endpoints.json)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedKey === "converter-json-url" ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  URL copiada
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar latest.json
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadLuaAplicar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar .lua (Aplicar)
            </button>
            <button
              type="button"
              onClick={onOpenBridgeTab}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink hover:text-broadcast transition-colors cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir Resolve
            </button>
          </div>
        </div>
      )}

      {/* Main 2-column converter workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Paste box */}
        <section className="lg:col-span-5 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="converter-paste-input" className="text-xs font-semibold text-ink">
              Mensagem do jornalismo
            </label>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1 text-ink hover:text-broadcast font-medium cursor-pointer whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Colar
              </button>
              <button
                type="button"
                onClick={() => handleRawTextChange(JORNALISMO_SAMPLE_MESSAGE)}
                className="text-ink-muted hover:text-ink underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Usar exemplo
              </button>
              {rawText && (
                <button
                  type="button"
                  onClick={() => handleRawTextChange("")}
                  className="text-ink-muted hover:text-broadcast cursor-pointer whitespace-nowrap"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <div className="p-5 space-y-3">
            <textarea
              id="converter-paste-input"
              value={rawText}
              onChange={(e) => handleRawTextChange(e.target.value)}
              rows={18}
              placeholder={
                "Cole aqui a lista já pronta do jornalismo...\n\nPREVISÃO 1\n- Natal: mínima de 27°C e máxima de 32°C. Sol com chuva pela manhã e diminuição de nuvens à tarde.\n- Pau dos Ferros: mínima de 26°C e máxima de 39°C. Sol e muitas nuvens à tarde."
              }
              className="w-full p-3.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ink resize-y leading-relaxed"
            />

            <div className="text-xs text-ink-muted leading-relaxed space-y-1">
              <p>
                Reconhece blocos (<code className="font-mono">PREVISÃO 1..4</code> ou{" "}
                <code className="font-mono">Bloco 1..4</code>), temperaturas (mínima/máxima em
                qualquer ordem), ajusta grafias do RN (ex.: <code className="font-mono">Assu</code>{" "}
                → <code className="font-mono">Assú</code>) e define o panorama (
                <strong>Ensolarado</strong> ou <strong>Nublado</strong>) conforme a frase do
                período diurno.
              </p>
            </div>

            {parsed.unparsedLines.length > 0 && (
              <div className="p-3 bg-paper border border-hairline-strong rounded-md space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-broadcast">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {parsed.unparsedLines.length} linha(s) com números não reconhecida(s)
                  </span>
                </div>
                <ul className="text-[11px] font-mono text-ink-muted space-y-0.5 max-h-24 overflow-y-auto">
                  {parsed.unparsedLines.map((line, i) => (
                    <li key={i} className="truncate">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {parsed.truncatedCount > 0 && (
              <p className="text-xs text-solar">
                Aviso: {parsed.truncatedCount} cidade(s) excedente(s) além do limite de 4 blocos × 3
                cidades foram ignoradas.
              </p>
            )}
          </div>
        </section>

        {/* Right: Converted preview & panorama verification */}
        <section className="lg:col-span-7 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-paper border border-hairline rounded-md">
              {(
                [
                  { id: "blocos", label: "Blocos & Panoramas" },
                  { id: "txt", label: "previsao.txt" },
                  { id: "json", label: "latest.json (Lua)" },
                ] as Array<{ id: PreviewTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                    previewTab === tab.id
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {parsed.totalCities > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-ink-muted">
                <span className="text-ink font-semibold">
                  {parsed.blocks.length}/4 blocos · {parsed.totalCities} cidades
                </span>
                <span aria-hidden="true">·</span>
                <span>{counts.sunny} Ensolarado</span>
                <span aria-hidden="true">·</span>
                <span>{counts.cloudy} Nublado</span>
              </div>
            )}
          </div>

          {parsed.totalCities === 0 ? (
            <div className="py-20 px-6 text-center space-y-2">
              <p className="font-editorial text-lg text-ink">
                Cole a lista de previsões à esquerda
              </p>
              <p className="text-xs text-ink-muted max-w-md mx-auto leading-relaxed">
                Assim que você colar a mensagem no formato{" "}
                <code className="font-mono">PREVISÃO 1 .. 4</code>, os 4 blocos convertidos para
                o DaVinci Resolve aparecerão aqui para conferência rápida antes de publicar.
              </p>
            </div>
          ) : previewTab === "blocos" ? (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  Clique no panorama (<strong>Ensolarado</strong> / <strong>Nublado</strong>) de
                  qualquer cidade se quiser ajustar manualmente antes de publicar.
                </span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {parsed.blocks.map((block, bIdx) => {
                  const marker =
                    trackConfig.blockMarkers[bIdx] ?? `BLOCO${block.blockNumber}`;
                  return (
                    <div
                      key={block.blockNumber}
                      className="bg-paper/60 border border-hairline rounded-md p-4"
                    >
                      <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-hairline">
                        <div className="flex items-baseline gap-2">
                          <h2 className="font-editorial text-lg font-semibold text-ink">
                            {block.title}
                          </h2>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {marker}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                          {block.cities.length}/3
                        </span>
                      </div>

                      <ul className="divide-y divide-hairline mt-1">
                        {block.cities.map((c, cIdx) => {
                          const activePanorama = panoramaOverrides[c.id] ?? c.panorama;
                          const isOverridden = Boolean(panoramaOverrides[c.id]);
                          const cardWrapped = formatCityCardName(
                            c.cityMatch.matchedName,
                            trackConfig.maxCityNameChars
                          );
                          const hasWrap = cardWrapped.includes("\n");

                          return (
                            <li key={c.id} className="py-2.5 first:pt-2 last:pb-0 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-baseline gap-2 min-w-0">
                                  <span className="font-mono text-[11px] text-ink-muted tabular-nums shrink-0">
                                    0{cIdx + 1}
                                  </span>
                                  {c.cityMatch.adjusted &&
                                  c.cityMatch.rawInput !== c.cityMatch.matchedName ? (
                                    <span className="inline-flex items-center gap-1 flex-wrap text-sm">
                                      <span className="text-ink-muted line-through text-xs">
                                        {c.cityMatch.rawInput}
                                      </span>
                                      <ArrowRight className="w-3 h-3 text-ink-muted" />
                                      <span className="font-semibold text-ink">
                                        {c.cityMatch.matchedName}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-sm text-ink">
                                      {c.cityMatch.matchedName}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                                    {c.max}° / {c.min}°
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => handleTogglePanorama(c.id, activePanorama)}
                                    title="Clique para alternar entre Ensolarado e Nublado"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-surface hover:bg-surface-muted border border-hairline rounded-xs transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    {activePanorama === "Ensolarado" ? (
                                      <Sun className="w-3.5 h-3.5 text-solar" />
                                    ) : (
                                      <Cloud className="w-3.5 h-3.5 text-cloudy" />
                                    )}
                                    <span className="text-ink">{activePanorama}</span>
                                  </button>
                                </div>
                              </div>

                              <div className="pl-5 text-[11px] text-ink-muted leading-snug space-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-2">
                                  <span>
                                    {isOverridden
                                      ? "Panorama ajustado manualmente"
                                      : c.panoramaReason}
                                  </span>
                                  {hasWrap && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono">
                                        Card: {cardWrapped.replace("\n", " / ")}
                                      </span>
                                    </>
                                  )}
                                </div>
                                {c.summary && (
                                  <p className="text-ink-muted/85">{c.summary}</p>
                                )}
                                {c.warning && (
                                  <p className="text-broadcast font-medium">{c.warning}</p>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-ink-muted">
                  Publicar atualiza imediatamente <code className="font-mono">/api/bridge/latest.json</code>,{" "}
                  <code className="font-mono">latest.txt</code> e o texto do Jornalismo.
                </span>
                <button
                  type="button"
                  onClick={() => void handleRunConvert(true)}
                  disabled={!isReadyToPublish || isPublishing}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-broadcast hover:bg-broadcast-hover rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isPublishing ? "Publicando..." : "Converter e Publicar Lua"}
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              <div className="px-5 py-2.5 bg-paper/50 flex items-center justify-between gap-2 text-xs">
                <span className="text-ink-muted">
                  {previewTab === "txt"
                    ? "Padrão previsao.txt pronto para publicação"
                    : "Payload JSON v2.0 consumido pelo script Lua do Resolve 21"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCopy(
                      `converter-${previewTab}`,
                      previewTab === "txt" ? previewTxt : previewJson
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer"
                >
                  {copiedKey === `converter-${previewTab}` ? (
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
              </div>
              <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-ink bg-paper/60 max-h-[540px] overflow-y-auto">
                <code>{previewTab === "txt" ? previewTxt : previewJson}</code>
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
