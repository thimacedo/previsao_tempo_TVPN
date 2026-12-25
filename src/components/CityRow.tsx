import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Cloud,
  Pencil,
  RefreshCw,
  Sun,
  X,
} from "lucide-react";
import { RN_CITY_OPTIONS } from "../shared/rnCities";
import {
  resolveCanonicalCityKey,
  type CityForecast,
  type Panorama,
} from "../shared/types";
import { CLIMATEMPO_RN_IDS } from "../shared/rnCities";

interface CityRowProps {
  slotIndex: number;
  city: CityForecast;
  isBusy: boolean;
  onRefreshCity: () => void;
  onUpdateCity: (patch: {
    city: string;
    max: number | null;
    min: number | null;
    panorama: Panorama | null;
    markManual: boolean;
  }) => void;
}

export function CityRow({
  slotIndex,
  city,
  isBusy,
  onRefreshCity,
  onUpdateCity,
}: CityRowProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(city.city);
  const [draftMax, setDraftMax] = useState(city.max !== null ? String(city.max) : "");
  const [draftMin, setDraftMin] = useState(city.min !== null ? String(city.min) : "");
  const [draftPanorama, setDraftPanorama] = useState<Panorama | "">(
    city.panorama ?? ""
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const openEditor = () => {
    setDraftName(city.city);
    setDraftMax(city.max !== null ? String(city.max) : "");
    setDraftMin(city.min !== null ? String(city.min) : "");
    setDraftPanorama(city.panorama ?? "");
    setValidationError(null);
    setEditing(true);
  };

  const handleSave = () => {
    const trimmedName = draftName.trim();
    if (!trimmedName) {
      setValidationError("Informe o nome da cidade.");
      return;
    }

    const nameChanged =
      trimmedName.toLowerCase() !== city.city.trim().toLowerCase();
    const hasTemps = draftMax.trim() !== "" || draftMin.trim() !== "";

    let parsedMax: number | null = null;
    let parsedMin: number | null = null;

    if (hasTemps) {
      const mx = Number.parseInt(draftMax.trim(), 10);
      const mn = Number.parseInt(draftMin.trim(), 10);
      if (!Number.isFinite(mx) || !Number.isFinite(mn)) {
        setValidationError("Máxima e mínima precisam ser números inteiros.");
        return;
      }
      if (mn < -10 || mx > 55 || mn > mx) {
        setValidationError("Temperaturas incoerentes (verifique mínima ≤ máxima).");
        return;
      }
      parsedMax = mx;
      parsedMin = mn;
    }

    const parsedPan: Panorama | null =
      draftPanorama === "Ensolarado" || draftPanorama === "Nublado"
        ? draftPanorama
        : null;

    const forecastChanged =
      parsedMax !== city.max ||
      parsedMin !== city.min ||
      parsedPan !== city.panorama;

    onUpdateCity({
      city: trimmedName,
      max: nameChanged && !forecastChanged ? null : parsedMax,
      min: nameChanged && !forecastChanged ? null : parsedMin,
      panorama: nameChanged && !forecastChanged ? null : parsedPan,
      markManual: forecastChanged && parsedMax !== null && parsedMin !== null && parsedPan !== null,
    });
    setEditing(false);
  };

  const draftCanonical = resolveCanonicalCityKey(draftName);
  const draftClimatempoId = CLIMATEMPO_RN_IDS[draftCanonical] ?? null;

  const isLoading = city.source === "loading";

  const sourceLabel = (() => {
    switch (city.source) {
      case "climatempo":
        return "Climatempo";
      case "open-meteo":
        return "Open-Meteo *";
      case "manual":
        return "Revisão editorial";
      case "error":
        return "Pendência editorial";
      case "loading":
        return "Consultando Climatempo...";
      default:
        return city.climatempoId
          ? `Cache RN #${city.climatempoId}`
          : "Sem ID no cache";
    }
  })();

  const detailParts = (() => {
    if (city.source === "error" && city.error) return [city.error];
    if (city.source === "climatempo") {
      const parts: string[] = [];
      if (city.manha) parts.push(`Manhã: ${city.manha}`);
      if (city.tarde) parts.push(`Tarde: ${city.tarde}`);
      if (city.chance !== null) parts.push(`Chuva: ${city.chance}%`);
      if (parts.length === 0 && city.summary) parts.push(city.summary);
      return parts;
    }
    if (city.source === "open-meteo") {
      const parts: string[] = [];
      if (city.summary) parts.push(city.summary);
      if (city.chance !== null) parts.push(`Chuva: ${city.chance}%`);
      if (parts.length === 0 && city.note) parts.push(city.note);
      return parts;
    }
    if (city.source === "manual") {
      return [city.summary || "Ajustado manualmente na redação"];
    }
    return [];
  })();

  return (
    <div className="py-3.5 first:pt-2 last:pb-1 transition-colors">
      {/* Primary row: slot + full city name on left, temps + panorama + actions on right */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex items-baseline gap-2">
          <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">
            0{slotIndex + 1}
          </span>
          <button
            type="button"
            onClick={openEditor}
            disabled={isBusy || isLoading}
            title="Editar cidade ou revisar previsão"
            className="text-left text-[15px] font-semibold text-ink hover:text-broadcast leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-broadcast/40 rounded-xs cursor-pointer disabled:cursor-default"
          >
            {city.city}
            {city.hasFallback && (
              <span
                className="ml-1 font-mono text-solar font-semibold"
                title="Fonte alternativa: Open-Meteo"
              >
                *
              </span>
            )}
          </button>
        </div>

        {/* Right: Tabular temps + panorama + clean icon affordances */}
        <div className="flex items-center gap-3 shrink-0">
          {isLoading ? (
            <div className="flex items-center gap-2.5">
              <div className="h-5 w-14 bg-surface-muted animate-pulse rounded-xs" />
              <div className="h-5 w-20 bg-surface-muted animate-pulse rounded-xs" />
            </div>
          ) : (
            <>
              <div className="text-right font-mono tabular-nums leading-tight">
                <div className="text-[15px] font-semibold text-ink whitespace-nowrap">
                  {city.max !== null ? `${city.max}°` : "--"}
                  <span className="mx-1 text-hairline-strong font-normal">/</span>
                  <span className="text-ink-muted font-medium">
                    {city.min !== null ? `${city.min}°` : "--"}
                  </span>
                </div>
                <div className="text-[10px] text-ink-muted">Máx / Mín</div>
              </div>

              <div className="min-w-[88px] flex items-center justify-end gap-1.5 text-xs font-medium">
                {city.panorama === "Ensolarado" ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-solar shrink-0" aria-hidden="true" />
                    <span className="text-solar whitespace-nowrap">Ensolarado</span>
                  </>
                ) : city.panorama === "Nublado" ? (
                  <>
                    <Cloud className="w-3.5 h-3.5 text-cloudy shrink-0" aria-hidden="true" />
                    <span className="text-cloudy whitespace-nowrap">Nublado</span>
                  </>
                ) : city.source === "error" ? (
                  <>
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-broadcast shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-broadcast whitespace-nowrap">Revisar</span>
                  </>
                ) : (
                  <span className="text-ink-muted whitespace-nowrap">Aguardando</span>
                )}
              </div>
            </>
          )}

          <div className="flex items-center gap-0.5 border-l border-hairline pl-2">
            <button
              type="button"
              onClick={openEditor}
              disabled={isBusy || isLoading}
              aria-label={`Editar ${city.city}`}
              title="Edição rápida de cidade e previsão"
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors cursor-pointer disabled:opacity-40"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRefreshCity}
              disabled={isBusy || isLoading}
              aria-label={`Reconsultar ${city.city}`}
              title="Consultar esta cidade no Climatempo"
              className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-md transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-broadcast" : ""}`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Full-width bottom metadata line — complete text, zero clipping */}
      <div className="mt-1.5 pl-6 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-ink-muted leading-relaxed">
        <span
          className={
            city.source === "error"
              ? "text-broadcast font-medium"
              : city.source === "open-meteo"
                ? "text-solar font-medium"
                : city.source === "manual"
                  ? "text-cloudy font-medium"
                  : "font-medium text-ink-muted"
          }
        >
          {sourceLabel}
        </span>
        {detailParts.map((part, idx) => (
          <span key={idx} className="inline-flex items-baseline gap-2">
            <span aria-hidden="true" className="text-hairline-strong">
              ·
            </span>
            <span>{part}</span>
          </span>
        ))}
      </div>

      {/* Compact inline editor */}
      {editing && (
        <div className="mt-3 ml-6 p-3.5 bg-paper border border-hairline rounded-md space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-ink-muted mb-1">
                Município (RN)
              </label>
              <input
                type="text"
                list={`rn-cities-${city.id}`}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Digite o nome da cidade..."
                className="w-full px-2.5 py-1.5 text-sm bg-surface border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
              />
              <datalist id={`rn-cities-${city.id}`}>
                {RN_CITY_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.label} />
                ))}
              </datalist>
              <p className="mt-1 text-[11px] text-ink-muted">
                {draftClimatempoId
                  ? `Mapeada no Climatempo (ID ${draftClimatempoId})`
                  : "Fora do cache local — usará fallback Open-Meteo"}
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-muted mb-1">
                Máxima (°C)
              </label>
              <input
                type="number"
                min={-10}
                max={55}
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                placeholder="--"
                className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-surface border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-muted mb-1">
                Mínima (°C)
              </label>
              <input
                type="number"
                min={-10}
                max={55}
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                placeholder="--"
                className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-surface border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
              />
            </div>

            <div className="sm:col-span-3">
              <span className="block text-xs font-medium text-ink-muted mb-1">
                Panorama
              </span>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-surface border border-hairline-strong rounded-md">
                <button
                  type="button"
                  onClick={() => setDraftPanorama("Ensolarado")}
                  className={`py-1 px-2 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                    draftPanorama === "Ensolarado"
                      ? "bg-ink text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Ensolarado
                </button>
                <button
                  type="button"
                  onClick={() => setDraftPanorama("Nublado")}
                  className={`py-1 px-2 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                    draftPanorama === "Nublado"
                      ? "bg-ink text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Nublado
                </button>
              </div>
            </div>
          </div>

          {validationError && (
            <p className="text-xs text-broadcast font-medium">{validationError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Salvar ajuste
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
