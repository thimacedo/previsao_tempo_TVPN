import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  LogIn,
  LogOut,
  Plus,
  Search,
  Sun,
  Trash2,
} from "lucide-react";
import {
  computeSearchMemoryAnalytics,
  normalizeCityKey,
  type SearchRunRecord,
} from "../shared/types";

interface MemoriaViewProps {
  runs: SearchRunRecord[];
  isLoadingCloud: boolean;
  canRecordCurrent: boolean;
  userEmail: string | null;
  onRecordCurrentBulletin: () => void;
  onDeleteRun: (run: SearchRunRecord) => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

type SortMode = "most" | "least" | "highest" | "lowest";

export function MemoriaView({
  runs,
  isLoadingCloud,
  canRecordCurrent,
  userEmail,
  onRecordCurrentBulletin,
  onDeleteRun,
  onSignInGoogle,
  onSignOutGoogle,
}: MemoriaViewProps) {
  const [sortMode, setSortMode] = useState<SortMode>("most");
  const [cityFilter, setCityFilter] = useState("");
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const analytics = useMemo(() => computeSearchMemoryAnalytics(runs), [runs]);

  const sortedCities = useMemo(() => {
    const q = normalizeCityKey(cityFilter.trim());
    const base = q
      ? analytics.cities.filter(
          (c) => normalizeCityKey(c.city).includes(q) || c.canonicalKey.includes(q)
        )
      : [...analytics.cities];

    switch (sortMode) {
      case "least":
        return base.sort(
          (a, b) => a.appearances - b.appearances || a.city.localeCompare(b.city, "pt-BR")
        );
      case "highest":
        return base.sort(
          (a, b) => b.highestMax - a.highestMax || b.appearances - a.appearances
        );
      case "lowest":
        return base.sort(
          (a, b) => a.lowestMin - b.lowestMin || b.appearances - a.appearances
        );
      default:
        return base.sort(
          (a, b) => b.appearances - a.appearances || a.city.localeCompare(b.city, "pt-BR")
        );
    }
  }, [analytics.cities, cityFilter, sortMode]);

  const maxAppearances = analytics.mostDisplayed?.appearances ?? 1;

  const handleExportCsv = () => {
    const header = [
      "Cidade",
      "Exibicoes",
      "Maior_Maxima_C",
      "Data_Maior_Maxima",
      "Menor_Minima_C",
      "Data_Menor_Minima",
      "Media_Maxima_C",
      "Media_Minima_C",
      "Ensolarado",
      "Nublado",
      "Ultima_Edicao",
    ].join(",");

    const rows = analytics.cities.map((c) =>
      [
        `"${c.city.replace(/"/g, '""')}"`,
        c.appearances,
        c.highestMax,
        c.highestMaxDate,
        c.lowestMin,
        c.lowestMinDate,
        c.avgMax,
        c.avgMin,
        c.sunnyCount,
        c.cloudyCount,
        c.lastDate,
      ].join(",")
    );

    const csv = [header, ...rows].join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `memoria_pesquisas_rn_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
            <span>Arquivo da Redação · Comparativos RN</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analytics.totalRuns} pesquisa(s) · {analytics.uniqueCities} cidade(s) distintas
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {userEmail ? `Nuvem Firebase (${userEmail})` : "Memória local no navegador"}
            </span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Memória de Pesquisas & Recordes
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Acompanhe quais municípios do RN mais apareceram no telejornal, quais menos foram
            exibidos e os extremos de temperatura máxima e mínima registrados nas consultas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {userEmail ? (
            <button
              type="button"
              onClick={onSignOutGoogle}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-muted hover:text-ink bg-surface border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair da conta
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Entrar com Google (Nuvem)
            </button>
          )}

          <button
            type="button"
            onClick={onRecordCurrentBulletin}
            disabled={!canRecordCurrent}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar boletim atual
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={analytics.cities.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* 4-column flat KPI strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-surface border border-hairline rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        <div className="p-5 space-y-1">
          <div className="text-xs text-ink-muted">Cidade mais exibida</div>
          <div className="font-editorial text-2xl font-semibold text-ink truncate">
            {analytics.mostDisplayed ? analytics.mostDisplayed.city : "—"}
          </div>
          <div className="font-mono text-xs text-ink-muted tabular-nums">
            {analytics.mostDisplayed
              ? `${analytics.mostDisplayed.appearances} exibição(ões) registrada(s)`
              : "Aguardando pesquisas"}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-ink-muted">Cidade menos exibida</div>
          <div className="font-editorial text-2xl font-semibold text-ink truncate">
            {analytics.leastDisplayed ? analytics.leastDisplayed.city : "—"}
          </div>
          <div className="font-mono text-xs text-ink-muted tabular-nums">
            {analytics.leastDisplayed
              ? `${analytics.leastDisplayed.appearances} exibição(ões) registrada(s)`
              : "Aguardando pesquisas"}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-ink-muted">Maior temperatura registrada</div>
          <div className="font-mono text-2xl font-semibold text-solar tabular-nums">
            {analytics.highestRecord ? `${analytics.highestRecord.temp}°C` : "—"}
          </div>
          <div className="text-xs text-ink-muted truncate">
            {analytics.highestRecord
              ? `${analytics.highestRecord.city} · ${analytics.highestRecord.targetDate}`
              : "Sem recorde ainda"}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-ink-muted">Menor temperatura registrada</div>
          <div className="font-mono text-2xl font-semibold text-cloudy tabular-nums">
            {analytics.lowestRecord ? `${analytics.lowestRecord.temp}°C` : "—"}
          </div>
          <div className="text-xs text-ink-muted truncate">
            {analytics.lowestRecord
              ? `${analytics.lowestRecord.city} · ${analytics.lowestRecord.targetDate}`
              : "Sem recorde ainda"}
          </div>
        </div>
      </section>

      {isLoadingCloud ? (
        <div className="bg-surface border border-hairline rounded-lg p-8 text-center text-sm text-ink-muted">
          Carregando histórico sincronizado no Firebase...
        </div>
      ) : analytics.totalRuns === 0 ? (
        <div className="bg-surface border border-hairline rounded-lg p-10 text-center space-y-2">
          <h2 className="font-editorial text-xl font-semibold text-ink">
            Nenhuma pesquisa registrada ainda
          </h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            Cada consulta completa ao Climatempo é gravada automaticamente na memória de pesquisas.
            Você também pode clicar em <strong>Registrar boletim atual</strong> após uma consulta.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Comparative Cities Table */}
          <section className="lg:col-span-8 bg-surface border border-hairline rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-lg font-semibold text-ink">
                  Comparativo por município
                </h2>
                <p className="text-xs text-ink-muted">
                  Frequência de exibição e extremos térmicos acumulados
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-paper border border-hairline rounded-md">
                  {(
                    [
                      { id: "most", label: "Mais exibidas" },
                      { id: "least", label: "Menos exibidas" },
                      { id: "highest", label: "Maior máx" },
                      { id: "lowest", label: "Menor mín" },
                    ] as Array<{ id: SortMode; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSortMode(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                        sortMode === tab.id
                          ? "bg-surface text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-hairline bg-paper/50">
              <div className="relative max-w-xs">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  placeholder="Filtrar cidade no comparativo..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-paper text-[11px] font-medium text-ink-muted">
                    <th className="py-2.5 px-4 w-10 font-mono">#</th>
                    <th className="py-2.5 px-3">Município</th>
                    <th className="py-2.5 px-3">Exibições</th>
                    <th className="py-2.5 px-3 text-right font-mono">Maior Máx</th>
                    <th className="py-2.5 px-3 text-right font-mono">Menor Mín</th>
                    <th className="py-2.5 px-3 text-right font-mono">Média</th>
                    <th className="py-2.5 px-4 text-right">Clima</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-xs">
                  {sortedCities.map((c, idx) => {
                    const widthPct = Math.max(
                      8,
                      Math.round((c.appearances / Math.max(1, maxAppearances)) * 100)
                    );
                    return (
                      <tr key={c.canonicalKey} className="hover:bg-paper/60 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-ink-muted tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-ink">{c.city}</div>
                          <div className="text-[11px] text-ink-muted font-mono">
                            Última: {c.lastDate}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 min-w-[130px]">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono font-semibold text-ink tabular-nums w-6">
                              {c.appearances}
                            </span>
                            <div className="flex-1 h-1.5 bg-surface-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-ink/80 rounded-full"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-solar">{c.highestMax}°C</div>
                          <div className="text-[10px] text-ink-muted">{c.highestMaxDate}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-cloudy">{c.lowestMin}°C</div>
                          <div className="text-[10px] text-ink-muted">{c.lowestMinDate}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-muted">
                          {c.avgMax}° / {c.avgMin}°
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-solar mr-2">
                            <Sun className="w-3 h-3" />
                            {c.sunnyCount}
                          </span>
                          <span className="inline-flex items-center gap-1 text-cloudy">
                            <Cloud className="w-3 h-3" />
                            {c.cloudyCount}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Right: Chronological Search Runs Log */}
          <section className="lg:col-span-4 bg-surface border border-hairline rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-lg font-semibold text-ink">
                Pesquisas registradas
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {runs.length} total
              </span>
            </div>

            <div className="divide-y divide-hairline max-h-[600px] overflow-y-auto">
              {runs.map((run) => {
                const isExpanded = expandedRunId === run.id;
                const ts = new Date(run.createdAtIso).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <div key={run.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                        className="text-left min-w-0 flex-1 cursor-pointer group"
                      >
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-ink group-hover:text-broadcast transition-colors">
                          <span className="font-mono tabular-nums">{run.targetDate}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-ink-muted" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
                          )}
                        </div>
                        <div className="text-xs text-ink-muted mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span className="font-mono tabular-nums">{ts}</span>
                          <span aria-hidden="true">·</span>
                          <span>{run.cityCount} cidades</span>
                          <span aria-hidden="true">·</span>
                          <span>{run.storage === "cloud" ? "Nuvem" : "Local"}</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteRun(run)}
                        aria-label={`Excluir pesquisa ${run.targetDate}`}
                        title="Excluir registro da memória"
                        className="p-1.5 text-ink-muted hover:text-broadcast rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted pt-1">
                      <span>
                        Máx: <strong className="text-solar">{run.highestTemp}°C</strong> ({run.highestCity})
                      </span>
                      <span>
                        Mín: <strong className="text-cloudy">{run.lowestTemp}°C</strong> ({run.lowestCity})
                      </span>
                    </div>

                    {isExpanded && (
                      <ul className="mt-2 pt-2 border-t border-hairline divide-y divide-hairline text-xs">
                        {run.entries.map((e, i) => (
                          <li
                            key={`${run.id}-${i}`}
                            className="py-1 flex items-center justify-between gap-2"
                          >
                            <span className="text-ink truncate">
                              B{e.blockNumber} · {e.city}
                              {e.source === "open-meteo" ? " *" : ""}
                            </span>
                            <span className="font-mono tabular-nums text-ink-muted shrink-0">
                              {e.max}° / {e.min}° · {e.panorama}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
