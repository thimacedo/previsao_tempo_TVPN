import crypto from "crypto";
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { CLIMATEMPO_RN_IDS } from "../src/shared/rnCities.ts";
import {
  BRIDGE_SCHEMA_VERSION,
  DEFAULT_TRACK_CONFIG,
  computeBulletinStats,
  formatCityCardName,
  formatCombinedTemperatures,
  formatJornalismoText,
  formatPrevisaoTxt,
  generateResolveLuaScript,
  resolveCanonicalCityKey,
  sanitizeEditorialRules,
  sanitizeTrackConfig,
  type CityForecast,
  type ForecastBlock,
  type Panorama,
  type PublishedBulletin,
  type ResolveScriptMode,
  type ResolveTrackConfig,
} from "../src/shared/types.ts";
import {
  fetchCityTomorrowForecast,
  getTomorrowFortaleza,
} from "./weatherEngine.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), "temporn-data")
  : path.resolve(__dirname, "..", ".data");
const SNAPSHOT_FILE = path.resolve(DATA_DIR, "published_bulletin.json");

let publishedBulletin: PublishedBulletin | null = null;

function computePublicationHash(
  targetDateIso: string,
  blocks: ForecastBlock[],
  trackConfig: ResolveTrackConfig
): string {
  const canonical = {
    schemaVersion: BRIDGE_SCHEMA_VERSION,
    targetDate: targetDateIso,
    trackConfig,
    blocks: blocks.map((b) => ({
      blockNumber: b.blockNumber,
      title: b.title,
      cities: b.cities.map((c) => ({
        city: c.city,
        max: c.max,
        min: c.min,
        panorama: c.panorama,
        hasFallback: c.hasFallback,
      })),
    })),
  };
  return crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function createPublicationId(targetDateIso: string, contentHash: string, nowIso: string): string {
  const datePart = targetDateIso.replace(/-/g, "");
  const timePart = nowIso.slice(11, 19).replace(/:/g, "");
  return `pub_${datePart}_${timePart}_${contentHash.slice(0, 8)}`;
}

function loadSavedBulletin(): void {
  try {
    if (fs.existsSync(SNAPSHOT_FILE)) {
      const raw = fs.readFileSync(SNAPSHOT_FILE, "utf-8");
      const parsed = JSON.parse(raw) as Partial<PublishedBulletin>;
      if (parsed && Array.isArray(parsed.blocks) && typeof parsed.txt === "string") {
        const cleanTrackConfig = sanitizeTrackConfig(parsed.trackConfig);
        const targetDateIso = String(parsed.targetDate ?? "");
        const contentHash =
          typeof parsed.contentHash === "string" && parsed.contentHash.length > 0
            ? parsed.contentHash
            : computePublicationHash(targetDateIso, parsed.blocks, cleanTrackConfig);
        const publishedAt =
          typeof parsed.publishedAt === "string" && parsed.publishedAt.length > 0
            ? parsed.publishedAt
            : new Date().toISOString();
        const publicationId =
          typeof parsed.publicationId === "string" && parsed.publicationId.length > 0
            ? parsed.publicationId
            : createPublicationId(targetDateIso || "00000000", contentHash, publishedAt);

        publishedBulletin = {
          schemaVersion: BRIDGE_SCHEMA_VERSION,
          publicationId,
          contentHash,
          targetDate: targetDateIso,
          targetDateLabel: String(parsed.targetDateLabel ?? targetDateIso),
          timezone: "America/Fortaleza",
          publishedAt,
          generatedAt: String(parsed.generatedAt ?? publishedAt),
          panoramas: ["Ensolarado", "Nublado"],
          blocks: parsed.blocks,
          trackConfig: cleanTrackConfig,
          stats: parsed.stats ?? computeBulletinStats(parsed.blocks),
          txt: parsed.txt,
        };
      }
    }
  } catch {
    publishedBulletin = null;
  }
}

function saveBulletinSnapshot(bulletin: PublishedBulletin): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(bulletin, null, 2), "utf-8");
  } catch {
    // Non-fatal in read-only environments; memory state stays authoritative
  }
}

function getPublicBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes("MY_APP_URL")) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall back to request host
    }
  }
  const forwardedProto = req.header("x-forwarded-proto");
  const rawProto = forwardedProto
    ? forwardedProto.split(",")[0].trim().toLowerCase()
    : req.protocol;
  const proto = rawProto === "https" ? "https" : "http";
  const rawHost = (req.header("x-forwarded-host") || req.get("host") || "localhost:3000")
    .split(",")[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)
    ? rawHost
    : "localhost:3000";
  return `${proto}://${safeHost}`;
}

