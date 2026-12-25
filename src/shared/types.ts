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

export interface ResolveSlotTracks {
  nome: number;
  max: number;
  min: number;
  icones: {
    Ensolarado: number;
    Nublado: number;
    Chuvoso: number;
  };
}

export interface ResolveTrackConfig {
  baseTrack: number;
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
  baseTrack: 1,
  slots: [
    {
      nome: 3,
      max: 4,
      min: 11,
      icones: { Ensolarado: 14, Nublado: 2, Chuvoso: 15 },
    },
    {
      nome: 6,
      max: 7,
      min: 12,
      icones: { Ensolarado: 5, Nublado: 16, Chuvoso: 17 },
    },
    {
      nome: 9,
      max: 10,
      min: 13,
      icones: { Ensolarado: 18, Nublado: 8, Chuvoso: 19 },
    },
  ],
};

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

function escapeLuaString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "")
    .replace(/\n/g, "\\n");
}

function sanitizeEndpointOrigin(rawBase: string): string {
  try {
    const parsed = new URL(rawBase);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(parsed.host)
    ) {
      return parsed.origin;
    }
  } catch {
    // Fallback to safe localhost origin
  }
  return "http://localhost:3000";
}

export function generateResolveLuaScript(options: {
  endpointBaseUrl: string;
  trackConfig: ResolveTrackConfig;
  dryRun: boolean;
}): string {
  const cleanBase = sanitizeEndpointOrigin(options.endpointBaseUrl);
  const txtUrl = escapeLuaString(`${cleanBase}/api/bridge/latest.txt`);
  const jsonUrl = escapeLuaString(`${cleanBase}/api/bridge/latest.json`);
  const { baseTrack, slots } = options.trackConfig;

  const slotLines = slots
    .map(
      (s, idx) =>
        `  [${idx + 1}] = { nome = ${s.nome}, max = ${s.max}, min = ${s.min}, icones = { Ensolarado = ${s.icones.Ensolarado}, Nublado = ${s.icones.Nublado}, Chuvoso = ${s.icones.Chuvoso} } }`
    )
    .join(",\n");

  return `--[[
  Boletim TempoRN — Bridge Lua para DaVinci Resolve
  Onde salvar (Windows):
    %APPDATA%\\Blackmagic Design\\DaVinci Resolve\\Support\\Fusion\\Scripts\\Edit\\tempo_rn_bridge.lua
  Onde salvar (macOS):
    ~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Edit/tempo_rn_bridge.lua
  Como executar:
    Workspace > Scripts > Edit > tempo_rn_bridge  (acompanhe em Workspace > Console)

  Endpoints configurados:
    TXT:  ${txtUrl}
    JSON: ${jsonUrl}
]]

local ENDPOINT_TXT = "${txtUrl}"
local DRY_RUN = ${options.dryRun ? "true" : "false"} -- true = simula no Console; false = aplica na timeline
local TRILHA_BASE = ${baseTrack} -- trilha com os clipes-base de cada bloco (1 clipe = 1 bloco)

-- Mapeamento de trilhas de vídeo (V) por slot da tela (1ª, 2ª e 3ª cidade)
-- Padrão editorial RN: apenas Ensolarado e Nublado ativos (Chuvoso permanece desligado)
local SLOTS = {
${slotLines}
}

local PANORAMAS_VALIDOS = {
  Ensolarado = true,
  Nublado = true,
}

local function trim(s)
  return (s:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function fetch_url(url)
  local cmd = 'curl -fsSL --max-time 20 "' .. url .. '"'
  local handle = io.popen(cmd, "r")
  if not handle then
    return nil, "Não foi possível executar curl no sistema."
  end
  local body = handle:read("*a")
  handle:close()
  if not body or #trim(body) == 0 then
    return nil, "Resposta vazia do endpoint. Verifique se o boletim foi publicado."
  end
  return body, nil
end

local function parse_previsao_txt(conteudo)
  local linhas = {}
  for linha in (conteudo:gsub("\r\n", "\n") .. "\n"):gmatch("(.-)\n") do
    table.insert(linhas, linha)
  end

  local blocos = {}
  local i, n = 1, #linhas

  while i <= n do
    local s = trim(linhas[i])
    if s == "" then
      i = i + 1
    elseif s:lower():match("^bloco") then
      table.insert(blocos, {})
      i = i + 1
    elseif #blocos == 0 then
      print("Aviso: linha fora de bloco ignorada -> " .. s)
      i = i + 1
    else
      local cidade = s:gsub("^%s*%*+%s*", ""):gsub("%s*%*%s*$", "")
      local j = i + 1
      while j <= n and trim(linhas[j]) == "" do j = j + 1 end
      local mx_raw = j <= n and trim(linhas[j]) or ""
      local mx = mx_raw:match("^(-?%d+)%s*°?$")
      if not mx then
        print("Aviso: cidade sem máxima válida, ignorada -> " .. cidade)
        i = i + 1
      else
        j = j + 1
        while j <= n and trim(linhas[j]) == "" do j = j + 1 end
        local mn_raw = j <= n and trim(linhas[j]) or ""
        local mn = mn_raw:match("^(-?%d+)%s*°?$")
        if not mn then
          print("Aviso: cidade sem mínima válida, ignorada -> " .. cidade)
          i = i + 1
        else
          j = j + 1
          while j <= n and trim(linhas[j]) == "" do j = j + 1 end
          local pan = j <= n and trim(linhas[j]) or ""
          table.insert(blocos[#blocos], {
            cidade = cidade,
            max = tonumber(mx),
            min = tonumber(mn),
            pan = pan,
          })
          i = j + 1
        end
      end
    end
  end

  return blocos
end

local function item_no_bloco(tl, trilha, base)
  local itens = tl:GetItemListInTrack("video", trilha) or {}
  local base_start = base:GetStart()
  local base_end = base:GetEnd()
  for _, it in ipairs(itens) do
    if it:GetStart() < base_end and it:GetEnd() > base_start then
      return it
    end
  end
  return nil
end

local function set_texto(item, texto)
  local comp = item:GetFusionCompByIndex(1)
  if not comp then
    return false
  end
  local tools = comp:GetToolList(false) or {}
  for _, tool in pairs(tools) do
    local attrs = tool:GetAttrs()
    if attrs and attrs.TOOLS_RegID == "TextPlus" then
      tool:SetInput("StyledText", texto)
      return true
    end
  end
  return false
end

local function main()
  local resolve_app = resolve
  if not resolve_app and bmd and bmd.scriptapp then
    resolve_app = bmd.scriptapp("Resolve")
  end
  if not resolve_app then
    print("ERRO: Execute este script dentro do DaVinci Resolve (Workspace > Scripts > Edit).")
    return
  end

  local pm = resolve_app:GetProjectManager()
  local projeto = pm and pm:GetCurrentProject()
  if not projeto then
    print("ERRO: Nenhum projeto aberto no DaVinci Resolve.")
    return
  end

  local tl = projeto:GetCurrentTimeline()
  if not tl then
    print("ERRO: Nenhuma timeline ativa encontrada.")
    return
  end

  print("Consultando Boletim TempoRN em: " .. ENDPOINT_TXT)
  local corpo, err = fetch_url(ENDPOINT_TXT)
  if not corpo then
    print("ERRO ao consultar bridge: " .. tostring(err))
    return
  end

  local blocos = parse_previsao_txt(corpo)
  if #blocos == 0 then
    print("ERRO: Nenhum bloco lido do endpoint.")
    return
  end

  local bases = tl:GetItemListInTrack("video", TRILHA_BASE) or {}
  table.sort(bases, function(a, b) return a:GetStart() < b:GetStart() end)

  if #bases < #blocos then
    print(string.format("ERRO: %d blocos recebidos, mas apenas %d clipes na trilha V%d.", #blocos, #bases, TRILHA_BASE))
    return
  end

  for b_idx, cidades in ipairs(blocos) do
    local base = bases[b_idx]
    for pos, c in ipairs(cidades) do
      local slot = SLOTS[pos]
      if not slot then
        print(string.format("[B%d] %s: sem slot configurado para posição %d", b_idx, c.cidade, pos))
      elseif not PANORAMAS_VALIDOS[c.pan] then
        print(string.format("[B%d] %s: panorama '%s' fora do padrão (Ensolarado/Nublado) — ignorada", b_idx, c.cidade, c.pan))
      else
        local textos = {
          nome = c.cidade,
          max = tostring(c.max) .. "°",
          min = tostring(c.min) .. "°",
        }
        for campo, valor in pairs(textos) do
          local trilha = slot[campo]
          local it = item_no_bloco(tl, trilha, base)
          if not it then
            print(string.format("[B%d] %s: sem clipe '%s' na V%d", b_idx, c.cidade, campo, trilha))
          elseif DRY_RUN then
            print(string.format("[B%d][DRY_RUN] V%d %s -> %s", b_idx, trilha, campo, valor))
          else
            if not set_texto(it, valor) then
              print(string.format("[B%d] V%d: TextPlus não encontrado (%s)", b_idx, trilha, campo))
            end
          end
        end

        for pan_nome, trilha in pairs(slot.icones) do
          local ativar = (pan_nome == c.pan)
          local it = item_no_bloco(tl, trilha, base)
          if not it then
            if pan_nome ~= "Chuvoso" then
              print(string.format("[B%d] %s: sem ícone '%s' na V%d", b_idx, c.cidade, pan_nome, trilha))
            end
          elseif DRY_RUN then
            print(string.format("[B%d][DRY_RUN] V%d %s -> %s", b_idx, trilha, pan_nome, ativar and "LIGA" or "desliga"))
          else
            it:SetClipEnabled(ativar)
          end
        end
      end
    end
  end

  print(DRY_RUN and "Concluído (DRY_RUN = true — nenhuma alteração aplicada)." or "Boletim TempoRN aplicado com sucesso na timeline.")
end

main()
`;
}
