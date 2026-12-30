import { useState } from "react";
import { Cloud, RotateCcw, Sun } from "lucide-react";
import {
  DEFAULT_TRACK_CONFIG,
  formatCityCardName,
  formatCombinedTemperatures,
  type ForecastBlock,
  type ResolveSlotTracks,
  type ResolveTrackConfig,
} from "../shared/types";

interface ResolveTracksViewProps {
  blocks: ForecastBlock[];
  trackConfig: ResolveTrackConfig;
  onChangeTrackConfig: (next: ResolveTrackConfig) => void;
}

export function ResolveTracksView({
  blocks,
  trackConfig,
  onChangeTrackConfig,
}: ResolveTracksViewProps) {
  const [selectedBlockIdx, setSelectedBlockIdx] = useState(0);
  const currentBlock = blocks[selectedBlockIdx] ?? blocks[0];
  const currentMarker =
    trackConfig.blockMarkers[selectedBlockIdx] ?? `BLOCO${currentBlock.blockNumber}`;

  const updateBaseTrack = (raw: string) => {
    const val = Number.parseInt(raw, 10);
    if (!Number.isFinite(val) || val < 1 || val > 99) return;
    const totalTracks = Math.max(
      10,
      val,
      ...trackConfig.slots.flatMap((s) => [s.panorama, s.nome, s.temperaturas])
    );
    onChangeTrackConfig({ ...trackConfig, baseTrack: val, totalTracks });
  };

  const updateSlotField = (
    slotIdx: 0 | 1 | 2,
    field: "panorama" | "nome" | "temperaturas",
    raw: string
  ) => {
    const val = Number.parseInt(raw, 10);
    if (!Number.isFinite(val) || val < 1 || val > 99) return;
    const nextSlots = [...trackConfig.slots] as [
      ResolveSlotTracks,
      ResolveSlotTracks,
      ResolveSlotTracks,
    ];
    nextSlots[slotIdx] = { ...nextSlots[slotIdx], [field]: val };
    const totalTracks = Math.max(
      10,
      trackConfig.baseTrack,
      ...nextSlots.flatMap((s) => [s.panorama, s.nome, s.temperaturas])
    );
    onChangeTrackConfig({ ...trackConfig, slots: nextSlots, totalTracks });
  };

  const updateMarker = (idx: 0 | 1 | 2 | 3, value: string) => {
    const nextMarkers = [...trackConfig.blockMarkers] as [string, string, string, string];
    nextMarkers[idx] = value.slice(0, 32);
    onChangeTrackConfig({ ...trackConfig, blockMarkers: nextMarkers });
  };

  const updatePanoramaValue = (key: "Ensolarado" | "Nublado", raw: string) => {
    const trimmed = raw.trim();
    const parsed: number | string =
      trimmed !== "" && /^-?\d+(?:\.\d+)?$/.test(trimmed) ? Number(trimmed) : raw;
    onChangeTrackConfig({
      ...trackConfig,
      panoramaValues: {
        ...trackConfig.panoramaValues,
        [key]: parsed,
      },
    });
  };

  // Build ordered timeline track preview from highest V track (V10) down to V1
  const timelineRows = (() => {
    const rows: Array<{
      track: number;
      slotLabel: string;
      role: string;
      action: string;
      kind: "base" | "text" | "temps" | "panorama";
      panorama?: "Ensolarado" | "Nublado" | null;
    }> = [];

    rows.push({
      track: trackConfig.baseTrack,
      slotLabel: currentMarker,
      role: "Fundo animado (referência de bloco)",
      action: `Marcador ${currentMarker} · preservado`,
      kind: "base",
    });

    trackConfig.slots.forEach((slot, idx) => {
      const city = currentBlock.cities[idx];
      const slotLabel = `Cidade ${idx + 1}`;
      const panoVal =
        city?.panorama === "Ensolarado"
          ? trackConfig.panoramaValues.Ensolarado
          : city?.panorama === "Nublado"
            ? trackConfig.panoramaValues.Nublado
            : null;

      rows.push({
        track: slot.panorama,
        slotLabel,
        role: `Fusion · ${trackConfig.panoramaGeneratorName} (${trackConfig.panoramaParamName})`,
        action:
          city?.panorama && panoVal !== null
            ? `${city.panorama} (${String(panoVal)})`
            : "Aguardando",
        kind: "panorama",
        panorama: city?.panorama ?? null,
      });

      rows.push({
        track: slot.nome,
        slotLabel,
        role: "Text+ · Nome da cidade",
        action: city
          ? formatCityCardName(city.city, trackConfig.maxCityNameChars)
          : "--",
        kind: "text",
      });

      rows.push({
        track: slot.temperaturas,
        slotLabel,
        role: "Text+ · Temperaturas (Máx\\nMín)",
        action: city ? formatCombinedTemperatures(city.max, city.min) : "--°\n--°",
        kind: "temps",
      });
    });

    return rows.sort((a, b) => b.track - a.track);
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <p className="text-xs text-ink-muted">
            Timeline DaVinci Resolve 21 · 10 Faixas (V1–V10) · Marcadores BLOCO1–BLOCO4
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Mapeamento de Trilhas V1–V10
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Cada cidade utiliza 3 faixas: gerador Fusion{" "}
            <code className="font-mono">{trackConfig.panoramaGeneratorName}</code> para o panorama,{" "}
            <code className="font-mono">Text+</code> para o nome e um único{" "}
            <code className="font-mono">Text+</code> para máxima e mínima separadas por quebra de
            linha.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChangeTrackConfig(DEFAULT_TRACK_CONFIG)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restaurar 10 faixas padrão
        </button>
      </div>

      {/* Block selector + visual timeline table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-lg font-semibold text-ink">
                Simulação da Timeline ({currentMarker})
              </h2>
              <p className="text-xs text-ink-muted">
                Fontes, posições, sombras, transições e durações permanecem intactos
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-paper border border-hairline rounded-md">
              {blocks.map((b, idx) => (
                <button
                  key={b.blockNumber}
                  type="button"
                  onClick={() => setSelectedBlockIdx(idx)}
                  className={`px-3 py-1 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                    selectedBlockIdx === idx
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {trackConfig.blockMarkers[idx] ?? `BLOCO${b.blockNumber}`}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-paper text-[11px] font-medium text-ink-muted">
                  <th className="py-2.5 px-4 w-16 font-mono">Faixa</th>
                  <th className="py-2.5 px-3 w-24">Slot</th>
                  <th className="py-2.5 px-3">Camada na Timeline</th>
                  <th className="py-2.5 px-4 text-right">Valor aplicado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-xs">
                {timelineRows.map((row) => (
                  <tr key={`${row.track}-${row.role}`} className="text-ink">
                    <td className="py-2.5 px-4 font-mono font-semibold tabular-nums">
                      V{row.track}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted">
                      {row.slotLabel}
                    </td>
                    <td className="py-2.5 px-3">{row.role}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {row.kind === "panorama" && row.panorama ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          {row.panorama === "Ensolarado" ? (
                            <Sun className="w-3.5 h-3.5 text-solar" />
                          ) : (
                            <Cloud className="w-3.5 h-3.5 text-cloudy" />
                          )}
                          {row.action}
                        </span>
                      ) : row.kind === "temps" ? (
                        <span className="inline-block whitespace-pre text-right font-semibold leading-tight text-ink">
                          {row.action}
                        </span>
                      ) : row.kind === "text" ? (
                        <span className="inline-block whitespace-pre text-right font-semibold leading-tight text-ink">
                          {row.action}
                        </span>
                      ) : (
                        <span className="text-ink-muted">{row.action}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Editable 10-Track, Markers & Panorama_PNM Config */}
        <section className="lg:col-span-5 bg-surface border border-hairline rounded-lg p-5 space-y-5">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-ink">
              Configuração Resolve 21
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Qualquer alteração abaixo é enviada automaticamente no{" "}
              <code className="font-mono">/api/bridge/latest.json</code> e embarcada no script{" "}
              <code className="font-mono">.lua</code>.
            </p>
          </div>

          {/* Panorama_PNM generator & parameter */}
          <div className="space-y-3 py-3 border-y border-hairline">
            <div className="text-xs font-semibold text-ink">
              Gerador Fusion de Panorama
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Nome do gerador
                </span>
                <input
                  type="text"
                  value={trackConfig.panoramaGeneratorName}
                  onChange={(e) =>
                    onChangeTrackConfig({
                      ...trackConfig,
                      panoramaGeneratorName: e.target.value.slice(0, 64),
                    })
                  }
                  placeholder="Panorama_PNM"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Parâmetro no modelo
                </span>
                <input
                  type="text"
                  value={trackConfig.panoramaParamName}
                  onChange={(e) =>
                    onChangeTrackConfig({
                      ...trackConfig,
                      panoramaParamName: e.target.value.slice(0, 64),
                    })
                  }
                  placeholder="Panorama"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Valor Ensolarado
                </span>
                <input
                  type="text"
                  value={String(trackConfig.panoramaValues.Ensolarado)}
                  onChange={(e) => updatePanoramaValue("Ensolarado", e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Valor Nublado
                </span>
                <input
                  type="text"
                  value={String(trackConfig.panoramaValues.Nublado)}
                  onChange={(e) => updatePanoramaValue("Nublado", e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              Dica: execute o script em modo <code className="font-mono">diagnostico</code> no
              Resolve 21 para listar o ID exato do parâmetro de{" "}
              <code className="font-mono">{trackConfig.panoramaGeneratorName}</code> e seus valores.
            </p>
          </div>

          {/* 4 Timeline Markers */}
          <div className="space-y-2.5 pb-3 border-b border-hairline">
            <div className="text-xs font-semibold text-ink">
              Marcadores de bloco na timeline
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([0, 1, 2, 3] as const).map((idx) => (
                <label key={idx} className="block">
                  <span className="block text-[10px] text-ink-muted mb-1">
                    Bloco {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={trackConfig.blockMarkers[idx]}
                    onChange={(e) => updateMarker(idx, e.target.value)}
                    className="w-full px-2 py-1 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Island safety lock, long city wrapping & auto-save */}
          <div className="space-y-3 pb-3 border-b border-hairline">
            <div className="text-xs font-semibold text-ink">
              Trava da Ilha, Nomes Longos e Salvamento
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Projeto esperado (vazio = qualquer)
                </span>
                <input
                  type="text"
                  value={trackConfig.expectedProjectName}
                  onChange={(e) =>
                    onChangeTrackConfig({
                      ...trackConfig,
                      expectedProjectName: e.target.value.slice(0, 120),
                    })
                  }
                  placeholder="PREVISÃO DO TEMPO - JUNHO"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-ink-muted mb-1">
                  Timeline esperada (vazio = qualquer)
                </span>
                <input
                  type="text"
                  value={trackConfig.expectedTimelineName}
                  onChange={(e) =>
                    onChangeTrackConfig({
                      ...trackConfig,
                      expectedTimelineName: e.target.value.slice(0, 120),
                    })
                  }
                  placeholder="PREVISÃO DO TEMPO_v02_work"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-ink">
                <span className="text-[11px] text-ink-muted">
                  Quebrar nome em 2 linhas acima de
                </span>
                <input
                  type="number"
                  min={8}
                  max={40}
                  value={trackConfig.maxCityNameChars}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    if (!Number.isFinite(val) || val < 8 || val > 40) return;
                    onChangeTrackConfig({ ...trackConfig, maxCityNameChars: val });
                  }}
                  className="w-14 px-2 py-1 text-xs font-mono tabular-nums text-right bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <span className="text-[11px] text-ink-muted">caracteres</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={trackConfig.autoSaveProject}
                  onChange={(e) =>
                    onChangeTrackConfig({
                      ...trackConfig,
                      autoSaveProject: e.target.checked,
                    })
                  }
                  className="accent-broadcast rounded-xs"
                />
                <span>Salvar projeto após verificar</span>
              </label>
            </div>
          </div>

          {/* Base Track V1 */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-hairline">
            <div>
              <div className="text-xs font-semibold text-ink">Fundo animado (V1)</div>
              <div className="text-[11px] text-ink-muted">
                Faixa de fundo preservada nos 4 blocos
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs text-ink-muted">V</span>
              <input
                type="number"
                min={1}
                max={99}
                value={trackConfig.baseTrack}
                onChange={(e) => updateBaseTrack(e.target.value)}
                className="w-16 px-2.5 py-1 text-xs font-mono tabular-nums text-right bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
              />
            </div>
          </div>

          {/* 3 City Slots (V2..V10) */}
          <div className="space-y-3.5">
            {trackConfig.slots.map((slot, sIdx) => {
              const slotIdx = sIdx as 0 | 1 | 2;
              return (
                <div
                  key={sIdx}
                  className="pt-2.5 first:pt-0 border-t first:border-t-0 border-hairline space-y-2"
                >
                  <div className="text-xs font-semibold text-ink">
                    Cidade {sIdx + 1} (V{slot.panorama} · V{slot.nome} · V{slot.temperaturas})
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { field: "panorama", label: "Panorama" },
                        { field: "nome", label: "Nome" },
                        { field: "temperaturas", label: "Temperaturas" },
                      ] as const
                    ).map((item) => (
                      <label key={item.field} className="block">
                        <span className="block text-[11px] text-ink-muted mb-1">
                          {item.label}
                        </span>
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink-muted">
                            V
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={slot[item.field]}
                            onChange={(e) =>
                              updateSlotField(slotIdx, item.field, e.target.value)
                            }
                            className="w-full pl-5 pr-2 py-1 text-xs font-mono tabular-nums text-right bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