// Track config sanitization is shared via src/shared/types.ts (sanitizeTrackConfig)

function sanitizePublishedBlocks(raw: unknown): ForecastBlock[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 4) return null;

  const blocks: ForecastBlock[] = [];
  for (let bIdx = 0; bIdx < raw.length; bIdx++) {
    const b = raw[bIdx] as Partial<ForecastBlock>;
    if (!b || !Array.isArray(b.cities) || b.cities.length === 0 || b.cities.length > 3) {
      return null;
    }
    const title =
      typeof b.title === "string" && b.title.trim().length > 0
        ? b.title.trim().slice(0, 40)
        : `Bloco ${bIdx + 1}`;

    const cities: CityForecast[] = [];
    for (let cIdx = 0; cIdx < b.cities.length; cIdx++) {
      const c = b.cities[cIdx] as Partial<CityForecast>;
      if (!c || typeof c.city !== "string" || c.city.trim().length === 0) {
        return null;
      }
      const cleanCity = c.city.trim().slice(0, 80);
      const canonical = resolveCanonicalCityKey(cleanCity);
      const max =
        typeof c.max === "number" && Number.isInteger(c.max) && c.max >= -20 && c.max <= 65
          ? c.max
          : null;
      const min =
        typeof c.min === "number" && Number.isInteger(c.min) && c.min >= -20 && c.min <= 65
          ? c.min
          : null;
      const panorama: Panorama | null =
        c.panorama === "Ensolarado" || c.panorama === "Nublado" ? c.panorama : null;
      const validSources = ["idle", "loading", "climatempo", "open-meteo", "manual", "error"];
      const source =
        typeof c.source === "string" && validSources.includes(c.source)
          ? (c.source as CityForecast["source"])
          : "idle";

      cities.push({
        id:
          typeof c.id === "string" && c.id.trim().length > 0
            ? c.id.trim().slice(0, 40)
            : `b${bIdx + 1}-c${cIdx + 1}`,
        city: cleanCity,
        normalizedKey: canonical,
        climatempoId: CLIMATEMPO_RN_IDS[canonical] ?? null,
        max,
        min,
        panorama,
        source,
        hasFallback: Boolean(c.hasFallback),
        chance:
          typeof c.chance === "number" && Number.isFinite(c.chance)
            ? Math.max(0, Math.min(100, Math.round(c.chance)))
            : null,
        manha: typeof c.manha === "string" ? c.manha.slice(0, 120) : null,
        tarde: typeof c.tarde === "string" ? c.tarde.slice(0, 120) : null,
        summary: typeof c.summary === "string" ? c.summary.slice(0, 320) : null,
        note: typeof c.note === "string" ? c.note.slice(0, 200) : null,
        error: typeof c.error === "string" ? c.error.slice(0, 240) : null,
        fetchedAt: typeof c.fetchedAt === "string" ? c.fetchedAt.slice(0, 40) : null,
      });
    }

    blocks.push({
      blockNumber: bIdx + 1,
      title,
      cities,
    });
  }

  return blocks;
}

