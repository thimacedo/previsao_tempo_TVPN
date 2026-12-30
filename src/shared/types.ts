export type Panorama = "Ensolarado" | "Nublado";

export type ForecastSource =
  | "idle"
  | "loading"
  | "climatempo"
  | "open-meteo"
  | "manual"
  | "error";

export interface CityForecast {
  id: string;
  city: string;
  normalizedKey: string;
  climatempoId: number | null;
  max: number | null;
  min: number | null;
  panorama: Panorama | null;
  source: ForecastSource;
  hasFallback: boolean;
  chance: number | null;
  manha: string | null;
  tarde: string | null;
  summary: string | null;
  note: string | null;
  error: string | null;
  fetchedAt: string | null;
}

export interface ForecastBlock {
  blockNumber: number;
  title: string;
  cities: CityForecast[];
}

export const BRIDGE_SCHEMA_VERSION = "2.0";

export type ResolveScriptMode = "diagnostico" | "simulacao" | "aplicar";

export interface ResolveSlotTracks {
  panorama: number;
  nome: number;
  temperaturas: number;
}

export interface ResolveTrackConfig {
  totalTracks: number;
  baseTrack: number;
  blockMarkers: [string, string, string, string];
  panoramaGeneratorName: string;
  panoramaParamName: string;
  panoramaValues: {
    Ensolarado: number | string;
    Nublado: number | string;
  };
  expectedProjectName: string;
  expectedTimelineName: string;
  maxCityNameChars: number;
  autoSaveProject: boolean;
  slots: [ResolveSlotTracks, ResolveSlotTracks, ResolveSlotTracks];
}

export interface BulletinStats {
  total: number;
  climatempo: number;
  openMeteo: number;
  manual: number;
  errors: number;
  pending: number;
}

export interface PublishedBulletin {
  schemaVersion: string;
  publicationId: string;
  contentHash: string;
  targetDate: string;
  targetDateLabel: string;
  timezone: "America/Fortaleza";
  publishedAt: string;
  generatedAt: string;
  panoramas: ["Ensolarado", "Nublado"];
  blocks: ForecastBlock[];
  trackConfig: ResolveTrackConfig;
  stats: BulletinStats;
  txt: string;
}

export interface EditorialRulesConfig {
  allowOpenMeteoFallback: boolean;
  minValidTemp: number;
  maxValidTemp: number;
  solarPhrases: string[];
  rainKeywords: string[];
  cloudyKeywords: string[];
  solarWmoCodes: number[];
  journalEditorialNote: string;
}

export const DEFAULT_EDITORIAL_RULES: EditorialRulesConfig = {
  allowOpenMeteoFallback: true,
  minValidTemp: -10,
  maxValidTemp: 55,
  solarPhrases: [
    "sol",
    "sol com algumas nuvens",
    "sol com poucas nuvens",
  ],
  rainKeywords: [
    "chuv",
    "pancada",
    "trovoad",
    "garoa",
    "temporal",
    "tempestade",
  ],
  cloudyKeywords: [
    "nublad",
    "nuvens",
    "neblina",
    "nevoeiro",
  ],
  solarWmoCodes: [0, 1],
  journalEditorialNote:
    "Conferir sempre data de amanhã (UTC-3), cidades marcadas com * (Open-Meteo) e coerência térmica antes de publicar na bridge.",
};

