import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Pencil,
  RefreshCw,
  X,
} from "lucide-react";
import {
  formatJornalismoBlock,
  formatJornalismoLine,
  formatJornalismoText,
  type ForecastBlock,
} from "../shared/types";

interface JornalismoViewProps {
  blocks: ForecastBlock[];
  targetDateIso: string;
  targetDateLabel: string;
  endpointJornalismoUrl: string;
  copiedKey: string | null;
  isBusy: boolean;
  onCopy: (key: string, value: string) => void;
  onFetchAll: () => void;
  onUpdateCitySummary: (blockIndex: number, cityIndex: number, nextSummary: string) => void;
}

export function JornalismoView({
  blocks,
  targetDateIso,
  targetDateLabel,
  endpointJornalismoUrl,
  copiedKey,
  isBusy,
  onCopy,
  onFetchAll,
  onUpdateCitySummary,
}: JornalismoViewProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftSummary, setDraftSummary] = useState("");

  const fullText = useMemo(() => formatJornalismoText(blocks), [blocks]);

  const totalCities = blocks.reduce((acc, b) => acc + b.cities.length, 0);
  const readyCities = blocks.reduce(
    (acc, b) =>
      acc + b.cities.filter((c) => c.min !== null && c.max !== null).length,
    0
  );

  const handleDownload = () => {
    const blob = new Blob([`${fullText}\n`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = targetDateIso
      ? `jornalismo_previsao_${targetDateIso}.txt`
      : "jornalismo_previsao.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = (key: string, currentSummary: string) => {
    setEditingKey(key);
    setDraftSummary(currentSummary);
  };

  const saveEdit = (blockIndex: number, cityIndex: number) => {
    onUpdateCitySummary(blockIndex, cityIndex, draftSummary.trim());
    setEditingKey(null);
  };

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
            <span>Redação · Teleprompter & WhatsApp</span>
            <span aria-hidden="true">·</span>
            <span>{targetDateLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {readyCities}/{totalCities} cidades prontas
            </span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Jornalismo — Texto da Previsão
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Texto pronto para leitura no ar e envio na redação, gerado com a frase oficial de
            condição meteorológica extraída diretamente do Climatempo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {readyCities < totalCities && (
            <button
              type="button"
              onClick={onFetchAll}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-broadcast hover:bg-broadcast-hover rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? "animate-spin" : ""}`} />
              Consultar Climatempo
            </button>
          )}
          <button
            type="button"
            onClick={() => onCopy("jornalismo-all", fullText)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedKey === "jornalismo-all" ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar texto completo
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar .txt
          </button>
        </div>
      </div>

      {/* Asymmetric 2-column layout: Per-block cards + sticky plain-text script */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Structured PREVISÃO 1..4 blocks with per-block copy & inline phrasing edit */}
        <div className="lg:col-span-7 space-y-4">
          {blocks.map((block, bIdx) => {
            const blockCopyKey = `jornalismo-b${block.blockNumber}`;
            const blockText = formatJornalismoBlock(block);

            return (
              <section
                key={block.blockNumber}
                className="bg-surface border border-hairline rounded-lg p-5"
              >
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-hairline">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="font-mono text-sm font-semibold tracking-wide text-ink">
                      PREVISÃO {block.blockNumber}
                    </h2>
                    <span className="text-xs text-ink-muted">
                      {block.title} · {block.cities.length} cidades
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCopy(blockCopyKey, blockText)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === blockCopyKey ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar bloco
                      </>
                    )}
                  </button>
                </div>

                <ul className="divide-y divide-hairline mt-1">
                  {block.cities.map((c, cIdx) => {
                    const rowKey = `${bIdx}-${cIdx}`;
                    const isEditing = editingKey === rowKey;
                    const formattedLine = formatJornalismoLine(c);

                    return (
                      <li key={c.id} className="py-3 first:pt-2.5 last:pb-0.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[15px] leading-relaxed text-ink">
                              {formattedLine}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                              <span>
                                {c.source === "climatempo"
                                  ? "Climatempo"
                                  : c.source === "open-meteo"
                                    ? "Open-Meteo *"
                                    : c.source === "manual"
                                      ? "Revisão editorial"
                                      : c.source === "error"
                                        ? "Pendência"
                                        : "Aguardando consulta"}
                              </span>
                              {c.chance !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    Chance de chuva: {c.chance}%
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {c.min !== null && c.max !== null && !isEditing && (
                            <button
                              type="button"
                              onClick={() => startEdit(rowKey, c.summary ?? "")}
                              title="Ajustar frase da descrição"
                              aria-label={`Ajustar texto de ${c.city}`}
                              className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {isEditing && (
                          <div className="mt-2.5 p-3 bg-paper border border-hairline rounded-md space-y-2.5">
                            <label className="block text-xs font-medium text-ink-muted">
                              Descrição para leitura ({c.city} · {c.min}°C a {c.max}°C)
                            </label>
                            <input
                              type="text"
                              value={draftSummary}
                              onChange={(e) => setDraftSummary(e.target.value)}
                              placeholder="Ex.: Sol com algumas nuvens. Não chove."
                              className="w-full px-3 py-1.5 text-sm bg-surface border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingKey(null)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-ink-muted hover:text-ink cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit(bIdx, cIdx)}
                                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-white bg-ink hover:bg-ink/90 rounded-md cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Salvar frase
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Right: Sticky Plain-Text Copy Box */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-surface border border-hairline rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-lg font-semibold text-ink">
                  Texto consolidado
                </h2>
                <p className="text-xs text-ink-muted">
                  Formato direto para colar no roteiro, TP ou WhatsApp
                </p>
              </div>
              <button
                type="button"
                onClick={() => onCopy("jornalismo-box", fullText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedKey === "jornalismo-box" ? (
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

            <pre className="p-5 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-ink bg-paper/50 max-h-[520px] overflow-y-auto select-all">
              {fullText}
            </pre>
          </div>

          <div className="bg-surface border border-hairline rounded-lg p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">Endpoint TXT do Jornalismo</span>
              <button
                type="button"
                onClick={() => onCopy("jornalismo-url", endpointJornalismoUrl)}
                className="inline-flex items-center gap-1 font-medium text-ink hover:text-broadcast cursor-pointer"
              >
                {copiedKey === "jornalismo-url" ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar URL
                  </>
                )}
              </button>
            </div>
            <div className="px-2.5 py-1.5 bg-paper border border-hairline rounded-md font-mono text-[11px] text-ink-muted truncate">
              {endpointJornalismoUrl}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
