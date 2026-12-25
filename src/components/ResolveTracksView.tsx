import { useState } from "react";
import { Cloud, RotateCcw, Sun } from "lucide-react";
import {
  DEFAULT_TRACK_CONFIG,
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

  const updateBaseTrack = (raw: string) => {
    const val = Number.parseInt(raw, 10);
    if (!Number.isFinite(val) || val < 1 || val > 99) return;
    onChangeTrackConfig({ ...trackConfig, baseTrack: val });
  };

  const updateSlotField = (
    slotIdx: 0 | 1 | 2,
    field: "nome" | "max" | "min",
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
    onChangeTrackConfig({ ...trackConfig, slots: nextSlots });
  };

  const updateSlotIcon = (
    slotIdx: 0 | 1 | 2,
    pan: "Ensolarado" | "Nublado" | "Chuvoso",
    raw: string
  ) => {
    const val = Number.parseInt(raw, 10);
    if (!Number.isFinite(val) || val < 1 || val > 99) return;
    const nextSlots = [...trackConfig.slots] as [
      ResolveSlotTracks,
      ResolveSlotTracks,
      ResolveSlotTracks,
    ];
    nextSlots[slotIdx] = {
      ...nextSlots[slotIdx],
      icones: { ...nextSlots[slotIdx].icones, [pan]: val },
    };
    onChangeTrackConfig({ ...trackConfig, slots: nextSlots });
  };

  // Build ordered timeline track preview from highest V track down to V1
  const timelineRows = (() => {
    const rows: Array<{
      track: number;
      slotLabel: string;
      role: string;
      action: string;
      active: boolean;
      kind: "base" | "text" | "icon-on" | "icon-off";
    }> = [];

    rows.push({
      track: trackConfig.baseTrack,
      slotLabel: "Base",
      role: `BASE PREVISÃO DO TEMPO (Clipe #${currentBlock.blockNumber})`,
      action: "Referência de início/fim do bloco",
      active: true,
      kind: "base",
    });

    trackConfig.slots.forEach((slot, idx) => {
      const city = currentBlock.cities[idx];
      const slotLabel = `Slot ${idx + 1}`;
      rows.push({
        track: slot.nome,
        slotLabel,
        role: "Text+ · Nome da cidade",
        action: city ? city.city : "--",
        active: Boolean(city),
        kind: "text",
      });
      rows.push({
        track: slot.max,
        slotLabel,
        role: "Text+ · Máxima",
        action: city && city.max !== null ? `${city.max}°` : "--",
        active: Boolean(city && city.max !== null),
        kind: "text",
      });
      rows.push({
        track: slot.min,
        slotLabel,
        role: "Text+ · Mínima",
        action: city && city.min !== null ? `${city.min}°` : "--",
        active: Boolean(city && city.min !== null),
        kind: "text",
      });

      (["Ensolarado", "Nublado", "Chuvoso"] as const).forEach((pan) => {
        const isEnabled = pan !== "Chuvoso" && city?.panorama === pan;
        rows.push({
          track: slot.icones[pan],
          slotLabel,
          role: `Ícone · ${pan}`,
          action:
            pan === "Chuvoso"
              ? "DESLIGADO (regra 2 panoramas)"
              : isEnabled
                ? "LIGADO"
                : "desligado",
          active: isEnabled,
          kind: isEnabled ? "icon-on" : "icon-off",
        });
      });
    });

    return rows.sort((a, b) => b.track - a.track);
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <p className="text-xs text-ink-muted">
            Timeline DaVinci Resolve · Padrão resolve_previsao
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Mapeamento de Trilhas V1–V19
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Visualize exatamente quais clipes <code className="font-mono">TextPlus</code> e
            trilhas de ícones serão alterados pela bridge Lua em cada bloco. Qualquer ajuste na
            tabela abaixo atualiza automaticamente o JSON e o script <code className="font-mono">.lua</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChangeTrackConfig(DEFAULT_TRACK_CONFIG)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restaurar trilhas padrão
        </button>
      </div>

      {/* Block selector + visual timeline table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-lg font-semibold text-ink">
              Simulação da Timeline
            </h2>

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
                  {b.title}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-paper text-[11px] font-medium text-ink-muted">
                  <th className="py-2.5 px-4 w-16 font-mono">Trilha</th>
                  <th className="py-2.5 px-3 w-20">Posição</th>
                  <th className="py-2.5 px-3">Camada na Timeline</th>
                  <th className="py-2.5 px-4 text-right">Valor aplicado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-xs">
                {timelineRows.map((row) => (
                  <tr
                    key={`${row.track}-${row.role}`}
                    className={row.kind === "icon-off" ? "text-ink-muted/70" : "text-ink"}
                  >
                    <td className="py-2 px-4 font-mono font-semibold tabular-nums">
                      V{row.track}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-ink-muted">
                      {row.slotLabel}
                    </td>
                    <td className="py-2 px-3">{row.role}</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {row.kind === "icon-on" ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          {row.role.includes("Ensolarado") ? (
                            <Sun className="w-3.5 h-3.5 text-solar" />
                          ) : (
                            <Cloud className="w-3.5 h-3.5 text-cloudy" />
                          )}
                          {row.action}
                        </span>
                      ) : row.kind === "text" ? (
                        <span className="font-semibold text-ink">{row.action}</span>
                      ) : (
                        <span>{row.action}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Editable Track Config */}
        <section className="lg:col-span-5 bg-surface border border-hairline rounded-lg p-5 space-y-5">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-ink">
              Editor de Trilhas (SLOTS)
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Valores pré-configurados a partir do seu <code className="font-mono">resolve_previsao.py</code>.
              Altere somente se a sequência do projeto mudar.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-hairline">
            <div>
              <div className="text-sm font-medium text-ink">Trilha Base (TRILHA_BASE)</div>
              <div className="text-xs text-ink-muted">
                Clipes de referência de cada bloco na timeline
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
                className="w-16 px-2.5 py-1.5 text-sm font-mono tabular-nums text-right bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
              />
            </div>
          </div>

          <div className="space-y-4">
            {trackConfig.slots.map((slot, sIdx) => {
              const slotIdx = sIdx as 0 | 1 | 2;
              return (
                <div
                  key={sIdx}
                  className="pt-3 first:pt-0 border-t first:border-t-0 border-hairline space-y-2.5"
                >
                  <div className="text-xs font-semibold text-ink">
                    Posição {sIdx + 1} na tela (Slot {sIdx + 1})
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { field: "nome", label: "Nome" },
                        { field: "max", label: "Máxima" },
                        { field: "min", label: "Mínima" },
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

                  <div className="grid grid-cols-3 gap-2.5">
                    {(["Ensolarado", "Nublado", "Chuvoso"] as const).map((pan) => (
                      <label key={pan} className="block">
                        <span className="block text-[11px] text-ink-muted mb-1 truncate">
                          {pan === "Chuvoso" ? "Chuvoso (off)" : pan}
                        </span>
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink-muted">
                            V
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={slot.icones[pan]}
                            onChange={(e) => updateSlotIcon(slotIdx, pan, e.target.value)}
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