export function sanitizeEditorialRules(raw: unknown): EditorialRulesConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_EDITORIAL_RULES };
  const obj = raw as Partial<EditorialRulesConfig>;

  const cleanStringList = (
    val: unknown,
    fallback: string[],
    maxItems = 20
  ): string[] => {
    if (!Array.isArray(val)) return [...fallback];
    const items = val
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim().toLowerCase().slice(0, 60))
      .filter(Boolean);
    const deduped = Array.from(new Set(items)).slice(0, maxItems);
    return deduped.length > 0 ? deduped : [...fallback];
  };

  const rawMin =
    typeof obj.minValidTemp === "number" && Number.isFinite(obj.minValidTemp)
      ? Math.trunc(obj.minValidTemp)
      : DEFAULT_EDITORIAL_RULES.minValidTemp;
  const rawMax =
    typeof obj.maxValidTemp === "number" && Number.isFinite(obj.maxValidTemp)
      ? Math.trunc(obj.maxValidTemp)
      : DEFAULT_EDITORIAL_RULES.maxValidTemp;

  const minValidTemp = Math.max(-20, Math.min(30, rawMin));
  const maxValidTemp = Math.max(30, Math.min(65, rawMax));
  const finalMin =
    minValidTemp < maxValidTemp ? minValidTemp : DEFAULT_EDITORIAL_RULES.minValidTemp;
  const finalMax =
    minValidTemp < maxValidTemp ? maxValidTemp : DEFAULT_EDITORIAL_RULES.maxValidTemp;

  const allowedWmo = new Set([0, 1, 2, 3, 45, 48]);
  let solarWmoCodes = DEFAULT_EDITORIAL_RULES.solarWmoCodes;
  if (Array.isArray(obj.solarWmoCodes)) {
    const valid = Array.from(
      new Set(
        obj.solarWmoCodes
          .filter((n): n is number => typeof n === "number" && Number.isInteger(n))
          .filter((n) => allowedWmo.has(n))
      )
    ).slice(0, 10);
    if (valid.length > 0) solarWmoCodes = valid;
  }

  return {
    allowOpenMeteoFallback:
      typeof obj.allowOpenMeteoFallback === "boolean"
        ? obj.allowOpenMeteoFallback
        : DEFAULT_EDITORIAL_RULES.allowOpenMeteoFallback,
    minValidTemp: finalMin,
    maxValidTemp: finalMax,
    solarPhrases: cleanStringList(obj.solarPhrases, DEFAULT_EDITORIAL_RULES.solarPhrases),
    rainKeywords: cleanStringList(obj.rainKeywords, DEFAULT_EDITORIAL_RULES.rainKeywords),
    cloudyKeywords: cleanStringList(obj.cloudyKeywords, DEFAULT_EDITORIAL_RULES.cloudyKeywords),
    solarWmoCodes,
    journalEditorialNote:
      typeof obj.journalEditorialNote === "string"
        ? obj.journalEditorialNote.trim().slice(0, 500)
        : DEFAULT_EDITORIAL_RULES.journalEditorialNote,
  };
}

export function areRulesEqual(a: EditorialRulesConfig, b: EditorialRulesConfig): boolean {
  return (
    a.allowOpenMeteoFallback === b.allowOpenMeteoFallback &&
    a.minValidTemp === b.minValidTemp &&
    a.maxValidTemp === b.maxValidTemp &&
    a.journalEditorialNote.trim() === b.journalEditorialNote.trim() &&
    a.solarPhrases.join("|") === b.solarPhrases.join("|") &&
    a.rainKeywords.join("|") === b.rainKeywords.join("|") &&
    a.cloudyKeywords.join("|") === b.cloudyKeywords.join("|") &&
    [...a.solarWmoCodes].sort((x, y) => x - y).join(",") ===
      [...b.solarWmoCodes].sort((x, y) => x - y).join(",")
  );
}

export interface SearchRunEntry {
  city: string;
  canonicalKey: string;
  blockNumber: number;
  max: number;
  min: number;
  panorama: Panorama;
  source: "climatempo" | "open-meteo" | "manual";
}

export interface SearchRunRecord {
  id: string;
  targetDate: string;
  targetDateLabel: string;
  cityCount: number;
  climatempoCount: number;
  openMeteoCount: number;
  highestTemp: number;
  highestCity: string;
  lowestTemp: number;
  lowestCity: string;
  entries: SearchRunEntry[];
  createdAtIso: string;
  storage: "cloud" | "local";
}

export interface CityComparisonStat {
  canonicalKey: string;
  city: string;
  appearances: number;
  highestMax: number;
  highestMaxDate: string;
  lowestMin: number;
  lowestMinDate: string;
  avgMax: number;
  avgMin: number;
  sunnyCount: number;
  cloudyCount: number;
  lastDate: string;
}

export interface SearchMemoryAnalytics {
  totalRuns: number;
  totalAppearances: number;
  uniqueCities: number;
  mostDisplayed: CityComparisonStat | null;
  leastDisplayed: CityComparisonStat | null;
  highestRecord: { temp: number; city: string; targetDate: string } | null;
  lowestRecord: { temp: number; city: string; targetDate: string } | null;
  cities: CityComparisonStat[];
}

