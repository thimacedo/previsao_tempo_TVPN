import { CLIMATEMPO_RN_IDS, RN_CITY_OPTIONS } from "./rnCities";
import {
  normalizeCityKey,
  resolveCanonicalCityKey,
  type CityForecast,
  type ForecastBlock,
} from "./types";

// Extra informal / abbreviated / variant names commonly typed in WhatsApp newsroom messages
const WHATSAPP_EXTRA_ALIASES: Record<string, { key: string; display?: string; reason: string }> = {
  assu: { key: "acu", display: "Assú", reason: "Climatempo: Açu" },
  acu: { key: "acu", display: "Assú", reason: "Climatempo: Açu" },
  valedoassu: { key: "acu", display: "Assú", reason: "Climatempo: Açu" },
  sga: { key: "saogoncalodoamarante", reason: "Sigla RN" },
  saogoncalo: { key: "saogoncalodoamarante", reason: "Nome completo RN" },
  sjm: { key: "saojosedemipibu", reason: "Sigla RN" },
  mipibu: { key: "saojosedemipibu", reason: "Nome completo RN" },
  spp: { key: "saopaulodopotengi", reason: "Sigla RN" },
  stacruz: { key: "santacruz", reason: "Abreviação" },
  stoantonio: { key: "santoantonio", reason: "Abreviação" },
  govdixseptrosado: { key: "governadordixseptrosado", reason: "Abreviação" },
  dixseptrosado: { key: "governadordixseptrosado", reason: "Nome completo RN" },
  dixsept: { key: "governadordixseptrosado", reason: "Nome completo RN" },
  boasaude: { key: "januariocicco", display: "Boa Saúde", reason: "Climatempo: Januário Cicco" },
  serracaiada: { key: "presidentejuscelino", display: "Serra Caiada", reason: "Climatempo: Presidente Juscelino" },
  pipa: { key: "praiadapipa", reason: "Climatempo: Praia da Pipa" },
  gostoso: { key: "saomigueldogostoso", reason: "Nome completo RN" },
  smg: { key: "saomigueldogostoso", reason: "Sigla RN" },
  nisia: { key: "nisiafloresta", reason: "Nome completo RN" },
  paudosferro: { key: "paudosferros", reason: "Grafia corrigida" },
  curraisnovo: { key: "curraisnovos", reason: "Grafia corrigida" },
  augustosevero: { key: "campogrande", display: "Campo Grande", reason: "Climatempo: Campo Grande" },
  jcamara: { key: "joaocamara", reason: "Abreviação" },
  jc: { key: "joaocamara", reason: "Sigla RN" },
  pdf: { key: "paudosferros", reason: "Sigla RN" },
  cn: { key: "curraisnovos", reason: "Sigla RN" },
};

export interface ParsedWhatsappCity {
  rawInput: string;
  matchedName: string;
  canonicalKey: string;
  climatempoId: number | null;
  adjusted: boolean;
  adjustmentNote: string | null;
  matchType: "exact" | "alias" | "fuzzy" | "unmatched";
}

export interface ParsedWhatsappBlock {
  blockNumber: number;
  title: string;
  cities: ParsedWhatsappCity[];
}

export interface WhatsappParseResult {
  blocks: ParsedWhatsappBlock[];
  totalCities: number;
  adjustedCount: number;
  unmatchedCount: number;
  ignoredLines: string[];
  truncatedCount: number;
}

