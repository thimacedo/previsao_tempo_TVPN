import type { ForecastBlock, Panorama } from "../shared/types";
import { CityRow } from "./CityRow";

interface BlockCardProps {
  block: ForecastBlock;
  baseTrack: number;
  marker?: string;
  isBusy: boolean;
  onRefreshCity: (cityIndex: number) => void;
  onUpdateCity: (
    cityIndex: number,
    patch: {
      city: string;
      max: number | null;
      min: number | null;
      panorama: Panorama | null;
      markManual: boolean;
    }
  ) => void;
}

export function BlockCard({
  block,
  baseTrack,
  marker,
  isBusy,
  onRefreshCity,
  onUpdateCity,
}: BlockCardProps) {
  const readyCount = block.cities.filter(
    (c) => c.max !== null && c.min !== null && c.panorama !== null
  ).length;
  const fallbackCount = block.cities.filter((c) => c.hasFallback).length;
  const errorCount = block.cities.filter((c) => c.source === "error").length;

  return (
    <section className="bg-surface border border-hairline rounded-lg p-5">
      <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-hairline">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-editorial text-xl font-semibold text-ink tracking-tight">
            {block.title}
          </h2>
          <span className="font-mono text-xs text-ink-muted tabular-nums">
            V{baseTrack} · {marker ?? `BLOCO${block.blockNumber}`}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-muted font-mono tabular-nums whitespace-nowrap">
          <span>
            {readyCount}/{block.cities.length} prontas
          </span>
          {fallbackCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-solar">{fallbackCount} *</span>
            </>
          )}
          {errorCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-broadcast">{errorCount} erro</span>
            </>
          )}
        </div>
      </div>

      <div className="divide-y divide-hairline mt-1">
        {block.cities.map((city, cIdx) => (
          <CityRow
            key={city.id}
            slotIndex={cIdx}
            city={city}
            isBusy={isBusy}
            onRefreshCity={() => onRefreshCity(cIdx)}
            onUpdateCity={(patch) => onUpdateCity(cIdx, patch)}
          />
        ))}
      </div>
    </section>
  );
}
