import { CLIMATEMPO_RN_IDS } from "../shared/rnCities";
import {
  DEFAULT_EDITORIAL_RULES,
  resolveCanonicalCityKey,
  sanitizeEditorialRules,
  type CityForecast,
  type EditorialRulesConfig,
  type Panorama,
} from "../shared/types";

export interface ClientTargetDate {
  iso: string;
  label: string;
  shortLabel: string;
}

const WEEKDAYS_PT = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const MONTHS_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function getTomorrowFortalezaClient(): ClientTargetDate {
  const nowUtc = Date.now();
  const fortalezaNow = new Date(nowUtc - 3 * 60 * 60 * 1000);
  const tomorrow = new Date(
    Date.UTC(
      fortalezaNow.getUTCFullYear(),
      fortalezaNow.getUTCMonth(),
      fortalezaNow.getUTCDate() + 1
    )
  );
  const year = tomorrow.getUTCFullYear();
  const month = tomorrow.getUTCMonth() + 1;
  const day = tomorrow.getUTCDate();
  const weekday = WEEKDAYS_PT[tomorrow.getUTCDay()];
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    iso: `${year}-${pad(month)}-${pad(day)}`,
    label: `${weekday}, ${day} de ${MONTHS_PT[month - 1]} de ${year}`,
    shortLabel: `${pad(day)}/${pad(month)}/${year}`,
  };
}

function wmoToDescription(code: number): string {
  if (code === 0) return "Céu claro e aberto durante o dia.";
  if (code === 1) return "Sol com poucas nuvens.";
  if (code === 2) return "Sol com muitas nuvens durante o dia.";
  if (code === 3) return "Tempo nublado ao longo do dia.";
  if (code === 45 || code === 48) return "Névoa ou neblina ao amanhecer.";
  if (code >= 51 && code <= 57) return "Garoa ou chuvisco passageiro.";
  if (code >= 61 && code <= 67) return "Chuva ao longo do dia.";
  if (code >= 80 && code <= 82) return "Sol com pancadas de chuva passageiras.";
  if (code >= 95) return "Pancadas de chuva com trovoadas.";
  return "Tempo instável com variação de nuvens.";
}

/**
 * Direct browser fallback via Open-Meteo (CORS-enabled) used only when the
 * Express /api backend is unreachable (e.g., static-only preview hosting).
 */
export async function fetchCityOpenMeteoClient(
  id: string,
  cityName: string,
  targetDateIso: string,
  rawRules?: EditorialRulesConfig
): Promise<CityForecast> {
  const rules = sanitizeEditorialRules(rawRules ?? DEFAULT_EDITORIAL_RULES);
  const canonical = resolveCanonicalCityKey(cityName);
  const climatempoId = CLIMATEMPO_RN_IDS[canonical] ?? null;

  const base: CityForecast = {
    id,
    city: cityName,
    normalizedKey: canonical,
    climatempoId,
    max: null,
    min: null,
    panorama: null,
    source: "error",
    hasFallback: false,
    chance: null,
    manha: null,
    tarde: null,
    summary: null,
    note: null,
    error: null,
    fetchedAt: new Date().toISOString(),
  };

  if (!rules.allowOpenMeteoFallback) {
    return {
      ...base,
      error: "Servidor /api indisponível neste link e fallback Open-Meteo desativado nas Regras.",
    };
  }

  try {
    const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
    geoUrl.searchParams.set("name", cityName);
    geoUrl.searchParams.set("count", "10");
    geoUrl.searchParams.set("language", "pt");
    geoUrl.searchParams.set("format", "json");

    const geoRes = await fetch(geoUrl.toString());
    if (!geoRes.ok) throw new Error(`Geocoding HTTP ${geoRes.status}`);
    const geoJson = (await geoRes.json()) as {
      results?: Array<{
        latitude: number;
        longitude: number;
        country_code?: string;
        admin1?: string;
      }>;
    };

    const results = geoJson.results ?? [];
    const match =
      results.find(
        (r) =>
          (r.country_code || "").toUpperCase() === "BR" &&
          (r.admin1 || "").toLowerCase().includes("rio grande do norte")
      ) ?? results.find((r) => (r.country_code || "").toUpperCase() === "BR");

    if (!match) {
      return { ...base, error: "Município não localizado na Open-Meteo." };
    }

    const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
    forecastUrl.searchParams.set("latitude", String(match.latitude));
    forecastUrl.searchParams.set("longitude", String(match.longitude));
    forecastUrl.searchParams.set(
      "daily",
      "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max"
    );
    forecastUrl.searchParams.set("timezone", "America/Fortaleza");
    forecastUrl.searchParams.set("forecast_days", "3");

    const fRes = await fetch(forecastUrl.toString());
    if (!fRes.ok) throw new Error(`Forecast HTTP ${fRes.status}`);
    const fJson = (await fRes.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        weather_code?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const daily = fJson.daily;
    const times = daily?.time ?? [];
    let idx = times.indexOf(targetDateIso);
    if (idx < 0 && times.length > 1) idx = 1;
    if (idx < 0) {
      return { ...base, error: "Data de amanhã indisponível na Open-Meteo." };
    }

    const tmax = Math.round(Number(daily?.temperature_2m_max?.[idx]));
    const tmin = Math.round(Number(daily?.temperature_2m_min?.[idx]));
    const wmo = Number(daily?.weather_code?.[idx] ?? 3);
    const chance =
      typeof daily?.precipitation_probability_max?.[idx] === "number"
        ? Math.round(daily.precipitation_probability_max[idx])
        : null;

    if (
      !Number.isFinite(tmax) ||
      !Number.isFinite(tmin) ||
      tmax < tmin ||
      tmin < rules.minValidTemp ||
      tmax > rules.maxValidTemp
    ) {
      return { ...base, error: "Temperaturas fora da faixa válida definida nas Regras." };
    }

    const panorama: Panorama = rules.solarWmoCodes.includes(wmo)
      ? "Ensolarado"
      : "Nublado";

    return {
      ...base,
      max: tmax,
      min: tmin,
      panorama,
      source: "open-meteo",
      hasFallback: true,
      chance,
      summary: wmoToDescription(wmo),
      note: "Open-Meteo direto no navegador (backend /api indisponível neste link)",
      error: null,
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ...base,
      error: err instanceof Error ? err.message : "Falha na consulta Open-Meteo.",
    };
  }
}
