import { CLIMATEMPO_RN_IDS } from "../src/shared/rnCities.ts";
import {
  DEFAULT_EDITORIAL_RULES,
  normalizeCityKey,
  resolveCanonicalCityKey,
  sanitizeEditorialRules,
  type CityForecast,
  type EditorialRulesConfig,
  type Panorama,
} from "../src/shared/types.ts";

const UF = "rn";
const REQUEST_PAUSE_MS = 650;
const REQUEST_TIMEOUT_MS = 16000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const ALLOWED_EXTERNAL_HOSTS = new Set([
  "www.climatempo.com.br",
  "geocoding-api.open-meteo.com",
  "api.open-meteo.com",
]);

const RE_ICONE =
  /^(Sol|Noite|Nublado|Céu|Chuva|Pancadas|Trovoada|Garoa|Neblina|Nevoeiro|Tempestade)\b/i;

let lastClimatempoRequestAt = 0;

export interface TargetDateInfo {
  iso: string; // YYYY-MM-DD (tomorrow in UTC-3)
  day: number;
  month: number;
  year: number;
  label: string; // e.g., "Sexta-feira, 26 de dezembro de 2026"
  shortLabel: string; // e.g., "26/12/2026"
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

export function getTomorrowFortaleza(nowMs = Date.now()): TargetDateInfo {
  // America/Fortaleza is fixed UTC-3 (no DST)
  const utc3Now = new Date(nowMs - 3 * 60 * 60 * 1000);
  const tomorrow = new Date(
    Date.UTC(
      utc3Now.getUTCFullYear(),
      utc3Now.getUTCMonth(),
      utc3Now.getUTCDate() + 1
    )
  );

  const year = tomorrow.getUTCFullYear();
  const month = tomorrow.getUTCMonth() + 1;
  const day = tomorrow.getUTCDate();
  const weekday = WEEKDAYS_PT[tomorrow.getUTCDay()];
  const monthName = MONTHS_PT[month - 1];
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");

  return {
    iso: `${year}-${mm}-${dd}`,
    day,
    month,
    year,
    label: `${weekday}, ${day} de ${monthName} de ${year}`,
    shortLabel: `${dd}/${mm}/${year}`,
  };
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    deg: "°",
    ordm: "º",
    aacute: "á",
    Aacute: "Á",
    agrave: "à",
    Agrave: "À",
    acirc: "â",
    Acirc: "Â",
    atilde: "ã",
    Atilde: "Ã",
    eacute: "é",
    Eacute: "É",
    ecirc: "ê",
    Ecirc: "Ê",
    iacute: "í",
    Iacute: "Í",
    oacute: "ó",
    Oacute: "Ó",
    ocirc: "ô",
    Ocirc: "Ô",
    otilde: "õ",
    Otilde: "Õ",
    uacute: "ú",
    Uacute: "Ú",
    ccedil: "ç",
    Ccedil: "Ç",
  };

  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, code) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    if (code.startsWith("#")) {
      const cp = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    return named[code] ?? match;
  });
}

function assertAllowedExternalUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:") {
    throw new Error("Protocolo externo não permitido");
  }
  if (!ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`Host externo não autorizado: ${parsed.hostname}`);
  }
  return parsed;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchClimatempoHtml(cid: number, slug: string): Promise<string> {
  if (!Number.isInteger(cid) || cid <= 0) {
    throw new Error("ID Climatempo inválido");
  }
  const safeSlug = slug.replace(/[^a-z0-9-]/g, "") || "cidade";
  const url = assertAllowedExternalUrl(
    `https://www.climatempo.com.br/previsao-do-tempo/amanha/cidade/${cid}/${safeSlug}-${UF}`
  );

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const waitMs = REQUEST_PAUSE_MS - (Date.now() - lastClimatempoRequestAt);
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          "Accept-Language": "pt-BR,pt;q=0.9",
          Accept: "text/html,application/xhtml+xml",
        },
        signal: controller.signal,
      });
      lastClimatempoRequestAt = Date.now();

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} do Climatempo`);
      }
      return await response.text();
    } catch (err) {
      lastError = err;
      lastClimatempoRequestAt = Date.now();
      if (attempt === 0) {
        await sleep(1200);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Falha ao acessar Climatempo");
}

function extractMeta(html: string, name: string): string | null {
  const metaTags = html.matchAll(/<meta\b[^>]*>/gi);
  for (const m of metaTags) {
    const tag = m[0];
    const nameMatch = tag.match(/(?:name|property)\s*=\s*["']([^"']+)["']/i);
    if (nameMatch && nameMatch[1].toLowerCase() === name.toLowerCase()) {
      const contentMatch = tag.match(/content\s*=\s*["']([^"']*)["']/i);
      return contentMatch ? decodeHtmlEntities(contentMatch[1]).trim() : null;
    }
  }
  return null;
}

function stripHtmlText(html: string): string {
  const withoutScripts = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const withoutTags = withoutScripts.replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, " ");
}

function extractPeriodsFromSite(html: string): { manha: string | null; tarde: string | null } {
  const idx = html.indexOf("periods-icons__today");
  if (idx < 0) return { manha: null, tarde: null };

  const snippet = html.slice(idx, idx + 4500);
  const regex = /title\s*=\s*"([^"]*)"[^>]*>\s*<p[^>]*periods-text[^>]*>\s*([^<]+?)\s*<\/p>/g;
  const pairs: Array<{ title: string; label: string }> = [];
  for (const m of snippet.matchAll(regex)) {
    pairs.push({
      title: decodeHtmlEntities(m[1]).trim(),
      label: decodeHtmlEntities(m[2]).trim(),
    });
    if (pairs.length >= 4) break;
  }

  const periodMap: Record<string, string> = {};
  for (const p of pairs) {
    if (RE_ICONE.test(p.title)) {
      periodMap[normalizeCityKey(p.label)] = p.title;
    }
  }

  if (pairs.length < 4 || !periodMap.manha || !periodMap.tarde) {
    return { manha: null, tarde: null };
  }
  return { manha: periodMap.manha, tarde: periodMap.tarde };
}

function classifySitePanorama(
  manha: string | null,
  tarde: string | null,
  rules: EditorialRulesConfig
): Panorama | null {
  if (!manha || !tarde) return null;
  const periods = [manha.toLowerCase(), tarde.toLowerCase()];
  const solarSet = new Set(rules.solarPhrases.map((s) => s.toLowerCase()));

  if (periods.some((t) => rules.rainKeywords.some((kw) => kw && t.includes(kw.toLowerCase())))) {
    return "Nublado";
  }
  if (periods.every((t) => solarSet.has(t))) {
    return "Ensolarado";
  }
  if (periods.some((t) => rules.cloudyKeywords.some((kw) => kw && t.includes(kw.toLowerCase())))) {
    return "Nublado";
  }
  return null;
}

function extractSummaryFromSite(html: string): string | null {
  const attrMatch = html.match(
    /<span[^>]*class="[^"]*today-forecast-card__desc[^"]*"[^>]*data-weather-text="([^"]+)"/i
  );
  if (attrMatch && attrMatch[1].trim()) {
    return decodeHtmlEntities(attrMatch[1]).replace(/\s+/g, " ").trim();
  }

  const fieldAttrMatch = html.match(
    /data-weather-field="condition"[^>]*data-weather-text="([^"]+)"/i
  );
  if (fieldAttrMatch && fieldAttrMatch[1].trim()) {
    return decodeHtmlEntities(fieldAttrMatch[1]).replace(/\s+/g, " ").trim();
  }

  const innerMatch = html.match(
    /<span[^>]*class="[^"]*today-forecast-card__desc[^"]*"[^>]*>([\s\S]*?)<\/span>/i
  );
  if (innerMatch) {
    const clean = decodeHtmlEntities(innerMatch[1].replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (clean) return clean;
  }

  return null;
}

interface SiteExtractionResult {
  max: number;
  min: number;
  panorama: Panorama | null;
  chance: number | null;
  manha: string | null;
  tarde: string | null;
  summary: string | null;
}

function parseClimatempoPage(
  html: string,
  cityName: string,
  targetDate: TargetDateInfo,
  rules: EditorialRulesConfig
): SiteExtractionResult {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : "";
  const headingMatch = title.match(/Amanh[ãa]\s+em\s+(.+?)\s*\(([A-Za-z]{2})\)/i);
  if (!headingMatch) {
    throw new Error("título da página fora do padrão");
  }

  const pageCityKey = resolveCanonicalCityKey(headingMatch[1]);
  const expectedCityKey = resolveCanonicalCityKey(cityName);
  const pageUf = headingMatch[2].toLowerCase();

  if (pageCityKey !== expectedCityKey || pageUf !== UF) {
    throw new Error(`página retornou ${headingMatch[1]} (${headingMatch[2]}), esperado ${cityName} (RN)`);
  }

  const text = stripHtmlText(html);
  const dateMatch = text.match(/Amanh[ãa]\s+em\s+(\d{2})\/(\d{2})/i);
  if (!dateMatch) {
    throw new Error("data de amanhã não confirmada na página");
  }
  const pageDay = Number.parseInt(dateMatch[1], 10);
  const pageMonth = Number.parseInt(dateMatch[2], 10);
  if (pageDay !== targetDate.day || pageMonth !== targetDate.month) {
    throw new Error(
      `página é de ${dateMatch[1]}/${dateMatch[2]}, esperado ${String(targetDate.day).padStart(2, "0")}/${String(targetDate.month).padStart(2, "0")}`
    );
  }

  let mx = Number.NaN;
  let mn = Number.NaN;
  const metaMax = extractMeta(html, "tmax");
  const metaMin = extractMeta(html, "tmin");
  if (metaMax !== null && metaMin !== null) {
    mx = Math.trunc(Number.parseFloat(metaMax));
    mn = Math.trunc(Number.parseFloat(metaMin));
  }
  if (!Number.isFinite(mx) || !Number.isFinite(mn)) {
    const tempMatch = text.match(/temperaturas entre (\d+)°\s*e\s*(\d+)°/i);
    if (!tempMatch) {
      throw new Error("temperaturas não encontradas na página");
    }
    mn = Number.parseInt(tempMatch[1], 10);
    mx = Number.parseInt(tempMatch[2], 10);
  }
  if (!(rules.minValidTemp <= mn && mn <= mx && mx <= rules.maxValidTemp)) {
    throw new Error(`temperaturas incoerentes (mín ${mn}°, máx ${mx}°)`);
  }

  let chance: number | null = null;
  const chanceMatch = text.match(/(\d+)\s*%\s*de chance/i);
  if (chanceMatch) {
    chance = Number.parseInt(chanceMatch[1], 10);
  } else {
    const chuvaMm = extractMeta(html, "chuvamm");
    if (chuvaMm !== null && Number.parseFloat(chuvaMm) === 0) {
      chance = 0;
    }
  }

  const { manha, tarde } = extractPeriodsFromSite(html);
  const panorama = classifySitePanorama(manha, tarde, rules);
  const summary = extractSummaryFromSite(html);

  return { max: mx, min: mn, panorama, chance, manha, tarde, summary };
}

function classifyWmoCode(code: number, rules: EditorialRulesConfig): Panorama {
  if (rules.solarWmoCodes.includes(code)) return "Ensolarado";
  if (
    [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(
      code
    )
  ) {
    return "Nublado";
  }
  throw new Error(`código meteorológico WMO sem ícone compatível: ${code}`);
}

function wmoCodeToSummary(code: number): string {
  switch (code) {
    case 0:
      return "Céu limpo. Não chove.";
    case 1:
      return "Sol com poucas nuvens. Não chove.";
    case 2:
      return "Sol com algumas nuvens.";
    case 3:
      return "Tempo nublado.";
    case 45:
    case 48:
      return "Neblina e tempo nublado.";
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
      return "Tempo nublado com possibilidade de garoa.";
    case 61:
    case 63:
    case 65:
    case 66:
    case 67:
      return "Nublado com chuva ao longo do dia.";
    case 80:
    case 81:
    case 82:
      return "Sol entre nuvens com pancadas de chuva.";
    case 95:
    case 96:
    case 99:
      return "Chuva acompanhada de trovoadas.";
    default:
      return "Condição variável.";
  }
}

async function fetchJsonSafe(url: URL): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} na Open-Meteo`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