export function createApiApp(): express.Express {
  loadSavedBulletin();

  const app = express();
  app.set("trust proxy", true);
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === "object") {
      (req as express.Request & { _body?: boolean })._body = true;
    }
    next();
  });
  app.use(express.json({ limit: "64kb" }));

  // Metadata & current published snapshot for UI hydration
  app.get("/api/meta", (req, res) => {
    const targetDate = getTomorrowFortaleza();
    const baseUrl = getPublicBaseUrl(req);
    res.json({
      targetDate,
      cachedCitiesCount: Object.keys(CLIMATEMPO_RN_IDS).length,
      endpoints: {
        baseUrl,
        json: `${baseUrl}/api/bridge/latest.json`,
        txt: `${baseUrl}/api/bridge/latest.txt`,
        lua: `${baseUrl}/api/bridge/script.lua`,
      },
      published: publishedBulletin,
    });
  });

  // Stream live forecast collection city-by-city as NDJSON
  app.post("/api/forecast/stream", async (req, res) => {
    const rawBlocks = req.body?.blocks;
    if (!Array.isArray(rawBlocks) || rawBlocks.length === 0 || rawBlocks.length > 4) {
      res.status(400).json({ error: "Envie entre 1 e 4 blocos válidos." });
      return;
    }

    const requestSlots: Array<{ blockIndex: number; cityIndex: number; id: string; city: string }> =
      [];

    for (let bIdx = 0; bIdx < rawBlocks.length; bIdx++) {
      const b = rawBlocks[bIdx];
      if (!b || !Array.isArray(b.cities) || b.cities.length === 0 || b.cities.length > 3) {
        res.status(400).json({ error: `Bloco ${bIdx + 1} deve conter entre 1 e 3 cidades.` });
        return;
      }
      for (let cIdx = 0; cIdx < b.cities.length; cIdx++) {
        const item = b.cities[cIdx];
        const cityName = typeof item?.city === "string" ? item.city.trim() : "";
        if (!cityName || cityName.length > 80) {
          res.status(400).json({ error: "Nome de cidade inválido no lote." });
          return;
        }
        requestSlots.push({
          blockIndex: bIdx,
          cityIndex: cIdx,
          id: typeof item?.id === "string" ? item.id.slice(0, 40) : `b${bIdx + 1}-c${cIdx + 1}`,
          city: cityName,
        });
      }
    }

    const targetDate = getTomorrowFortaleza();
    const rules = sanitizeEditorialRules(req.body?.rules);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    let aborted = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        aborted = true;
      }
    });

    writeEvent({ type: "start", targetDate, total: requestSlots.length });

    let completed = 0;
    for (const slot of requestSlots) {
      if (aborted) break;
      writeEvent({
        type: "city_start",
        blockIndex: slot.blockIndex,
        cityIndex: slot.cityIndex,
        city: slot.city,
        completed,
        total: requestSlots.length,
      });

      const result = await fetchCityTomorrowForecast(slot.id, slot.city, targetDate, {
        rules,
      });
      completed += 1;

      if (aborted) break;
      writeEvent({
        type: "city_result",
        blockIndex: slot.blockIndex,
        cityIndex: slot.cityIndex,
        result,
        completed,
        total: requestSlots.length,
      });
    }

    if (!res.writableEnded) {
      writeEvent({ type: "done", targetDate, completed, total: requestSlots.length });
      res.end();
    }
  });

  // Single city query (used for individual refresh or 2nd-pass Climatempo recovery)
  app.post("/api/forecast/city", async (req, res) => {
    const cityName = typeof req.body?.city === "string" ? req.body.city.trim() : "";
    const id = typeof req.body?.id === "string" ? req.body.id.slice(0, 40) : "single";
    const climatempoOnly = Boolean(req.body?.climatempoOnly);
    const rules = sanitizeEditorialRules(req.body?.rules);

    if (!cityName || cityName.length > 80) {
      res.status(400).json({ error: "Informe um nome de cidade válido." });
      return;
    }

    const targetDate = getTomorrowFortaleza();
    const result = await fetchCityTomorrowForecast(id, cityName, targetDate, {
      climatempoOnly,
      rules,
    });
    res.json({ targetDate, result });
  });

  // Publish verified editorial bulletin to the live DaVinci Resolve 21 bridge endpoints
  app.post("/api/bridge/publish", (req, res) => {
    const blocks = sanitizePublishedBlocks(req.body?.blocks);
    if (!blocks) {
      res.status(400).json({ error: "Estrutura de blocos inválida para publicação." });
      return;
    }

    const trackConfig = sanitizeTrackConfig(req.body?.trackConfig);
    const targetDate = getTomorrowFortaleza();
    const forceRepublish = Boolean(req.body?.force);
    const contentHash = computePublicationHash(targetDate.iso, blocks, trackConfig);
    const baseUrl = getPublicBaseUrl(req);
    const endpoints = {
      baseUrl,
      json: `${baseUrl}/api/bridge/latest.json`,
      txt: `${baseUrl}/api/bridge/latest.txt`,
      lua: `${baseUrl}/api/bridge/script.lua`,
    };

    // Duplicate publication guard: avoid creating redundant publicationIds when content is unchanged
    if (
      !forceRepublish &&
      publishedBulletin &&
      publishedBulletin.contentHash === contentHash
    ) {
      res.json({
        ok: true,
        duplicate: true,
        message: "Conteúdo idêntico ao já publicado. publicationId atual preservado.",
        published: publishedBulletin,
        endpoints,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const publicationId = createPublicationId(targetDate.iso, contentHash, nowIso);
    const txt = formatPrevisaoTxt(blocks);
    const stats = computeBulletinStats(blocks);

    publishedBulletin = {
      schemaVersion: BRIDGE_SCHEMA_VERSION,
      publicationId,
      contentHash,
      targetDate: targetDate.iso,
      targetDateLabel: targetDate.label,
      timezone: "America/Fortaleza",
      publishedAt: nowIso,
      generatedAt: nowIso,
      panoramas: ["Ensolarado", "Nublado"],
      blocks,
      trackConfig,
      stats,
      txt,
    };

    saveBulletinSnapshot(publishedBulletin);

    res.json({
      ok: true,
      duplicate: false,
      published: publishedBulletin,
      endpoints,
    });
  });

  // Public read-only DaVinci Resolve 21 bridge endpoint: JSON (primary source for Lua script)
  app.get("/api/bridge/latest.json", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    if (!publishedBulletin) {
      res.status(404).json({
        error: "Nenhum boletim publicado ainda na bridge.",
        hint: "Consulte o Climatempo na interface web e clique em Publicar na Bridge.",
      });
      return;
    }

    res.json({
      schemaVersion: publishedBulletin.schemaVersion || BRIDGE_SCHEMA_VERSION,
      publicationId: publishedBulletin.publicationId,
      contentHash: publishedBulletin.contentHash,
      targetDate: publishedBulletin.targetDate,
      targetDateLabel: publishedBulletin.targetDateLabel,
      timezone: publishedBulletin.timezone,
      publishedAt: publishedBulletin.publishedAt,
      panoramas: publishedBulletin.panoramas,
      stats: publishedBulletin.stats,
      resolveTrackConfig: publishedBulletin.trackConfig,
      blocks: publishedBulletin.blocks.map((block) => ({
        blockNumber: block.blockNumber,
        marker:
          publishedBulletin!.trackConfig.blockMarkers[block.blockNumber - 1] ??
          `BLOCO${block.blockNumber}`,
        title: block.title,
        cities: block.cities.map((c, idx) => ({
          slot: idx + 1,
          city: c.city,
          cardName: formatCityCardName(
            c.city,
            publishedBulletin!.trackConfig.maxCityNameChars
          ),
          displayName: c.city + (c.hasFallback ? " *" : ""),
          max: c.max,
          min: c.min,
          maxLabel: c.max !== null ? `${c.max}°` : "--°",
          minLabel: c.min !== null ? `${c.min}°` : "--°",
          temperaturesLabel: formatCombinedTemperatures(c.max, c.min),
          panorama: c.panorama,
          summary: c.summary,
          source: c.source,
          hasFallback: c.hasFallback,
          error: c.error,
        })),
      })),
    });
  });

  // Public read-only DaVinci Resolve bridge endpoint: exact previsao.txt format
  app.get("/api/bridge/latest.txt", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");

    if (!publishedBulletin) {
      res
        .status(404)
        .send("ERRO - Nenhum boletim publicado ainda na bridge. Publique pela interface web.\n");
      return;
    }

    res.send(publishedBulletin.txt);
  });

  // Public read-only editorial script endpoint for newsroom/teleprompter
  app.get("/api/bridge/jornalismo.txt", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");

    if (!publishedBulletin) {
      res
        .status(404)
        .send("ERRO - Nenhum boletim publicado ainda. Publique pela interface web.\n");
      return;
    }

    res.send(`${formatJornalismoText(publishedBulletin.blocks)}\n`);
  });

  // Ready-to-run DaVinci Resolve 21 Lua bridge script (Windows / macOS)
  app.get("/api/bridge/script.lua", (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");

    if (req.query.download === "1") {
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="tempo_rn_bridge_resolve21.lua"'
      );
    }

    const rawMode = typeof req.query.mode === "string" ? req.query.mode.toLowerCase() : "";
    let mode: ResolveScriptMode = "simulacao";
    if (rawMode === "diagnostico" || rawMode === "simulacao" || rawMode === "aplicar") {
      mode = rawMode;
    } else if (req.query.dryRun === "0") {
      mode = "aplicar";
    }

    const allowDuplicatePublication = req.query.allowDuplicate === "1";
    const baseUrl = getPublicBaseUrl(req);
    const trackConfig = publishedBulletin?.trackConfig ?? DEFAULT_TRACK_CONFIG;
    const script = generateResolveLuaScript({
      endpointBaseUrl: baseUrl,
      trackConfig,
      mode,
      allowDuplicatePublication,
    });

    res.send(script);
  });

  // Return clean JSON 404 for unknown /api/* routes
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint de API não encontrado." });
  });

  return app;
}
