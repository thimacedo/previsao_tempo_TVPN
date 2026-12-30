import { matchRnCityName, type ParsedWhatsappCity } from "./whatsappParser";
import {
  DEFAULT_EDITORIAL_RULES,
  type CityForecast,
  type EditorialRulesConfig,
  type ForecastBlock,
  type Panorama,
} from "./types";

export interface ParsedJornalismoCity {
  id: string;
  rawLine: string;
  cityMatch: ParsedWhatsappCity;
  min: number;
  max: number;
  summary: string;
  panorama: Panorama;
  panoramaReason: string;
  warning: string | null;
}

export interface ParsedJornalismoBlock {
  blockNumber: number;
  title: string;
  cities: ParsedJornalismoCity[];
}

export interface JornalismoParseResult {
  blocks: ParsedJornalismoBlock[];
  totalCities: number;
  adjustedCount: number;
  unmatchedCount: number;
  warningCount: number;
  unparsedLines: string[];
  truncatedCount: number;
}

function stripWhatsappMetadataPrefix(line: string): string {
  let s = line.trim();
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

function stripNegatedWeather(text: string): string {
  return text
    .replace(/\b(?:mas\s+)?n[ãa]o\s+(?:há|ha)?\s*(?:previs[ãa]o\s+de\s+)?chov\w*/gi, " ")
    .replace(/\bsem\s+(?:possibilidade\s+de\s+|previs[ãa]o\s+de\s+)?chuv\w*/gi, " ")
    .replace(/\bsem\s+nuven\w*/gi, " ")
    .replace(/\btempo\s+firme\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractDaytimeText(summary: string): string {
  const sentences = summary
    .split(/(?<=[.!?])\s+|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const daytimeSentences = sentences.filter((sentence) => {
    const low = sentence.toLowerCase();
    // Ignore night-only sentences because TV panorama represents daytime conditions (manhã/tarde)
    if (
      /^(?:[àa]\s+noite|noite\b|de\s+noite|durante\s+a\s+noite|na\s+noite|madrugada\b)/i.test(
        low
      )
    ) {
      return false;
    }
    return true;
  });

  if (daytimeSentences.length > 0) {
    return daytimeSentences.join(" ");
  }
  return summary;
}

export function classifyPanoramaFromSummary(
  summary: string,
  rules: EditorialRulesConfig = DEFAULT_EDITORIAL_RULES
): { panorama: Panorama; reason: string } {
  const raw = summary.trim();
  if (!raw) {
    return { panorama: "Ensolarado", reason: "Sem descrição (padrão Ensolarado)" };
  }

  const daytimeRaw = extractDaytimeText(raw);
  const analysis = stripNegatedWeather(daytimeRaw).toLowerCase();

  // 1. Rain / showers / storms during daytime always map to Nublado
  if (
    rules.rainKeywords.some(
      (kw) => kw.trim().length > 0 && analysis.includes(kw.trim().toLowerCase())
    )
  ) {
    return { panorama: "Nublado", reason: "Chuva ou pancadas no período diurno" };
  }

  // 2. Explicit heavy cloudiness / overcast / fog during daytime -> Nublado
  const strongCloudyPatterns: Array<{ rx: RegExp; reason: string }> = [
    { rx: /\bmuitas\s+nuvens\b/i, reason: "Muitas nuvens durante o dia" },
    { rx: /\bmuita\s+nebulosidade\b/i, reason: "Muita nebulosidade" },
    { rx: /\bnebulosidade\b/i, reason: "Nebulosidade no período diurno" },
    { rx: /\baumento\s+de\s+nuvens\b/i, reason: "Aumento de nuvens" },
    { rx: /\bdiminui[çc][ãa]o\s+de\s+nuvens\b/i, reason: "Muitas nuvens / variação" },
    { rx: /\bc[ée]u\s+nublado\b/i, reason: "Períodos de céu nublado" },
    { rx: /\bnublad[oa]s?\b/i, reason: "Céu nublado" },
    { rx: /\bencobert[oa]s?\b/i, reason: "Céu encoberto" },
    { rx: /\b(?:neblina|nevoeiro)\b/i, reason: "Neblina ou nevoeiro" },
  ];

  for (const item of strongCloudyPatterns) {
    if (item.rx.test(analysis)) {
      return { panorama: "Nublado", reason: item.reason };
    }
  }

  // 3. Explicit solar phrases from editorial rules (e.g., "sol com algumas nuvens", "sol com poucas nuvens")
  const normalizedSolar = rules.solarPhrases
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const phrase of normalizedSolar) {
    if (phrase === "sol") continue;
    if (analysis.includes(phrase)) {
      return { panorama: "Ensolarado", reason: "Sol com poucas/algumas nuvens" };
    }
  }

  if (
    /\bsol\s+o\s+dia\s+todo\b/i.test(analysis) ||
    /\btempo\s+aberto\b/i.test(analysis) ||
    /\bc[ée]u\s+limpo\b/i.test(analysis) ||
    /\bc[ée]u\s+claro\b/i.test(analysis)
  ) {
    return { panorama: "Ensolarado", reason: "Sol / céu aberto" };
  }

  // 4. Remaining configured cloudy keywords
  if (
    rules.cloudyKeywords.some(
      (kw) => kw.trim().length > 0 && analysis.includes(kw.trim().toLowerCase())
    )
  ) {
    return { panorama: "Nublado", reason: "Nebulosidade pelas regras editoriais" };
  }

  // 5. General sun mention without rain/heavy clouds
  if (/\bsol\b/i.test(analysis)) {
    return { panorama: "Ensolarado", reason: "Predomínio de sol" };
  }

  return { panorama: "Nublado", reason: "Classificação padrão (conferir)" };
}

interface ExtractedCityForecastLine {
  cityRaw: string;
  min: number;
  max: number;
  summary: string;
}

function parseForecastCityLine(rawLine: string): ExtractedCityForecastLine | null {
  // Remove leading bullets/markdown while keeping inner content intact
  const cleaned = rawLine
    .replace(/^[\s*_~•·▪▸►➤➔✔✅📍🗺️🔹🔸▪️▫️\-–—]+/, "")
    .replace(/^\d+\s*[.)\-–—]\s*/, "")
    .replace(/[*_~]+/g, "")
    .trim();

  if (!cleaned) return null;

  // Split city name from forecast body on first ":" (or " - " / " – " / " — " if no colon)
  let cityRaw = "";
  let body = "";
  const colonIdx = cleaned.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 60) {
    cityRaw = cleaned.slice(0, colonIdx).trim();
    body = cleaned.slice(colonIdx + 1).trim();
  } else {
    const dashMatch = cleaned.match(/^([^–—-]+?)\s+[–—-]\s+(.+)$/);
    if (!dashMatch) return null;
    cityRaw = dashMatch[1].trim();
    body = dashMatch[2].trim();
  }

  if (!cityRaw || !body) return null;

  // Pattern A: "mínima de 27°C e máxima de 32°C" (or "mín 27° / máx 32°")
  const minThenMax = body.match(
    /m[íi]n(?:ima)?\.?\s*(?:de\s*)?(-?\d{1,2})\s*(?:°\s*c?|º\s*c?|graus?)?\s*(?:e|,|\/|-|a)\s*m[áa]x(?:ima)?\.?\s*(?:de\s*)?(-?\d{1,2})\s*(?:°\s*c?|º\s*c?|graus?)?(?:[.,;:\s-]+)?(.*)$/i
  );

  // Pattern B: "máxima de 32°C e mínima de 27°C"
  const maxThenMin = !minThenMax
    ? body.match(
        /m[áa]x(?:ima)?\.?\s*(?:de\s*)?(-?\d{1,2})\s*(?:°\s*c?|º\s*c?|graus?)?\s*(?:e|,|\/|-|a)\s*m[íi]n(?:ima)?\.?\s*(?:de\s*)?(-?\d{1,2})\s*(?:°\s*c?|º\s*c?|graus?)?(?:[.,;:\s-]+)?(.*)$/i
      )
    : null;

  // Pattern C: "27°C a 32°C" or "27° / 32°"
  const rangeOnly =
    !minThenMax && !maxThenMin
      ? body.match(
          /(-?\d{1,2})\s*(?:°\s*c?|º\s*c?)\s*(?:a|\/|-|–|e)\s*(-?\d{1,2})\s*(?:°\s*c?|º\s*c?)(?:[.,;:\s-]+)?(.*)$/i
        )
      : null;

  let min: number;
  let max: number;
  let summary: string;

  if (minThenMax) {
    min = Number.parseInt(minThenMax[1], 10);
    max = Number.parseInt(minThenMax[2], 10);
    summary = (minThenMax[3] ?? "").trim();
  } else if (maxThenMin) {
    max = Number.parseInt(maxThenMin[1], 10);
    min = Number.parseInt(maxThenMin[2], 10);
    summary = (maxThenMin[3] ?? "").trim();
  } else if (rangeOnly) {
    const a = Number.parseInt(rangeOnly[1], 10);
    const b = Number.parseInt(rangeOnly[2], 10);
    min = Math.min(a, b);
    max = Math.max(a, b);
    summary = (rangeOnly[3] ?? "").trim();
  } else {
    return null;
  }

  if (!Number.isInteger(min) || !Number.isInteger(max)) return null;

  return { cityRaw, min, max, summary };
}

export function parseJornalismoForecastMessage(
  rawMessage: string,
  rules: EditorialRulesConfig = DEFAULT_EDITORIAL_RULES
): JornalismoParseResult {
  const safeInput = rawMessage.slice(0, 16000);
  const rawLines = safeInput.replace(/\r\n/g, "\n").split("\n");

  const blocks: ParsedJornalismoBlock[] = [];
  const looseCities: ParsedJornalismoCity[] = [];
  const unparsedLines: string[] = [];
  let truncatedCount = 0;

  const headerRegex =
    /^[\s*_~📍🔹🔸▪•\-–—]*(?:previs[ãa]o|bloco)\s*0?([1-9])(?:\s*[:\-–—.]\s*(.*))?[\s*_~]*$/i;

  const createCityRecord = (
    extracted: ExtractedCityForecastLine,
    originalLine: string,
    blockIdx: number,
    cityIdx: number
  ): ParsedJornalismoCity => {
    const cityMatch = matchRnCityName(extracted.cityRaw);
    const { panorama, reason } = classifyPanoramaFromSummary(extracted.summary, rules);

    let warning: string | null = null;
    if (extracted.min > extracted.max) {
      warning = `Mínima (${extracted.min}°) maior que máxima (${extracted.max}°)`;
    } else if (
      extracted.min < rules.minValidTemp ||
      extracted.max > rules.maxValidTemp
    ) {
      warning = `Temperatura fora da faixa (${rules.minValidTemp}° a ${rules.maxValidTemp}°)`;
    } else if (cityMatch.matchType === "unmatched") {
      warning = "Cidade não localizada no cache RN (verifique grafia)";
    }

    return {
      id: `b${blockIdx + 1}-c${cityIdx + 1}`,
      rawLine: originalLine.trim(),
      cityMatch,
      min: extracted.min,
      max: extracted.max,
      summary: extracted.summary,
      panorama,
      panoramaReason: reason,
      warning,
    };
  };

  for (const originalLine of rawLines) {
    const stripped = stripWhatsappMetadataPrefix(originalLine);
    if (!stripped) continue;

    const cleanForHeader = stripped.replace(/[`*_~]+/g, "").trim();
    const headerMatch = cleanForHeader.match(headerRegex);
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
        const inlineCity = parseForecastCityLine(inlineRemainder);
        const current = blocks[blocks.length - 1];
        if (inlineCity && current) {
          if (current.cities.length < 3) {
            current.cities.push(
              createCityRecord(
                inlineCity,
                originalLine,
                blocks.length - 1,
                current.cities.length
              )
            );
          } else {
            truncatedCount += 1;
          }
        }
      }
      continue;
    }

    const extracted = parseForecastCityLine(stripped);
    if (!extracted) {
      // Ignore short WhatsApp greetings/headers; keep lines that look like failed city rows
      if (stripped.length > 3 && /\d/.test(stripped)) {
        unparsedLines.push(stripped);
      }
      continue;
    }

    if (blocks.length > 0) {
      const current = blocks[blocks.length - 1];
      if (current.cities.length < 3) {
        current.cities.push(
          createCityRecord(extracted, originalLine, blocks.length - 1, current.cities.length)
        );
      } else {
        truncatedCount += 1;
      }
    } else {
      looseCities.push(
        createCityRecord(
          extracted,
          originalLine,
          Math.floor(looseCities.length / 3),
          looseCities.length % 3
        )
      );
    }
  }

  let finalBlocks = blocks.filter((b) => b.cities.length > 0);
  if (finalBlocks.length === 0 && looseCities.length > 0) {
    const capped = looseCities.slice(0, 12);
    truncatedCount += Math.max(0, looseCities.length - 12);
    for (let i = 0; i < capped.length; i += 3) {
      const bIdx = Math.floor(i / 3);
      finalBlocks.push({
        blockNumber: bIdx + 1,
        title: `Bloco ${bIdx + 1}`,
        cities: capped.slice(i, i + 3).map((c, cIdx) => ({
          ...c,
          id: `b${bIdx + 1}-c${cIdx + 1}`,
        })),
      });
    }
  } else {
    finalBlocks = finalBlocks.slice(0, 4).map((b, bIdx) => ({
      blockNumber: bIdx + 1,
      title: `Bloco ${bIdx + 1}`,
      cities: b.cities.map((c, cIdx) => ({
        ...c,
        id: `b${bIdx + 1}-c${cIdx + 1}`,
      })),
    }));
  }

  let totalCities = 0;
  let adjustedCount = 0;
  let unmatchedCount = 0;
  let warningCount = 0;

  for (const b of finalBlocks) {
    for (const c of b.cities) {
      totalCities += 1;
      if (c.cityMatch.adjusted) adjustedCount += 1;
      if (c.cityMatch.matchType === "unmatched") unmatchedCount += 1;
      if (c.warning) warningCount += 1;
    }
  }

  return {
    blocks: finalBlocks,
    totalCities,
    adjustedCount,
    unmatchedCount,
    warningCount,
    unparsedLines,
    truncatedCount,
  };
}

export function convertedBlocksToForecastBlocks(
  parsedBlocks: ParsedJornalismoBlock[],
  panoramaOverrides: Record<string, Panorama> = {}
): ForecastBlock[] {
  const nowIso = new Date().toISOString();
  return parsedBlocks.map((b, bIdx) => ({
    blockNumber: bIdx + 1,
    title: `Bloco ${bIdx + 1}`,
    cities: b.cities.map((c, cIdx): CityForecast => {
      const id = `b${bIdx + 1}-c${cIdx + 1}`;
      const chosenPanorama = panoramaOverrides[id] ?? c.panorama;
      return {
        id,
        city: c.cityMatch.matchedName,
        normalizedKey: c.cityMatch.canonicalKey,
        climatempoId: c.cityMatch.climatempoId,
        max: c.max,
        min: c.min,
        panorama: chosenPanorama,
        source: "manual",
        hasFallback: false,
        chance: null,
        manha: null,
        tarde: null,
        summary: c.summary || null,
        note: c.cityMatch.adjusted && c.cityMatch.adjustmentNote
          ? `Jornalismo (${c.cityMatch.adjustmentNote})`
          : "Convertido do texto do jornalismo",
        error: null,
        fetchedAt: nowIso,
      };
    }),
  }));
}

export const JORNALISMO_SAMPLE_MESSAGE = `PREVISÃO 1
- Natal: mínima de 27°C e máxima de 32°C. Sol com chuva pela manhã e diminuição de nuvens à tarde. À noite, muita nebulosidade.
- Pau dos Ferros: mínima de 26°C e máxima de 39°C. Sol e muitas nuvens à tarde. À noite, o céu continua com muita nebulosidade, mas não chove.
- Parelhas: mínima de 26°C e máxima de 39°C. Sol e muitas nuvens à tarde. À noite, o céu continua com muita nebulosidade, mas não chove.
PREVISÃO 2
- Campo Redondo: mínima de 23°C e máxima de 34°C. Sol com muitas nuvens durante o dia e períodos de céu nublado. À noite, muitas nuvens.
- Carnaubais: mínima de 26°C e máxima de 37°C. Sol com muitas nuvens durante o dia e períodos de céu nublado. À noite, muitas nuvens.
- Maxaranguape: mínima de 27°C e máxima de 31°C. Sol com algumas nuvens e chuva passageira. À noite, muitas nuvens, mas o tempo fica firme.
PREVISÃO 3
- Mossoró: mínima de 26°C e máxima de 37°C. Sol com muitas nuvens e pancadas de chuva à tarde. À noite, muitas nuvens, sem chuva.
- Jucurutu: mínima de 26°C e máxima de 39°C. Sol com muitas nuvens durante o dia e períodos de céu nublado. À noite, muitas nuvens.
- Bom Jesus: mínima de 25°C e máxima de 34°C. Sol com pancadas de chuva pela manhã e muitas nuvens à tarde. À noite, o tempo fica firme.
PREVISÃO 4
- Parnamirim: mínima de 25°C e máxima de 32°C. Sol com pancadas de chuva pela manhã e muitas nuvens à tarde. À noite, o tempo fica firme.
- Alto do Rodrigues: mínima de 26°C e máxima de 37°C. Sol com muitas nuvens durante o dia e períodos de céu nublado. À noite, muitas nuvens.
- Serra de São Bento: mínima de 24°C e máxima de 34°C. Sol com muitas nuvens durante o dia e períodos de céu nublado. À noite, muitas nuvens.`;