interface GeoResult {
  name?: string;
  admin1?: string;
  country_code?: string;
  latitude?: number;
  longitude?: number;
}

async function findCityOpenMeteo(cityName: string): Promise<GeoResult> {
  const canonicalTarget = resolveCanonicalCityKey(cityName);
  const searchNames = [cityName];
  const officialFallbacks: Record<string, string> = {
    acu: "Açu",
    januariocicco: "Januário Cicco",
    presidentejuscelino: "Presidente Juscelino",
    campogrande: "Campo Grande",
  };
  const fallbackQuery = officialFallbacks[canonicalTarget];
  if (fallbackQuery && normalizeCityKey(cityName) !== normalizeCityKey(fallbackQuery)) {
    searchNames.push(fallbackQuery);
  }

  for (const queryName of searchNames) {
    const geoUrl = assertAllowedExternalUrl(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryName)}&count=10&language=pt&countryCode=BR`
    );
    const data = (await fetchJsonSafe(geoUrl)) as { results?: GeoResult[] };
    const results = Array.isArray(data?.results) ? data.results : [];
    for (const r of results) {
      if (
        r.admin1 === "Rio Grande do Norte" &&
        r.country_code === "BR" &&
        typeof r.name === "string" &&
        resolveCanonicalCityKey(r.name) === canonicalTarget &&
        typeof r.latitude === "number" &&
        typeof r.longitude === "number"
      ) {
        return r;
      }
    }
  }

  throw new Error("município com nome exato não encontrado no RN na Open-Meteo");
}

async function fetchOpenMeteoForecast(
  cityName: string,
  targetDate: TargetDateInfo,
  rules: EditorialRulesConfig
): Promise<{ max: number; min: number; panorama: Panorama; summary: string }> {
  const city = await findCityOpenMeteo(cityName);
  const forecastUrl = assertAllowedExternalUrl(
    `https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=America%2FFortaleza&start_date=${targetDate.iso}&end_date=${targetDate.iso}`
  );
  const data = (await fetchJsonSafe(forecastUrl)) as {
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      weather_code?: number[];
    };
  };

  const daily = data?.daily;
  const times = Array.isArray(daily?.time) ? daily.time : [];
  const matches = times.filter((t) => t === targetDate.iso).length;
  if (matches !== 1) {
    throw new Error(`Open-Meteo sem data única para ${targetDate.iso}`);
  }
  const idx = times.indexOf(targetDate.iso);
  const rawMax = daily?.temperature_2m_max?.[idx];
  const rawMin = daily?.temperature_2m_min?.[idx];
  const rawCode = daily?.weather_code?.[idx];

  if (
    typeof rawMax !== "number" ||
    !Number.isFinite(rawMax) ||
    typeof rawMin !== "number" ||
    !Number.isFinite(rawMin) ||
    typeof rawCode !== "number" ||
    !Number.isFinite(rawCode)
  ) {
    throw new Error("Open-Meteo retornou dados ausentes ou inválidos");
  }
  if (!(rules.minValidTemp <= rawMin && rawMin <= rawMax && rawMax <= rules.maxValidTemp)) {
    throw new Error("Open-Meteo retornou temperaturas incoerentes");
  }

  return {
    max: Math.round(rawMax),
    min: Math.round(rawMin),
    panorama: classifyWmoCode(rawCode, rules),
    summary: wmoCodeToSummary(rawCode),
  };
}

export async function fetchCityTomorrowForecast(
  id: string,
  cityName: string,
  targetDate: TargetDateInfo,
  options?: { climatempoOnly?: boolean; rules?: EditorialRulesConfig }
): Promise<CityForecast> {
  const rules = options?.rules
    ? sanitizeEditorialRules(options.rules)
    : DEFAULT_EDITORIAL_RULES;
  const cleanName = cityName.trim();
  const canonicalKey = resolveCanonicalCityKey(cleanName);
  const climatempoId = CLIMATEMPO_RN_IDS[canonicalKey] ?? null;
  const nowIso = new Date().toISOString();

  let partialSite: SiteExtractionResult | null = null;
  let siteReason = "";

  if (climatempoId !== null) {
    try {
      const html = await fetchClimatempoHtml(climatempoId, canonicalKey);
      const parsed = parseClimatempoPage(html, cleanName, targetDate, rules);
      if (parsed.panorama !== null) {
        return {
          id,
          city: cleanName,
          normalizedKey: canonicalKey,
          climatempoId,
          max: parsed.max,
          min: parsed.min,
          panorama: parsed.panorama,
          source: "climatempo",
          hasFallback: false,
          chance: parsed.chance,
          manha: parsed.manha,
          tarde: parsed.tarde,
          summary: parsed.summary,
          note: "Climatempo verificado",
          error: null,
          fetchedAt: nowIso,
        };
      }
      partialSite = parsed;
      siteReason = "panorama indisponível no Climatempo";
    } catch (err) {
      siteReason = `Climatempo falhou: ${err instanceof Error ? err.message : "erro de leitura"}`;
    }
  } else {
    siteReason = "cidade sem ID mapeado no cache do Climatempo";
  }

  const canUseOpenMeteo = !options?.climatempoOnly && rules.allowOpenMeteoFallback;

  if (canUseOpenMeteo) {
    try {
      const apiData = await fetchOpenMeteoForecast(cleanName, targetDate, rules);
      return {
        id,
        city: cleanName,
        normalizedKey: canonicalKey,
        climatempoId,
        max: apiData.max,
        min: apiData.min,
        panorama: apiData.panorama,
        source: "open-meteo",
        hasFallback: true,
        chance: null,
        manha: null,
        tarde: null,
        summary: apiData.summary,
        note: `Fallback Open-Meteo (${siteReason})`,
        error: null,
        fetchedAt: nowIso,
      };
    } catch (apiErr) {
      const apiMsg = apiErr instanceof Error ? apiErr.message : "erro na API";
      if (partialSite !== null) {
        return {
          id,
          city: cleanName,
          normalizedKey: canonicalKey,
          climatempoId,
          max: partialSite.max,
          min: partialSite.min,
          panorama: null,
          source: "error",
          hasFallback: false,
          chance: partialSite.chance,
          manha: partialSite.manha,
          tarde: partialSite.tarde,
          summary: partialSite.summary,
          note: null,
          error: `${siteReason}; Open-Meteo: ${apiMsg}`,
          fetchedAt: nowIso,
        };
      }
      return {
        id,
        city: cleanName,
        normalizedKey: canonicalKey,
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
        error: `${siteReason}; Open-Meteo: ${apiMsg}`,
        fetchedAt: nowIso,
      };
    }
  }

  return {
    id,
    city: cleanName,
    normalizedKey: canonicalKey,
    climatempoId,
    max: partialSite?.max ?? null,
    min: partialSite?.min ?? null,
    panorama: null,
    source: "error",
    hasFallback: false,
    chance: partialSite?.chance ?? null,
    manha: partialSite?.manha ?? null,
    tarde: partialSite?.tarde ?? null,
    summary: partialSite?.summary ?? null,
    note: null,
    error: !rules.allowOpenMeteoFallback
      ? `${siteReason} (fallback Open-Meteo desativado nas regras)`
      : siteReason,
    fetchedAt: nowIso,
  };
}