const OPTION_BY_KEY = new Map(RN_CITY_OPTIONS.map((opt) => [opt.key, opt]));

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function cleanCityToken(raw: string): string {
  let s = raw.trim();
  // Remove WhatsApp markdown wrappers (*text*, _text_, ~text~, ```text```)
  s = s.replace(/[`*_~]+/g, " ");
  // Remove leading bullets, emojis, numbers ("1.", "1)", "1 -", "-", "•", "▪", "▸")
  s = s.replace(/^[\s\-–—•·▪▸►➤➔✔✅☀️🌤️⛅🌥️🌧️🌦️⛈️📍🗺️🔹🔸▪️▫️0-9.)\]]+/, "");
  // Remove trailing "/RN", "- RN", "(RN)", ", RN", punctuation, or fallback "*"
  s = s.replace(/\s*(?:\/|-|,)?\s*\(?RN\)?\s*$/i, "");
  s = s.replace(/[\s.:;*!?,]+$/, "");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

function stripWhatsappMetadataPrefix(line: string): string {
  let s = line.trim();
  // Strip copied WhatsApp Web / Desktop prefixes:
  // "[09:42, 25/12/2026] Thiago: ..." or "25/12/2026 09:42 - Thiago: ..."
  s = s.replace(
    /^\[?\d{1,2}[:h]\d{2}(?:,\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s*/i,
    ""
  );
  s = s.replace(
    /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,?\s*\d{1,2}:\d{2}\s*-\s*[^:\n]{1,40}:\s*/i,
    ""
  );
  return s.trim();
}

function isNoiseLine(cleaned: string): boolean {
  if (!cleaned) return true;
  const low = normalizeCityKey(cleaned);
  if (!low) return true;
  // Common WhatsApp greetings / headers that aren't cities
  const noisePatterns = [
    /^bomdia/,
    /^boatarde/,
    /^boanoite/,
    /^ola/,
    /^oi$/,
    /^previsaodotempo/,
    /^previsaodeamanha/,
    /^previsaoamanha/,
    /^previsaoparaamanha/,
    /^cidadesdeamanha/,
    /^cidadesdojornal/,
    /^cidades$/,
    /^boletim/,
    /^segue/,
    /^obrigad/,
    /^valeu/,
    /^beleza/,
    /^ok$/,
    /^climatempo$/,
    /^jornal/,
    /^pauta/,
    /^mensagemapagada/,
    /^arquivodemidiaoculto/,
  ];
  return noisePatterns.some((rx) => rx.test(low));
}

export function matchRnCityName(rawToken: string): ParsedWhatsappCity {
  const cleaned = cleanCityToken(rawToken);
  const rawKey = normalizeCityKey(cleaned);
  const canonicalFromCore = resolveCanonicalCityKey(cleaned);

  // 1. Check WhatsApp alias table first (handles Assu/Açú -> Assú + Climatempo Açu ID 1365, SGA, etc.)
  const extraAlias = WHATSAPP_EXTRA_ALIASES[rawKey];
  if (extraAlias) {
    const opt = OPTION_BY_KEY.get(extraAlias.key);
    const matchedName = extraAlias.display ?? opt?.label ?? cleaned;
    const climatempoId = CLIMATEMPO_RN_IDS[extraAlias.key] ?? null;
    const changed = matchedName !== cleaned;
    return {
      rawInput: cleaned,
      matchedName,
      canonicalKey: extraAlias.key,
      climatempoId,
      adjusted: changed || extraAlias.key !== rawKey,
      adjustmentNote: `${extraAlias.reason}${climatempoId ? ` · ID ${climatempoId}` : ""}`,
      matchType: "alias",
    };
  }

  // 2. Exact match in 169 RN cache (ignoring accents/case/punctuation)
  const exactOpt = OPTION_BY_KEY.get(canonicalFromCore);
  if (exactOpt) {
    const changed = exactOpt.label !== cleaned;
    return {
      rawInput: cleaned,
      matchedName: exactOpt.label,
      canonicalKey: exactOpt.key,
      climatempoId: exactOpt.climatempoId,
      adjusted: changed,
      adjustmentNote: changed ? `Ajustado de “${cleaned}”` : null,
      matchType: "exact",
    };
  }

  // 3. Fuzzy match via Levenshtein distance against all 169 cached RN cities
  if (rawKey.length >= 4) {
    let bestOpt: (typeof RN_CITY_OPTIONS)[number] | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    let secondBestDist = Number.POSITIVE_INFINITY;

    for (const opt of RN_CITY_OPTIONS) {
      const d = levenshtein(rawKey, opt.key);
      if (d < bestDist) {
        secondBestDist = bestDist;
        bestDist = d;
        bestOpt = opt;
      } else if (d < secondBestDist) {
        secondBestDist = d;
      }
    }

    const maxAllowed = rawKey.length <= 5 ? 1 : rawKey.length <= 9 ? 2 : 3;
    if (bestOpt && bestDist <= maxAllowed && bestDist < secondBestDist) {
      return {
        rawInput: cleaned,
        matchedName: bestOpt.label,
        canonicalKey: bestOpt.key,
        climatempoId: bestOpt.climatempoId,
        adjusted: true,
        adjustmentNote: `Corrigido de “${cleaned}”`,
        matchType: "fuzzy",
      };
    }
  }

  // 4. Unmatched — preserve cleaned text so Open-Meteo or inline edit can handle it
  return {
    rawInput: cleaned,
    matchedName: cleaned,
    canonicalKey: canonicalFromCore,
    climatempoId: CLIMATEMPO_RN_IDS[canonicalFromCore] ?? null,
    adjusted: false,
    adjustmentNote: "Não encontrada no cache RN (verifique grafia)",
    matchType: "unmatched",
  };
}

function splitInlineCities(text: string): string[] {
  // Split by comma, semicolon, pipe, or " / " (but not "/RN")
  const protectedRn = text.replace(/\/\s*RN\b/gi, " RN");
  const primaryParts = protectedRn.split(/[;,|\n]+/);
  const result: string[] = [];

  for (const part of primaryParts) {
    // Also handle "Natal, Mossoró e Caicó" where the last two are joined by " e "
    // Be careful not to split real city names containing "e" like "Passa e Fica"!
    const trimmed = part.trim();
    if (!trimmed) continue;
    const normalized = normalizeCityKey(trimmed);
    if (normalized === "passaefica" || normalized.includes("passaefica")) {
      result.push(trimmed);
      continue;
    }
    const subParts = trimmed.split(/\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/);
    if (subParts.length > 1 && primaryParts.length > 1) {
      for (const sp of subParts) {
        if (sp.trim()) result.push(sp.trim());
      }
    } else {
      result.push(trimmed);
    }
  }

  return result;
}

export function parseWhatsappMessage(rawMessage: string): WhatsappParseResult {
  const safeInput = rawMessage.slice(0, 8000);
  const rawLines = safeInput.replace(/\r\n/g, "\n").split("\n");

  const blocks: ParsedWhatsappBlock[] = [];
  const looseCities: ParsedWhatsappCity[] = [];
  const ignoredLines: string[] = [];
  let truncatedCount = 0;

  const blockHeaderRegex =
    /^[\s*_~📍🔹🔸▪•\-–—]*bloco\s*0?([1-9])(?:\s*[:\-–—.]\s*(.*))?[\s*_~]*$/i;

  for (const originalLine of rawLines) {
    const stripped = stripWhatsappMetadataPrefix(originalLine);
    if (!stripped) continue;

    // Check if this line declares a Bloco header (e.g., "*Bloco 1*", "BLOCO 2: Parnamirim, ...")
    const cleanForHeader = stripped.replace(/[`*_~]+/g, "").trim();
    const headerMatch = cleanForHeader.match(blockHeaderRegex);

    if (headerMatch) {
      const declaredNum = Number.parseInt(headerMatch[1], 10);
      const inlineRemainder = (headerMatch[2] ?? "").trim();

      if (blocks.length < 4) {
        blocks.push({
          blockNumber: blocks.length + 1,
          title: `Bloco ${Number.isFinite(declaredNum) && declaredNum <= 4 ? declaredNum : blocks.length + 1}`,
          cities: [],
        });
      }

      if (inlineRemainder) {
        const inlineTokens = splitInlineCities(inlineRemainder);
        for (const tok of inlineTokens) {
          const cleanTok = cleanCityToken(tok);
          if (!cleanTok || isNoiseLine(cleanTok)) continue;
          const targetBlock = blocks[blocks.length - 1];
          if (targetBlock && targetBlock.cities.length < 3) {
            targetBlock.cities.push(matchRnCityName(cleanTok));
          } else {
            truncatedCount += 1;
          }
        }
      }
      continue;
    }

    // Regular line: may contain one city or comma-separated cities
    const candidateTokens = splitInlineCities(stripped);
    for (const tok of candidateTokens) {
      const cleaned = cleanCityToken(tok);
      if (!cleaned) continue;

      // Skip standalone temperature/panorama lines if someone pasted a previous previsao.txt!
      if (/^-?\d+\s*°$/.test(cleaned) || /^(ensolarado|nublado|chuvoso)$/i.test(cleaned)) {
        ignoredLines.push(cleaned);
        continue;
      }

      if (isNoiseLine(cleaned)) {
        ignoredLines.push(cleaned);
        continue;
      }

      const matched = matchRnCityName(cleaned);
      // If we haven't seen any "Bloco" header yet and this line doesn't match any RN city
      // and looks like a long sentence (> 35 chars), treat as conversational noise!
      if (matched.matchType === "unmatched" && cleaned.length > 35) {
        ignoredLines.push(cleaned);
        continue;
      }

      if (blocks.length > 0) {
        const current = blocks[blocks.length - 1];
        if (current.cities.length < 3) {
          current.cities.push(matched);
        } else {
          truncatedCount += 1;
        }
      } else {
        looseCities.push(matched);
      }
    }
  }

  // If no explicit "Bloco" headers were present, group loose cities into up to 4 blocks of 3
  let finalBlocks = blocks.filter((b) => b.cities.length > 0);
  if (finalBlocks.length === 0 && looseCities.length > 0) {
    const capped = looseCities.slice(0, 12);
    truncatedCount += Math.max(0, looseCities.length - 12);
    for (let i = 0; i < capped.length; i += 3) {
      const idx = Math.floor(i / 3) + 1;
      finalBlocks.push({
        blockNumber: idx,
        title: `Bloco ${idx}`,
        cities: capped.slice(i, i + 3),
      });
    }
  } else {
    finalBlocks = finalBlocks.slice(0, 4).map((b, idx) => ({
      ...b,
      blockNumber: idx + 1,
      title: `Bloco ${idx + 1}`,
    }));
  }

  let totalCities = 0;
  let adjustedCount = 0;
  let unmatchedCount = 0;

  for (const b of finalBlocks) {
    for (const c of b.cities) {
      totalCities += 1;
      if (c.adjusted) adjustedCount += 1;
      if (c.matchType === "unmatched") unmatchedCount += 1;
    }
  }

  return {
    blocks: finalBlocks,
    totalCities,
    adjustedCount,
    unmatchedCount,
    ignoredLines,
    truncatedCount,
  };
}