export function computeSearchMemoryAnalytics(
  runs: SearchRunRecord[]
): SearchMemoryAnalytics {
  if (runs.length === 0) {
    return {
      totalRuns: 0,
      totalAppearances: 0,
      uniqueCities: 0,
      mostDisplayed: null,
      leastDisplayed: null,
      highestRecord: null,
      lowestRecord: null,
      cities: [],
    };
  }

  const map = new Map<
    string,
    {
      canonicalKey: string;
      city: string;
      appearances: number;
      highestMax: number;
      highestMaxDate: string;
      lowestMin: number;
      lowestMinDate: string;
      sumMax: number;
      sumMin: number;
      sunnyCount: number;
      cloudyCount: number;
      lastDate: string;
    }
  >();

  let totalAppearances = 0;
  let highestRecord: { temp: number; city: string; targetDate: string } | null = null;
  let lowestRecord: { temp: number; city: string; targetDate: string } | null = null;

  for (const run of runs) {
    for (const entry of run.entries) {
      totalAppearances += 1;

      if (!highestRecord || entry.max > highestRecord.temp) {
        highestRecord = {
          temp: entry.max,
          city: entry.city,
          targetDate: run.targetDate,
        };
      }
      if (!lowestRecord || entry.min < lowestRecord.temp) {
        lowestRecord = {
          temp: entry.min,
          city: entry.city,
          targetDate: run.targetDate,
        };
      }

      const key = entry.canonicalKey || resolveCanonicalCityKey(entry.city);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          canonicalKey: key,
          city: entry.city,
          appearances: 1,
          highestMax: entry.max,
          highestMaxDate: run.targetDate,
          lowestMin: entry.min,
          lowestMinDate: run.targetDate,
          sumMax: entry.max,
          sumMin: entry.min,
          sunnyCount: entry.panorama === "Ensolarado" ? 1 : 0,
          cloudyCount: entry.panorama === "Nublado" ? 1 : 0,
          lastDate: run.targetDate,
        });
      } else {
        existing.appearances += 1;
        existing.sumMax += entry.max;
        existing.sumMin += entry.min;
        if (entry.max > existing.highestMax) {
          existing.highestMax = entry.max;
          existing.highestMaxDate = run.targetDate;
        }
        if (entry.min < existing.lowestMin) {
          existing.lowestMin = entry.min;
          existing.lowestMinDate = run.targetDate;
        }
        if (entry.panorama === "Ensolarado") existing.sunnyCount += 1;
        else existing.cloudyCount += 1;
        if (run.targetDate > existing.lastDate) {
          existing.lastDate = run.targetDate;
        }
      }
    }
  }

  const cities: CityComparisonStat[] = Array.from(map.values())
    .map((item) => ({
      canonicalKey: item.canonicalKey,
      city: item.city,
      appearances: item.appearances,
      highestMax: item.highestMax,
      highestMaxDate: item.highestMaxDate,
      lowestMin: item.lowestMin,
      lowestMinDate: item.lowestMinDate,
      avgMax: Math.round((item.sumMax / item.appearances) * 10) / 10,
      avgMin: Math.round((item.sumMin / item.appearances) * 10) / 10,
      sunnyCount: item.sunnyCount,
      cloudyCount: item.cloudyCount,
      lastDate: item.lastDate,
    }))
    .sort((a, b) => b.appearances - a.appearances || a.city.localeCompare(b.city, "pt-BR"));

  const mostDisplayed = cities[0] ?? null;
  const leastDisplayed =
    cities.length > 0
      ? [...cities].sort(
          (a, b) => a.appearances - b.appearances || a.city.localeCompare(b.city, "pt-BR")
        )[0]
      : null;

  return {
    totalRuns: runs.length,
    totalAppearances,
    uniqueCities: cities.length,
    mostDisplayed,
    leastDisplayed,
    highestRecord,
    lowestRecord,
    cities,
  };
}

export const DEFAULT_BLOCKS_SPEC: Array<{ title: string; cities: string[] }> = [
  { title: "Bloco 1", cities: ["Natal", "Mossoró", "Caicó"] },
  { title: "Bloco 2", cities: ["Parnamirim", "Pau dos Ferros", "Currais Novos"] },
  { title: "Bloco 3", cities: ["Assú", "Santa Cruz", "João Câmara"] },
  { title: "Bloco 4", cities: ["Apodi", "Nova Cruz", "Macau"] },
];

export const DEFAULT_TRACK_CONFIG: ResolveTrackConfig = {
  totalTracks: 10,
  baseTrack: 1,
  blockMarkers: ["BLOCO1", "BLOCO2", "BLOCO3", "BLOCO4"],
  panoramaGeneratorName: "Panorama_PNM",
  panoramaParamName: "Panorama",
  panoramaValues: {
    Ensolarado: 0,
    Nublado: 1,
  },
  expectedProjectName: "PREVISÃO DO TEMPO - JUNHO",
  expectedTimelineName: "PREVISÃO DO TEMPO_v02_work",
  maxCityNameChars: 14,
  autoSaveProject: true,
  slots: [
    { panorama: 2, nome: 3, temperaturas: 4 },
    { panorama: 5, nome: 6, temperaturas: 7 },
    { panorama: 8, nome: 9, temperaturas: 10 },
  ],
};

function isValidTrackInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 99;
}

function sanitizePanoramaValue(
  value: unknown,
  fallback: number | string
): number | string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim().slice(0, 60);
    if (!trimmed) return fallback;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return asNum;
    }
    return trimmed;
  }
  return fallback;
}

export function sanitizeTrackConfig(raw: unknown): ResolveTrackConfig {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_TRACK_CONFIG,
      blockMarkers: [...DEFAULT_TRACK_CONFIG.blockMarkers] as [string, string, string, string],
      panoramaValues: { ...DEFAULT_TRACK_CONFIG.panoramaValues },
      slots: [
        { ...DEFAULT_TRACK_CONFIG.slots[0] },
        { ...DEFAULT_TRACK_CONFIG.slots[1] },
        { ...DEFAULT_TRACK_CONFIG.slots[2] },
      ],
    };
  }

  const obj = raw as Partial<ResolveTrackConfig>;
  const baseTrack = isValidTrackInt(obj.baseTrack)
    ? obj.baseTrack
    : DEFAULT_TRACK_CONFIG.baseTrack;

  const rawMarkers = Array.isArray(obj.blockMarkers) ? obj.blockMarkers : [];
  const blockMarkers = DEFAULT_TRACK_CONFIG.blockMarkers.map((fallback, idx) => {
    const candidate = rawMarkers[idx];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim().slice(0, 32);
    }
    return fallback;
  }) as [string, string, string, string];

  const panoramaGeneratorName =
    typeof obj.panoramaGeneratorName === "string" && obj.panoramaGeneratorName.trim().length > 0
      ? obj.panoramaGeneratorName.trim().slice(0, 64)
      : DEFAULT_TRACK_CONFIG.panoramaGeneratorName;

  const panoramaParamName =
    typeof obj.panoramaParamName === "string" && obj.panoramaParamName.trim().length > 0
      ? obj.panoramaParamName.trim().slice(0, 64)
      : DEFAULT_TRACK_CONFIG.panoramaParamName;

  const panoramaValues = {
    Ensolarado: sanitizePanoramaValue(
      obj.panoramaValues?.Ensolarado,
      DEFAULT_TRACK_CONFIG.panoramaValues.Ensolarado
    ),
    Nublado: sanitizePanoramaValue(
      obj.panoramaValues?.Nublado,
      DEFAULT_TRACK_CONFIG.panoramaValues.Nublado
    ),
  };

  let slots: [ResolveSlotTracks, ResolveSlotTracks, ResolveSlotTracks] = [
    { ...DEFAULT_TRACK_CONFIG.slots[0] },
    { ...DEFAULT_TRACK_CONFIG.slots[1] },
    { ...DEFAULT_TRACK_CONFIG.slots[2] },
  ];

  if (Array.isArray(obj.slots) && obj.slots.length === 3) {
    const hasNewSchema = obj.slots.every(
      (s) =>
        s &&
        typeof s === "object" &&
        "panorama" in s &&
        "temperaturas" in s &&
        "nome" in s
    );
    if (hasNewSchema) {
      slots = obj.slots.map((s, idx): ResolveSlotTracks => {
        const fb = DEFAULT_TRACK_CONFIG.slots[idx];
        return {
          panorama: isValidTrackInt(s.panorama) ? s.panorama : fb.panorama,
          nome: isValidTrackInt(s.nome) ? s.nome : fb.nome,
          temperaturas: isValidTrackInt(s.temperaturas) ? s.temperaturas : fb.temperaturas,
        };
      }) as [ResolveSlotTracks, ResolveSlotTracks, ResolveSlotTracks];
    }
  }

  const maxTrackUsed = Math.max(
    10,
    baseTrack,
    ...slots.flatMap((s) => [s.panorama, s.nome, s.temperaturas])
  );

  const expectedProjectName =
    typeof obj.expectedProjectName === "string"
      ? obj.expectedProjectName.trim().slice(0, 120)
      : DEFAULT_TRACK_CONFIG.expectedProjectName;

  const expectedTimelineName =
    typeof obj.expectedTimelineName === "string"
      ? obj.expectedTimelineName.trim().slice(0, 120)
      : DEFAULT_TRACK_CONFIG.expectedTimelineName;

  const maxCityNameChars =
    typeof obj.maxCityNameChars === "number" &&
    Number.isInteger(obj.maxCityNameChars) &&
    obj.maxCityNameChars >= 8 &&
    obj.maxCityNameChars <= 40
      ? obj.maxCityNameChars
      : DEFAULT_TRACK_CONFIG.maxCityNameChars;

  const autoSaveProject =
    typeof obj.autoSaveProject === "boolean"
      ? obj.autoSaveProject
      : DEFAULT_TRACK_CONFIG.autoSaveProject;

  return {
    totalTracks: maxTrackUsed,
    baseTrack,
    blockMarkers,
    panoramaGeneratorName,
    panoramaParamName,
    panoramaValues,
    expectedProjectName,
    expectedTimelineName,
    maxCityNameChars,
    autoSaveProject,
    slots,
  };
}

