import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardPaste,
  MessageSquareText,
  RefreshCw,
  X,
} from "lucide-react";
import {
  WHATSAPP_SAMPLE_MESSAGE,
  parseWhatsappMessage,
  parsedBlocksToForecastBlocks,
} from "../shared/whatsappParser";
import type { ForecastBlock } from "../shared/types";

interface WhatsappImporterProps {
  isOpen: boolean;
  isBusy: boolean;
  onClose: () => void;
  onApplyBlocks: (blocks: ForecastBlock[], autoFetch: boolean) => void;
}

export function WhatsappImporter({
  isOpen,
  isBusy,
  onClose,
  onApplyBlocks,
}: WhatsappImporterProps) {
  const [rawText, setRawText] = useState("");

  const parsed = useMemo(() => parseWhatsappMessage(rawText), [rawText]);

  if (!isOpen) return null;

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setRawText(clip);
    } catch {
      // Clipboard permission may be restricted inside iframe; user can Ctrl+V directly
    }
  };

  const handleApply = (autoFetch: boolean) => {
    if (parsed.blocks.length === 0 || parsed.totalCities === 0) return;
    const nextBlocks = parsedBlocksToForecastBlocks(parsed.blocks);
    onApplyBlocks(nextBlocks, autoFetch);
  };

  return (
    <section className="bg-surface border border-hairline rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MessageSquareText className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-semibold text-ink leading-tight">
              Importar pauta do WhatsApp
            </h2>
            <p className="text-xs text-ink-muted">
              Cole a mensagem inteira com blocos e cidades — horários, emojis e grafias (como Assu → Assú / Açu) são ajustados automaticamente.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar importador do WhatsApp"
          className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
        {/* Left: Paste area */}
        <div className="lg:col-span-6 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="whatsapp-paste-input" className="text-xs font-semibold text-ink">
              Mensagem copiada do WhatsApp
            </label>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1 text-ink hover:text-broadcast font-medium cursor-pointer whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Colar área de transferência
              </button>
              <button
                type="button"
                onClick={() => setRawText(WHATSAPP_SAMPLE_MESSAGE)}
                className="text-ink-muted hover:text-ink underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Usar exemplo
              </button>
              {rawText && (
                <button
                  type="button"
                  onClick={() => setRawText("")}
                  className="text-ink-muted hover:text-broadcast cursor-pointer whitespace-nowrap"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <textarea
            id="whatsapp-paste-input"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={10}
            placeholder={
              "Cole aqui a mensagem do WhatsApp...\n\nExemplo:\nBloco 1\n* Natal\n* Mossoró\n* Caicó\n\nBloco 3\n* Assu\n* Sta Cruz\n* Joao Camara"
            }
            className="w-full p-3 text-sm font-mono bg-paper border border-hairline-strong rounded-md text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ink resize-y leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Aceita marcações do WhatsApp (*negrito*, •, -, vírgulas, horários e siglas RN).
            </span>
          </div>
        </div>

        {/* Right: Live parsed preview with name adjustments */}
        <div className="lg:col-span-6 p-5 flex flex-col justify-between gap-4 bg-paper/40">
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Leitura automática da mensagem
              </span>
              {parsed.totalCities > 0 && (
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {parsed.blocks.length} bloco(s) · {parsed.totalCities} cidade(s)
                  {parsed.adjustedCount > 0 ? ` · ${parsed.adjustedCount} ajuste(s)` : ""}
                </span>
              )}
            </div>

            {parsed.totalCities === 0 ? (
              <div className="py-10 text-center border border-dashed border-hairline-strong rounded-md px-4">
                <p className="text-sm text-ink-muted">
                  Nenhuma cidade identificada ainda.
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Cole uma mensagem com os blocos e municípios do RN à esquerda para ver o reconhecimento instantâneo.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
                {parsed.blocks.map((block) => (
                  <div
                    key={block.blockNumber}
                    className="bg-surface border border-hairline rounded-md px-3.5 py-2.5"
                  >
                    <div className="text-xs font-semibold text-ink pb-1.5 border-b border-hairline flex items-center justify-between">
                      <span>{block.title}</span>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {block.cities.length}/3
                      </span>
                    </div>
                    <ul className="divide-y divide-hairline mt-1 text-xs">
                      {block.cities.map((c, idx) => (
                        <li
                          key={`${block.blockNumber}-${idx}`}
                          className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {c.matchType === "unmatched" ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-broadcast shrink-0" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                            )}
                            {c.adjusted && c.rawInput !== c.matchedName ? (
                              <span className="inline-flex items-center gap-1 flex-wrap">
                                <span className="text-ink-muted line-through">
                                  {c.rawInput}
                                </span>
                                <ArrowRight className="w-3 h-3 text-ink-muted" />
                                <span className="font-semibold text-ink">
                                  {c.matchedName}
                                </span>
                              </span>
                            ) : (
                              <span className="font-semibold text-ink">
                                {c.matchedName}
                              </span>
                            )}
                          </div>

                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              c.matchType === "unmatched"
                                ? "text-broadcast"
                                : c.adjusted
                                  ? "text-solar"
                                  : "text-ink-muted"
                            }`}
                          >
                            {c.adjustmentNote
                              ? c.adjustmentNote
                              : c.climatempoId
                                ? `ID ${c.climatempoId}`
                                : "Sem ID"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}

                {parsed.truncatedCount > 0 && (
                  <p className="text-xs text-solar">
                    Aviso: {parsed.truncatedCount} cidade(s) excedente(s) além do limite de 4 blocos × 3 cidades foram ignoradas.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Action bar */}
          <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => handleApply(false)}
              disabled={isBusy || parsed.totalCities === 0}
              className="px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Apenas preencher blocos
            </button>
            <button
              type="button"
              onClick={() => handleApply(true)}
              disabled={isBusy || parsed.totalCities === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-broadcast hover:bg-broadcast-hover rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Identificar e consultar Climatempo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