export function parsedBlocksToForecastBlocks(
  parsed: ParsedWhatsappBlock[]
): ForecastBlock[] {
  return parsed.map((b, bIdx) => ({
    blockNumber: bIdx + 1,
    title: b.title,
    cities: b.cities.map((c, cIdx): CityForecast => ({
      id: `b${bIdx + 1}-c${cIdx + 1}`,
      city: c.matchedName,
      normalizedKey: c.canonicalKey,
      climatempoId: c.climatempoId,
      max: null,
      min: null,
      panorama: null,
      source: "idle",
      hasFallback: false,
      chance: null,
      manha: null,
      tarde: null,
      summary: null,
      note: c.adjusted && c.adjustmentNote ? `WhatsApp: ${c.adjustmentNote}` : null,
      error: null,
      fetchedAt: null,
    })),
  }));
}

export const WHATSAPP_SAMPLE_MESSAGE = `[09:15, 25/12/2026] Produção: Bom dia! Seguem as cidades de amanhã:

*Bloco 1*
• Natal
• Mossoro
• Caico

*Bloco 2*
• Parnamirim
• Pau dos Ferros
• Currais Novos

*Bloco 3*
• Assu
• Sta Cruz
• Joao Camara

*Bloco 4*
• Apodi
• Nova Cruz
• Macau`;