export function formatCombinedTemperatures(
  max: number | null,
  min: number | null
): string {
  const maxStr = max !== null ? `${max}°` : "--°";
  const minStr = min !== null ? `${min}°` : "--°";
  return `${maxStr}\n${minStr}`;
}

export function formatCityCardName(name: string, maxChars = 14): string {
  const clean = name.trim();
  const limit = Math.max(8, Math.min(40, Math.trunc(maxChars)));
  const charCount = (s: string) => Array.from(s).length;
  if (charCount(clean) <= limit) return clean;

  let best = clean;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] !== " ") continue;
    const a = clean.slice(0, i);
    const b = clean.slice(i + 1);
    if (!a || !b) continue;
    let cost = Math.abs(charCount(a) - charCount(b));
    if (/^d[aeo]s?\s/i.test(b)) cost += 5;
    if (cost < bestCost) {
      bestCost = cost;
      best = `${a}\n${b}`;
    }
  }
  return best;
}

// Official spelling aliases in Rio Grande do Norte (e.g., Assú <-> Açu, Boa Saúde <-> Januário Cicco)
export const RN_KEY_ALIASES: Record<string, string> = {
  assu: "acu",
  boasaude: "januariocicco",
  serracaiada: "presidentejuscelino",
  augustosevero: "campogrande",
  caicaradoriovento: "caicaradordovento",
  saomigueldetouros: "saomigueldogostoso",
};

export function normalizeCityKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function resolveCanonicalCityKey(name: string): string {
  const raw = normalizeCityKey(name);
  return RN_KEY_ALIASES[raw] ?? raw;
}

export function computeBulletinStats(blocks: ForecastBlock[]): BulletinStats {
  let total = 0;
  let climatempo = 0;
  let openMeteo = 0;
  let manual = 0;
  let errors = 0;
  let pending = 0;

  for (const block of blocks) {
    for (const city of block.cities) {
      total += 1;
      if (city.source === "climatempo") climatempo += 1;
      else if (city.source === "open-meteo") openMeteo += 1;
      else if (city.source === "manual") manual += 1;
      else if (city.source === "error") errors += 1;
      else pending += 1;
    }
  }

  return { total, climatempo, openMeteo, manual, errors, pending };
}

export function formatPrevisaoTxt(blocks: ForecastBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    lines.push(block.title, "");
    for (const c of block.cities) {
      const displayName = c.city + (c.hasFallback ? " *" : "");
      const maxStr = c.max !== null ? `${c.max}°` : "--";
      const minStr = c.min !== null ? `${c.min}°` : "--";
      const panStr =
        c.panorama !== null
          ? c.panorama
          : c.error
            ? `ERRO - ${c.error}`
            : "ERRO - previsão não consultada";

      lines.push(displayName, "", maxStr, minStr, "", panStr, "");
    }
  }

  return `${lines.join("\n")}\n`;
}

function normalizeSummarySentence(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

export function formatJornalismoLine(c: CityForecast): string {
  if (c.min === null || c.max === null) {
    if (c.source === "error") {
      return `- ${c.city}: previsão indisponível (${c.error ?? "conferir no Climatempo"}).`;
    }
    return `- ${c.city}: aguardando consulta.`;
  }

  const fallbackSummary =
    c.panorama === "Ensolarado"
      ? "Sol com poucas nuvens."
      : c.panorama === "Nublado"
        ? "Tempo nublado."
        : "";
  const desc = normalizeSummarySentence(c.summary || fallbackSummary);
  const descSuffix = desc ? ` ${desc}` : "";

  return `- ${c.city}: mínima de ${c.min}°C e máxima de ${c.max}°C.${descSuffix}`;
}

export function formatJornalismoBlock(block: ForecastBlock): string {
  const header = `PREVISÃO ${block.blockNumber}`;
  const lines = block.cities.map(formatJornalismoLine);
  return [header, ...lines].join("\n");
}

export function formatJornalismoText(blocks: ForecastBlock[]): string {
  return blocks.map(formatJornalismoBlock).join("\n\n");
}

export { generateResolveLuaScript, type ResolveLuaScriptOptions } from "./resolveLuaGenerator.ts";

