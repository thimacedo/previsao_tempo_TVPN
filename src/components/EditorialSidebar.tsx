import {
  Check,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Send,
} from "lucide-react";
import type { BulletinStats, PublishedBulletin } from "../shared/types";

interface EditorialSidebarProps {
  targetDateLabel: string;
  targetDateIso: string;
  editorialNote?: string;
  stats: BulletinStats;
  published: PublishedBulletin | null;
  hasUnpublishedChanges: boolean;
  isFetching: boolean;
  isRetrying: boolean;
  isPublishing: boolean;
  endpoints: {
    json: string;
    txt: string;
    lua: string;
  };
  copiedKey: string | null;
  onPublish: () => void;
  onRetryFallbacks: () => void;
  onDownloadTxt: () => void;
  onResetDefaults: () => void;
  onCopy: (key: string, value: string) => void;
  onOpenBridgeTab: () => void;
}

export function EditorialSidebar({
  targetDateLabel,
  targetDateIso,
  editorialNote,
  stats,
  published,
  hasUnpublishedChanges,
  isFetching,
  isRetrying,
  isPublishing,
  endpoints,
  copiedKey,
  onPublish,
  onRetryFallbacks,
  onDownloadTxt,
  onResetDefaults,
  onCopy,
  onOpenBridgeTab,
}: EditorialSidebarProps) {
  const readyCount = stats.climatempo + stats.openMeteo + stats.manual;
  const allComplete = readyCount === stats.total && stats.errors === 0;
  const retryableCount = stats.openMeteo + stats.errors;

  const formattedPublishedAt = published
    ? new Date(published.publishedAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : null;

  return (
    <aside className="space-y-5 lg:sticky lg:top-20">
      {/* Primary publication & bridge status panel */}
      <div className="bg-surface border border-hairline rounded-lg p-5 space-y-5">
        <div>
          <p className="text-xs font-medium text-ink-muted">Publicação na Bridge Lua</p>
          <h2 className="font-editorial text-xl font-semibold text-ink mt-0.5">
            Conferência de redação
          </h2>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            Revise temperaturas e panoramas antes de liberar os endpoints para o DaVinci Resolve.
          </p>
        </div>

        {/* Summary definition list (no nested cards) */}
        <dl className="divide-y divide-hairline border-y border-hairline text-sm">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Edição alvo</dt>
            <dd className="font-mono text-xs font-medium text-ink tabular-nums text-right">
              {targetDateIso}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Climatempo</dt>
            <dd className="font-mono font-semibold text-ink tabular-nums">
              {stats.climatempo} / {stats.total}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Fallback Open-Meteo (*)</dt>
            <dd
              className={`font-mono font-semibold tabular-nums ${
                stats.openMeteo > 0 ? "text-solar" : "text-ink-muted"
              }`}
            >
              {stats.openMeteo}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Revisão manual</dt>
            <dd className="font-mono font-semibold text-ink tabular-nums">
              {stats.manual}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Pendências / ERRO</dt>
            <dd
              className={`font-mono font-semibold tabular-nums ${
                stats.errors > 0 ? "text-broadcast" : "text-ink-muted"
              }`}
            >
              {stats.errors}
            </dd>
          </div>
        </dl>

        {/* Checklist */}
        <div className="space-y-2 text-xs">
          <div className="flex items-start gap-2 text-ink">
            <span className="font-mono text-ink-muted mt-0.5">1.</span>
            <span>
              Previsão de amanhã ({targetDateLabel}) em UTC-3.
            </span>
          </div>
          <div className="flex items-start gap-2 text-ink">
            <span className="font-mono text-ink-muted mt-0.5">2.</span>
            <span className={allComplete ? "text-ink" : "text-ink-muted"}>
              {allComplete
                ? "Todas as 12 cidades possuem máxima, mínima e panorama."
                : `${readyCount} de ${stats.total} cidades preenchidas.`}
            </span>
          </div>
          <div className="flex items-start gap-2 text-ink">
            <span className="font-mono text-ink-muted mt-0.5">3.</span>
            <span className={stats.openMeteo > 0 ? "text-solar" : "text-ink-muted"}>
              {stats.openMeteo > 0
                ? `Atenção: ${stats.openMeteo} cidade(s) marcada(s) com * vieram da Open-Meteo.`
                : "Nenhuma cidade em fallback Open-Meteo."}
            </span>
          </div>
          {editorialNote && editorialNote.trim().length > 0 && (
            <p className="pt-2 border-t border-hairline text-[11px] text-ink-muted leading-relaxed">
              {editorialNote}
            </p>
          )}
        </div>

        {/* Publish button */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onPublish}
            disabled={isFetching || isPublishing || readyCount === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            {isPublishing
              ? "Publicando..."
              : published && !hasUnpublishedChanges
                ? "Republicar na Bridge"
                : "Publicar na Bridge Lua"}
          </button>

          {published ? (
            <div className="text-xs text-ink-muted flex items-center justify-between gap-2">
              <span>
                {hasUnpublishedChanges
                  ? "Há alterações não publicadas"
                  : `Publicado às ${formattedPublishedAt}`}
              </span>
              <button
                type="button"
                onClick={onOpenBridgeTab}
                className="font-medium text-ink underline underline-offset-2 hover:text-broadcast cursor-pointer whitespace-nowrap"
              >
                Abrir Bridge Lua
              </button>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Endpoints aguardando a primeira publicação desta edição.
            </p>
          )}
        </div>
      </div>

      {/* Quick Endpoints & Operational Actions */}
      <div className="bg-surface border border-hairline rounded-lg p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Endpoints da Bridge</h3>
          <button
            type="button"
            onClick={onOpenBridgeTab}
            className="text-xs font-medium text-ink-muted hover:text-ink underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            Ver script .lua
          </button>
        </div>

        <div className="space-y-2.5">
          {[
            { key: "json", label: "JSON", url: endpoints.json },
            { key: "txt", label: "TXT", url: endpoints.txt },
          ].map((ep) => (
            <div key={ep.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-ink-muted">
                  {ep.label}
                </span>
                <button
                  type="button"
                  onClick={() => onCopy(ep.key, ep.url)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-broadcast cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === ep.key ? (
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
                {ep.url}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-hairline space-y-2">
          <button
            type="button"
            onClick={onRetryFallbacks}
            disabled={isFetching || isRetrying || retryableCount === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? "animate-spin" : ""}`} />
            {isRetrying
              ? "Tentando Climatempo..."
              : `2ª tentativa Climatempo (${retryableCount})`}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDownloadTxt}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              previsao.txt
            </button>
            <button
              type="button"
              onClick={onResetDefaults}
              disabled={isFetching || isRetrying}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-muted hover:text-ink bg-paper hover:bg-surface-muted border border-hairline rounded-md transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Padrão RN
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
