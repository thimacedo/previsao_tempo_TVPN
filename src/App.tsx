import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { MessageSquareText, RefreshCw, X } from "lucide-react";
import { BlockCard } from "./components/BlockCard";
import { BridgeLuaView } from "./components/BridgeLuaView";
import { ConverterView } from "./components/ConverterView";
import { EditorialRulesView } from "./components/EditorialRulesView";
import { EditorialSidebar } from "./components/EditorialSidebar";
import { JornalismoView } from "./components/JornalismoView";
import { MemoriaView } from "./components/MemoriaView";
import { ResolveTracksView } from "./components/ResolveTracksView";
import { WhatsappImporter } from "./components/WhatsappImporter";
import { auth, signInWithGoogle, signOutGoogle } from "./lib/firebase";
import {
  fetchCityOpenMeteoClient,
  getTomorrowFortalezaClient,
} from "./lib/clientWeatherFallback";
import {
  buildSearchRunPayload,
  createCloudSearchRun,
  deleteCloudSearchRun,
  fetchCloudEditorialRules,
  fetchCloudSearchRuns,
  loadLocalEditorialRules,
  loadLocalSearchRuns,
  saveCloudEditorialRules,
  saveLocalEditorialRules,
  saveLocalSearchRuns,
} from "./lib/firestoreStore";
import { CLIMATEMPO_RN_IDS } from "./shared/rnCities";
import {
  DEFAULT_BLOCKS_SPEC,
  DEFAULT_EDITORIAL_RULES,
  DEFAULT_TRACK_CONFIG,
  areRulesEqual,
  computeBulletinStats,
  formatPrevisaoTxt,
  resolveCanonicalCityKey,
  sanitizeEditorialRules,
  sanitizeTrackConfig,
  type CityForecast,
  type EditorialRulesConfig,
  type ForecastBlock,
  type Panorama,
  type PublishedBulletin,
  type ResolveTrackConfig,
  type SearchRunRecord,
} from "./shared/types";

type ActiveTab = "boletim" | "converter" | "jornalismo" | "memoria" | "resolve" | "regras";
type ResolveSubTab = "bridge" | "trilhas";

const STORAGE_BLOCKS_KEY = "temporn_blocks_v1";
const STORAGE_TRACKS_KEY = "temporn_tracks_v2";

function createDefaultBlocks(): ForecastBlock[] {
  return DEFAULT_BLOCKS_SPEC.map((spec, bIdx) => ({
    blockNumber: bIdx + 1,
    title: spec.title,
    cities: spec.cities.map((cityName, cIdx): CityForecast => {
      const canonical = resolveCanonicalCityKey(cityName);
      return {
        id: `b${bIdx + 1}-c${cIdx + 1}`,
        city: cityName,
        normalizedKey: canonical,
        climatempoId: CLIMATEMPO_RN_IDS[canonical] ?? null,
        max: null,
        min: null,
        panorama: null,
        source: "idle",
        hasFallback: false,
        chance: null,
        manha: null,
        tarde: null,
        summary: null,
        note: null,
        error: null,
        fetchedAt: null,
      };
    }),
  }));
}

function loadSavedBlockCities(): ForecastBlock[] {
  try {
    const raw = localStorage.getItem(STORAGE_BLOCKS_KEY);
    if (!raw) return createDefaultBlocks();
    const parsed = JSON.parse(raw) as Array<{ title: string; cities: string[] }>;
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 4) {
      return createDefaultBlocks();
    }
    return parsed.map((spec, bIdx) => ({
      blockNumber: bIdx + 1,
      title: spec.title || `Bloco ${bIdx + 1}`,
      cities: (spec.cities || []).slice(0, 3).map((cityName, cIdx): CityForecast => {
        const fallbackName =
          DEFAULT_BLOCKS_SPEC[bIdx]?.cities[cIdx] ?? DEFAULT_BLOCKS_SPEC[0].cities[0];
        const clean = String(cityName || "").trim() || fallbackName;
        const canonical = resolveCanonicalCityKey(clean);
        return {
          id: `b${bIdx + 1}-c${cIdx + 1}`,
          city: clean,
          normalizedKey: canonical,
          climatempoId: CLIMATEMPO_RN_IDS[canonical] ?? null,
          max: null,
          min: null,
          panorama: null,
          source: "idle",
          hasFallback: false,
          chance: null,
          manha: null,
          tarde: null,
          summary: null,
          note: null,
          error: null,
          fetchedAt: null,
        };
      }),
    }));
  } catch {
    return createDefaultBlocks();
  }
}

function loadSavedTrackConfig(): ResolveTrackConfig {
  try {
    const raw = localStorage.getItem(STORAGE_TRACKS_KEY);
    if (!raw) return sanitizeTrackConfig(DEFAULT_TRACK_CONFIG);
    return sanitizeTrackConfig(JSON.parse(raw));
  } catch {
    return sanitizeTrackConfig(DEFAULT_TRACK_CONFIG);
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("boletim");
  const [resolveSubTab, setResolveSubTab] = useState<ResolveSubTab>("bridge");
  const [blocks, setBlocks] = useState<ForecastBlock[]>(loadSavedBlockCities);
  const [trackConfig, setTrackConfig] = useState<ResolveTrackConfig>(loadSavedTrackConfig);
  const [editorialRules, setEditorialRules] = useState<EditorialRulesConfig>(loadLocalEditorialRules);
  const [searchRuns, setSearchRuns] = useState<SearchRunRecord[]>(loadLocalSearchRuns);
  const [user, setUser] = useState<User | null>(null);
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [isSavingRules, setIsSavingRules] = useState(false);
  const [targetDate, setTargetDate] = useState(getTomorrowFortalezaClient);
  const [cachedCitiesCount, setCachedCitiesCount] = useState(
    Object.keys(CLIMATEMPO_RN_IDS).length
  );
  const [endpoints, setEndpoints] = useState(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    return {
      baseUrl: origin,
      json: `${origin}/api/bridge/latest.json`,
      txt: `${origin}/api/bridge/latest.txt`,
      lua: `${origin}/api/bridge/script.lua`,
    };
  });
  const [published, setPublished] = useState<PublishedBulletin | null>(null);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);

  const [isFetching, setIsFetching] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [fetchProgress, setFetchProgress] = useState<{
    completed: number;
    total: number;
    currentCity: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showWhatsappImporter, setShowWhatsappImporter] = useState(true);

  const abortRef = useRef<AbortController | null>(null);
  const userRef = useRef<User | null>(null);
  const targetDateRef = useRef(targetDate);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    targetDateRef.current = targetDate;
  }, [targetDate]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Listen to Firebase Auth state and hydrate cloud search memory & rules
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser && nextUser.emailVerified) {
        setIsLoadingCloud(true);
        try {
          const [cloudRuns, cloudRules] = await Promise.all([
            fetchCloudSearchRuns(nextUser.uid),
            fetchCloudEditorialRules(nextUser.uid),
          ]);
          const localRuns = loadLocalSearchRuns().filter((r) => r.storage === "local");
          const merged = [...cloudRuns, ...localRuns].sort((a, b) =>
            b.createdAtIso.localeCompare(a.createdAtIso)
          );
          setSearchRuns(merged);
          if (cloudRules) {
            setEditorialRules(cloudRules);
            saveLocalEditorialRules(cloudRules);
          }
        } catch {
          setSearchRuns(loadLocalSearchRuns());
        } finally {
          setIsLoadingCloud(false);
        }
      } else {
        setSearchRuns(loadLocalSearchRuns());
        setEditorialRules(loadLocalEditorialRules());
      }
    });
    return () => unsubscribe();
  }, []);

  // Hydrate server metadata & any previously published bulletin for today's tomorrow
  useEffect(() => {
    let active = true;
    fetch("/api/meta")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.targetDate) setTargetDate(data.targetDate);
        if (typeof data.cachedCitiesCount === "number") {
          setCachedCitiesCount(data.cachedCitiesCount);
        }
        if (data.endpoints) {
          setEndpoints(data.endpoints);
        }
        if (data.published) {
          setPublished(data.published);
          // Restore published forecast if it matches tomorrow's target date
          if (
            data.targetDate &&
            data.published.targetDate === data.targetDate.iso &&
            Array.isArray(data.published.blocks) &&
            data.published.blocks.length >= 1 &&
            data.published.blocks.length <= 4
          ) {
            setBlocks(data.published.blocks);
            if (data.published.trackConfig) {
              setTrackConfig(sanitizeTrackConfig(data.published.trackConfig));
            }
            setHasUnpublishedChanges(false);
            setShowWhatsappImporter(false);
          }
        }
      })
      .catch(() => {
        // Silent fallback to browser-derived defaults
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist user's edited 4-block city names locally
  const persistBlockNames = useCallback((nextBlocks: ForecastBlock[]) => {
    try {
      const compact = nextBlocks.map((b) => ({
        title: b.title,
        cities: b.cities.map((c) => c.city),
      }));
      localStorage.setItem(STORAGE_BLOCKS_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const handleTrackConfigChange = useCallback((next: ResolveTrackConfig) => {
    setTrackConfig(next);
    setHasUnpublishedChanges(true);
    try {
      localStorage.setItem(STORAGE_TRACKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const stats = useMemo(() => computeBulletinStats(blocks), [blocks]);

  const handleCopy = useCallback(
    async (key: string, value: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        showToast("Copiado para a área de transferência.");
        setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1800);
      } catch {
        showToast("Não foi possível copiar automaticamente.");
      }
    },
    [showToast]
  );

  const hasCustomRules = useMemo(
    () => !areRulesEqual(editorialRules, DEFAULT_EDITORIAL_RULES),
    [editorialRules]
  );

  const recordSearchRun = useCallback(
    async (
      sourceBlocks: ForecastBlock[],
      dateIso: string,
      dateLabel: string,
      silent = true
    ) => {
      const payload = buildSearchRunPayload(sourceBlocks, dateIso, dateLabel);
      if (!payload) {
        if (!silent) showToast("Consulte ao menos uma cidade antes de registrar na memória.");
        return;
      }

      const activeUser = userRef.current;
      if (activeUser && activeUser.emailVerified) {
        try {
          const saved = await createCloudSearchRun(activeUser.uid, payload);
          setSearchRuns((prev) => [saved, ...prev]);
          if (!silent) showToast("Pesquisa registrada na memória (Firebase).");
          return;
        } catch {
          // Fall back to local storage if cloud write fails
        }
      }

      const localRecord: SearchRunRecord = {
        ...payload,
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAtIso: new Date().toISOString(),
        storage: "local",
      };
      setSearchRuns((prev) => {
        const next = [localRecord, ...prev];
        saveLocalSearchRuns(next.filter((r) => r.storage === "local"));
        return next;
      });
      if (!silent) showToast("Pesquisa registrada na memória local.");
    },
    [showToast]
  );

  const handleRecordCurrentBulletin = useCallback(() => {
    void recordSearchRun(blocks, targetDate.iso, targetDate.label, false);
  }, [blocks, recordSearchRun, targetDate.iso, targetDate.label]);

  const handleDeleteRun = useCallback(
    async (run: SearchRunRecord) => {
      if (run.storage === "cloud" && user && user.emailVerified) {
        try {
          await deleteCloudSearchRun(user.uid, run.id);
        } catch {
          showToast("Não foi possível excluir o registro da nuvem.");
          return;
        }
      }
      setSearchRuns((prev) => {
        const next = prev.filter((item) => item.id !== run.id);
        saveLocalSearchRuns(next.filter((item) => item.storage === "local"));
        return next;
      });
      showToast("Registro removido da memória de pesquisas.");
    },
    [showToast, user]
  );

  const handleSignInGoogle = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast("Conta Google conectada. Memória e regras sincronizadas.");
    } catch {
      showToast("Não foi possível concluir o login com o Google.");
    }
  }, [showToast]);

  const handleSignOutGoogle = useCallback(async () => {
    try {
      await signOutGoogle();
      showToast("Sessão encerrada. Usando memória local do navegador.");
    } catch {
      showToast("Erro ao encerrar a sessão.");
    }
  }, [showToast]);

  const handleSaveRules = useCallback(
    async (nextRules: EditorialRulesConfig) => {
      const clean = sanitizeEditorialRules(nextRules);
      setIsSavingRules(true);
      setEditorialRules(clean);
      saveLocalEditorialRules(clean);
      try {
        if (user && user.emailVerified) {
          await saveCloudEditorialRules(user.uid, clean);
          showToast("Regras editoriais salvas e sincronizadas na nuvem.");
        } else {
          showToast("Regras editoriais salvas localmente.");
        }
      } catch {
        showToast("Regras salvas localmente (falha ao sincronizar na nuvem).");
      } finally {
        setIsSavingRules(false);
      }
    },
    [showToast, user]
  );

  const handleRestoreDefaultRules = useCallback(async () => {
    const defaults = sanitizeEditorialRules(DEFAULT_EDITORIAL_RULES);
    setIsSavingRules(true);
    setEditorialRules(defaults);
    saveLocalEditorialRules(defaults);
    try {
      if (user && user.emailVerified) {
        await saveCloudEditorialRules(user.uid, defaults);
      }
      showToast("Regras restauradas para o padrão base.");
    } catch {
      showToast("Padrão base restaurado localmente.");
    } finally {
      setIsSavingRules(false);
    }
  }, [showToast, user]);

  // Stream full Climatempo collection (optionally for freshly parsed WhatsApp blocks)
  const runForecastStream = useCallback(
    async (sourceBlocks: ForecastBlock[]) => {
      if (isFetching) {
        abortRef.current?.abort();
        setIsFetching(false);
        setFetchProgress(null);
        return;
      }

      setActiveTab("boletim");
      setIsFetching(true);
      setHasUnpublishedChanges(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const totalCities = sourceBlocks.reduce((acc, b) => acc + b.cities.length, 0);
      setFetchProgress({ completed: 0, total: totalCities, currentCity: "Iniciando coleta..." });

      // Track completed snapshot locally so we can record it in search memory automatically
      const snapshotBlocks: ForecastBlock[] = sourceBlocks.map((b) => ({
        ...b,
        cities: b.cities.map((c) => ({ ...c })),
      }));
      let streamDate = targetDateRef.current;
      let receivedAnyResult = false;

      try {
        const res = await fetch("/api/forecast/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            blocks: sourceBlocks.map((b) => ({
              title: b.title,
              cities: b.cities.map((c) => ({ id: c.id, city: c.city })),
            })),
            rules: editorialRules,
          }),
        });

        if (res.status === 404) {
          // Static-only hosting fallback: query Open-Meteo directly from the browser
          let completed = 0;
          for (let bIdx = 0; bIdx < sourceBlocks.length; bIdx++) {
            const block = sourceBlocks[bIdx];
            for (let cIdx = 0; cIdx < block.cities.length; cIdx++) {
              if (controller.signal.aborted) break;
              const slot = block.cities[cIdx];
              setFetchProgress({
                completed,
                total: totalCities,
                currentCity: `${slot.city} (Open-Meteo)`,
              });
              setBlocks((prev) =>
                prev.map((b, bi) =>
                  bi !== bIdx
                    ? b
                    : {
                        ...b,
                        cities: b.cities.map((c, ci) =>
                          ci !== cIdx ? c : { ...c, source: "loading", error: null }
                        ),
                      }
                )
              );

              const result = await fetchCityOpenMeteoClient(
                slot.id,
                slot.city,
                streamDate.iso,
                editorialRules
              );
              completed += 1;
              receivedAnyResult = true;
              snapshotBlocks[bIdx].cities[cIdx] = result;
              setFetchProgress({
                completed,
                total: totalCities,
                currentCity: result.city,
              });
              setBlocks((prev) =>
                prev.map((b, bi) =>
                  bi !== bIdx
                    ? b
                    : {
                        ...b,
                        cities: b.cities.map((c, ci) => (ci !== cIdx ? c : result)),
                      }
                )
              );
            }
          }
          if (receivedAnyResult) {
            void recordSearchRun(snapshotBlocks, streamDate.iso, streamDate.label, true);
          }
          showToast(
            "Backend /api indisponível neste link; consulta realizada via Open-Meteo (*)."
          );
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error("Falha ao iniciar a coleta no servidor.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const evt = JSON.parse(trimmed) as {
              type: string;
              targetDate?: { iso: string; label: string; shortLabel: string };
              blockIndex?: number;
              cityIndex?: number;
              city?: string;
              result?: CityForecast;
              completed?: number;
              total?: number;
            };

            if (evt.type === "start" && evt.targetDate) {
              streamDate = evt.targetDate;
              setTargetDate(evt.targetDate);
            } else if (
              evt.type === "city_start" &&
              typeof evt.blockIndex === "number" &&
              typeof evt.cityIndex === "number"
            ) {
              setFetchProgress({
                completed: evt.completed ?? 0,
                total: evt.total ?? totalCities,
                currentCity: evt.city ?? "",
              });
              setBlocks((prev) =>
                prev.map((b, bIdx) =>
                  bIdx !== evt.blockIndex
                    ? b
                    : {
                        ...b,
                        cities: b.cities.map((c, cIdx) =>
                          cIdx !== evt.cityIndex ? c : { ...c, source: "loading", error: null }
                        ),
                      }
                )
              );
            } else if (
              evt.type === "city_result" &&
              typeof evt.blockIndex === "number" &&
              typeof evt.cityIndex === "number" &&
              evt.result
            ) {
              const incoming = evt.result;
              receivedAnyResult = true;
              if (snapshotBlocks[evt.blockIndex]?.cities[evt.cityIndex]) {
                snapshotBlocks[evt.blockIndex].cities[evt.cityIndex] = incoming;
              }
              setFetchProgress({
                completed: evt.completed ?? 0,
                total: evt.total ?? totalCities,
                currentCity: incoming.city,
              });
              setBlocks((prev) =>
                prev.map((b, bIdx) =>
                  bIdx !== evt.blockIndex
                    ? b
                    : {
                        ...b,
                        cities: b.cities.map((c, cIdx) =>
                          cIdx !== evt.cityIndex ? c : incoming
                        ),
                      }
                )
              );
            }
          }
        }

        if (receivedAnyResult) {
          void recordSearchRun(snapshotBlocks, streamDate.iso, streamDate.label, true);
        }

        showToast("Consulta concluída e salva na memória. Confira o boletim e publique na Bridge Lua.");
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          showToast("Coleta interrompida.");
        } else {
          showToast("Erro de comunicação ao consultar o servidor.");
        }
      } finally {
        setBlocks((prev) =>
          prev.map((b) => ({
            ...b,
            cities: b.cities.map((c) =>
              c.source === "loading" ? { ...c, source: "idle" } : c
            ),
          }))
        );
        setIsFetching(false);
        setFetchProgress(null);
        abortRef.current = null;
      }
    },
    [editorialRules, isFetching, recordSearchRun, showToast]
  );

  const handleFetchAll = useCallback(() => {
    void runForecastStream(blocks);
  }, [blocks, runForecastStream]);

  const handleApplyWhatsappBlocks = useCallback(
    (parsedBlocks: ForecastBlock[], autoFetch: boolean) => {
      setBlocks(parsedBlocks);
      persistBlockNames(parsedBlocks);
      setHasUnpublishedChanges(true);
      setShowWhatsappImporter(false);

      const cityCount = parsedBlocks.reduce((acc, b) => acc + b.cities.length, 0);
      if (autoFetch) {
        showToast(
          `${parsedBlocks.length} bloco(s) e ${cityCount} cidade(s) identificados. Consultando Climatempo...`
        );
        void runForecastStream(parsedBlocks);
      } else {
        showToast(
          `${parsedBlocks.length} bloco(s) e ${cityCount} cidade(s) carregados do WhatsApp.`
        );
      }
    },
    [persistBlockNames, runForecastStream, showToast]
  );

  // Refresh a single city
  const handleRefreshCity = useCallback(
    async (blockIndex: number, cityIndex: number) => {
      const target = blocks[blockIndex]?.cities[cityIndex];
      if (!target) return;

      setBlocks((prev) =>
        prev.map((b, bIdx) =>
          bIdx !== blockIndex
            ? b
            : {
                ...b,
                cities: b.cities.map((c, cIdx) =>
                  cIdx !== cityIndex ? c : { ...c, source: "loading", error: null }
                ),
              }
        )
      );

      try {
        const res = await fetch("/api/forecast/city", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: target.id, city: target.city, rules: editorialRules }),
        });

        let freshResult: CityForecast | undefined;
        if (res.status === 404) {
          freshResult = await fetchCityOpenMeteoClient(
            target.id,
            target.city,
            targetDateRef.current.iso,
            editorialRules
          );
        } else if (res.ok) {
          const data = (await res.json()) as { result?: CityForecast };
          freshResult = data.result;
        } else {
          throw new Error(`HTTP ${res.status}`);
        }

        if (freshResult) {
          setBlocks((prev) =>
            prev.map((b, bIdx) =>
              bIdx !== blockIndex
                ? b
                : {
                    ...b,
                    cities: b.cities.map((c, cIdx) =>
                      cIdx !== cityIndex ? c : freshResult!
                    ),
                  }
            )
          );
          setHasUnpublishedChanges(true);
          showToast(`${target.city} atualizada.`);
        }
      } catch {
        setBlocks((prev) =>
          prev.map((b, bIdx) =>
            bIdx !== blockIndex
              ? b
              : {
                  ...b,
                  cities: b.cities.map((c, cIdx) =>
                    cIdx !== cityIndex
                      ? c
                      : { ...c, source: "error", error: "Falha de rede ao consultar" }
                  ),
                }
          )
        );
      }
    },
    [blocks, editorialRules, showToast]
  );

  // 2nd pass: retry only fallback/error cities against Climatempo
  const handleRetryFallbacks = useCallback(async () => {
    const targets: Array<{ blockIndex: number; cityIndex: number; city: CityForecast }> = [];
    blocks.forEach((b, bIdx) => {
      b.cities.forEach((c, cIdx) => {
        if (c.source === "open-meteo" || c.source === "error") {
          targets.push({ blockIndex: bIdx, cityIndex: cIdx, city: c });
        }
      });
    });

    if (targets.length === 0) return;

    setIsRetrying(true);
    let recovered = 0;

    for (const item of targets) {
      setBlocks((prev) =>
        prev.map((b, bIdx) =>
          bIdx !== item.blockIndex
            ? b
            : {
                ...b,
                cities: b.cities.map((c, cIdx) =>
                  cIdx !== item.cityIndex ? c : { ...c, source: "loading" }
                ),
              }
        )
      );

      try {
        const res = await fetch("/api/forecast/city", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.city.id, city: item.city.city, rules: editorialRules }),
        });
        const data = (await res.json()) as { result?: CityForecast };
        const fresh = data.result;
        if (
          fresh &&
          fresh.source !== "error" &&
          (item.city.source === "error" || fresh.source === "climatempo")
        ) {
          if (fresh.source === "climatempo") recovered += 1;
          setBlocks((prev) =>
            prev.map((b, bIdx) =>
              bIdx !== item.blockIndex
                ? b
                : {
                    ...b,
                    cities: b.cities.map((c, cIdx) =>
                      cIdx !== item.cityIndex ? c : fresh
                    ),
                  }
            )
          );
          setHasUnpublishedChanges(true);
        } else {
          // Keep previous best result
          setBlocks((prev) =>
            prev.map((b, bIdx) =>
              bIdx !== item.blockIndex
                ? b
                : {
                    ...b,
                    cities: b.cities.map((c, cIdx) =>
                      cIdx !== item.cityIndex ? c : item.city
                    ),
                  }
            )
          );
        }
      } catch {
        setBlocks((prev) =>
          prev.map((b, bIdx) =>
            bIdx !== item.blockIndex
              ? b
              : {
                  ...b,
                  cities: b.cities.map((c, cIdx) =>
                    cIdx !== item.cityIndex ? c : item.city
                  ),
                }
          )
        );
      }
    }

    setIsRetrying(false);
    showToast(
      recovered > 0
        ? `${recovered} cidade(s) recuperada(s) no Climatempo.`
        : "2ª tentativa concluída sem novas recuperações do Climatempo."
    );
  }, [blocks, editorialRules, showToast]);

  // Inline edit handler
  const handleUpdateCity = useCallback(
    (
      blockIndex: number,
      cityIndex: number,
      patch: {
        city: string;
        max: number | null;
        min: number | null;
        panorama: Panorama | null;
        markManual: boolean;
      }
    ) => {
      setBlocks((prev) => {
        const next = prev.map((b, bIdx) => {
          if (bIdx !== blockIndex) return b;
          return {
            ...b,
            cities: b.cities.map((c, cIdx): CityForecast => {
              if (cIdx !== cityIndex) return c;
              const canonical = resolveCanonicalCityKey(patch.city);
              const cid = CLIMATEMPO_RN_IDS[canonical] ?? null;
              const renamed = patch.city.toLowerCase() !== c.city.toLowerCase();

              if (patch.markManual) {
                return {
                  ...c,
                  city: patch.city,
                  normalizedKey: canonical,
                  climatempoId: cid,
                  max: patch.max,
                  min: patch.min,
                  panorama: patch.panorama,
                  source: "manual",
                  hasFallback: false,
                  error: null,
                  note: "Revisão editorial manual",
                  fetchedAt: new Date().toISOString(),
                };
              }

              if (renamed) {
                return {
                  ...c,
                  city: patch.city,
                  normalizedKey: canonical,
                  climatempoId: cid,
                  max: null,
                  min: null,
                  panorama: null,
                  source: "idle",
                  hasFallback: false,
                  chance: null,
                  manha: null,
                  tarde: null,
                  summary: null,
                  note: null,
                  error: null,
                  fetchedAt: null,
                };
              }

              return c;
            }),
          };
        });
        persistBlockNames(next);
        return next;
      });
      setHasUnpublishedChanges(true);
    },
    [persistBlockNames]
  );

  const handleUpdateCitySummary = useCallback(
    (blockIndex: number, cityIndex: number, nextSummary: string) => {
      setBlocks((prev) =>
        prev.map((b, bIdx) =>
          bIdx !== blockIndex
            ? b
            : {
                ...b,
                cities: b.cities.map((c, cIdx) =>
                  cIdx !== cityIndex
                    ? c
                    : { ...c, summary: nextSummary || null }
                ),
              }
        )
      );
      setHasUnpublishedChanges(true);
      showToast("Descrição atualizada.");
    },
    [showToast]
  );

  // Shared publisher for current or freshly converted blocks
  const publishBulletinBlocks = useCallback(
    async (targetBlocks: ForecastBlock[]) => {
      setIsPublishing(true);
      try {
        const res = await fetch("/api/bridge/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ blocks: targetBlocks, trackConfig }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Erro ao publicar");
        }
        setPublished(data.published);
        if (data.endpoints) setEndpoints(data.endpoints);
        setHasUnpublishedChanges(false);
        if (data.duplicate) {
          showToast(
            `Boletim idêntico já publicado (${data.published?.publicationId ?? "ativo"}).`
          );
        } else {
          showToast(
            `Boletim publicado na Bridge Lua (${data.published?.publicationId ?? "v2.0"}).`
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao publicar na bridge.");
      } finally {
        setIsPublishing(false);
      }
    },
    [showToast, trackConfig]
  );

  // Publish reviewed bulletin to the live JSON/TXT bridge endpoints
  const handlePublish = useCallback(async () => {
    await publishBulletinBlocks(blocks);
  }, [blocks, publishBulletinBlocks]);

  // Direct conversion from pasted Jornalismo forecast message (no Climatempo lookup)
  const handleConvertAndPublish = useCallback(
    async (convertedBlocks: ForecastBlock[], publishNow: boolean) => {
      setBlocks(convertedBlocks);
      persistBlockNames(convertedBlocks);
      setShowWhatsappImporter(false);
      setHasUnpublishedChanges(true);

      const currentDate = targetDateRef.current;
      void recordSearchRun(convertedBlocks, currentDate.iso, currentDate.label, true);

      if (publishNow) {
        await publishBulletinBlocks(convertedBlocks);
      } else {
        setActiveTab("boletim");
        const cityCount = convertedBlocks.reduce((acc, b) => acc + b.cities.length, 0);
        showToast(
          `${convertedBlocks.length} bloco(s) e ${cityCount} cidade(s) convertidos no Boletim.`
        );
      }
    },
    [persistBlockNames, publishBulletinBlocks, recordSearchRun, showToast]
  );

  const handleDownloadTxt = useCallback(() => {
    const txt = formatPrevisaoTxt(blocks);
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = targetDate.iso ? `previsao_${targetDate.iso}.txt` : "previsao.txt";
    a.click();
    URL.revokeObjectURL(url);
  }, [blocks, targetDate.iso]);

  const handleResetDefaults = useCallback(() => {
    const defaults = createDefaultBlocks();
    setBlocks(defaults);
    persistBlockNames(defaults);
    setHasUnpublishedChanges(true);
    showToast("4 blocos padrão do RN restaurados.");
  }, [persistBlockNames, showToast]);

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-xs border-b border-hairline">
        <div className="max-w-[1380px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("boletim")}
            className="font-editorial text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            Boletim TempoRN
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {(
              [
                { id: "boletim", label: "Boletim" },
                { id: "converter", label: "Converter" },
                { id: "jornalismo", label: "Jornalismo" },
                { id: "memoria", label: "Memória" },
                { id: "resolve", label: "Resolve" },
                { id: "regras", label: "Regras" },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? "border-broadcast text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleFetchAll}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isFetching
                  ? "bg-ink text-white hover:bg-ink/90"
                  : "bg-broadcast text-white hover:bg-broadcast-hover"
              }`}
            >
              {isFetching ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  Cancelar ({fetchProgress?.completed ?? 0}/{fetchProgress?.total ?? 12})
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Consultar Climatempo
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-hairline px-4 flex items-center gap-5 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: "boletim", label: "Boletim" },
              { id: "converter", label: "Converter" },
              { id: "jornalismo", label: "Jornalismo" },
              { id: "memoria", label: "Memória" },
              { id: "resolve", label: "Resolve" },
              { id: "regras", label: "Regras" },
            ] as Array<{ id: ActiveTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-2.5 border-b-2 whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? "border-broadcast text-ink"
                  : "border-transparent text-ink-muted"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-6 py-7">
        {activeTab === "boletim" && (
          <div className="space-y-6">
            {/* Editorial Masthead Ribbon (Zero pills, clean typographic separators) */}
            <div className="pb-5 border-b border-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span>Previsão para amanhã</span>
                  <span aria-hidden="true">·</span>
                  <span>Fuso RN (UTC-3)</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {editorialRules.allowOpenMeteoFallback
                      ? "Climatempo prioritário + fallback Open-Meteo"
                      : "Somente Climatempo (fallback desativado)"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {cachedCitiesCount} municípios no cache
                  </span>
                  {hasCustomRules && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("regras")}
                        className="text-solar font-medium hover:underline cursor-pointer"
                      >
                        Regras personalizadas ativas
                      </button>
                    </>
                  )}
                </div>
                <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-ink tracking-tight mt-1.5">
                  {targetDate.label}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="text-xs text-ink-muted font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    {blocks.length} bloco(s) · {stats.total} cidades
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Panoramas: Ensolarado / Nublado</span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowWhatsappImporter((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  {showWhatsappImporter ? "Ocultar WhatsApp" : "Colar do WhatsApp"}
                </button>
              </div>
            </div>

            {/* WhatsApp Paste & Auto-Match Panel */}
            <WhatsappImporter
              isOpen={showWhatsappImporter}
              isBusy={isFetching || isRetrying}
              onClose={() => setShowWhatsappImporter(false)}
              onApplyBlocks={handleApplyWhatsappBlocks}
            />

            {/* Live streaming progress bar (only visible during real network collection) */}
            {isFetching && fetchProgress && (
              <div className="bg-surface border border-hairline rounded-lg px-5 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="font-medium text-ink">
                    Consultando Climatempo: {fetchProgress.currentCity}
                  </span>
                  <span className="font-mono text-ink-muted tabular-nums">
                    {fetchProgress.completed} / {fetchProgress.total} cidades
                  </span>
                </div>
                <div className="h-1.5 w-full bg-surface-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-broadcast transition-transform duration-200 origin-left"
                    style={{
                      transform: `scaleX(${Math.max(
                        0.04,
                        fetchProgress.completed / Math.max(1, fetchProgress.total)
                      )})`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Asymmetric 2-Column Editorial Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 grid grid-cols-1 xl:grid-cols-2 gap-5">
                {blocks.map((block, bIdx) => (
                  <BlockCard
                    key={block.blockNumber}
                    block={block}
                    baseTrack={trackConfig.baseTrack}
                    marker={trackConfig.blockMarkers[bIdx] ?? `BLOCO${block.blockNumber}`}
                    isBusy={isFetching || isRetrying}
                    onRefreshCity={(cIdx) => handleRefreshCity(bIdx, cIdx)}
                    onUpdateCity={(cIdx, patch) => handleUpdateCity(bIdx, cIdx, patch)}
                  />
                ))}
              </div>

              <div className="lg:col-span-4">
                <EditorialSidebar
                  targetDateLabel={targetDate.label}
                  targetDateIso={targetDate.iso || "--"}
                  editorialNote={editorialRules.journalEditorialNote}
                  stats={stats}
                  published={published}
                  hasUnpublishedChanges={hasUnpublishedChanges}
                  isFetching={isFetching}
                  isRetrying={isRetrying}
                  isPublishing={isPublishing}
                  endpoints={endpoints}
                  copiedKey={copiedKey}
                  onPublish={handlePublish}
                  onRetryFallbacks={handleRetryFallbacks}
                  onDownloadTxt={handleDownloadTxt}
                  onResetDefaults={handleResetDefaults}
                  onCopy={handleCopy}
                  onOpenBridgeTab={() => {
                    setResolveSubTab("bridge");
                    setActiveTab("resolve");
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "converter" && (
          <ConverterView
            editorialRules={editorialRules}
            trackConfig={trackConfig}
            targetDateIso={targetDate.iso || "amanha"}
            targetDateLabel={targetDate.label}
            published={published}
            endpoints={endpoints}
            copiedKey={copiedKey}
            isPublishing={isPublishing}
            onCopy={handleCopy}
            onConvertAndPublish={handleConvertAndPublish}
            onOpenBridgeTab={() => {
              setResolveSubTab("bridge");
              setActiveTab("resolve");
            }}
          />
        )}

        {activeTab === "jornalismo" && (
          <JornalismoView
            blocks={blocks}
            targetDateIso={targetDate.iso || "amanha"}
            targetDateLabel={targetDate.label}
            endpointJornalismoUrl={`${endpoints.baseUrl}/api/bridge/jornalismo.txt`}
            copiedKey={copiedKey}
            isBusy={isFetching || isRetrying}
            onCopy={handleCopy}
            onFetchAll={handleFetchAll}
            onUpdateCitySummary={handleUpdateCitySummary}
          />
        )}

        {activeTab === "memoria" && (
          <MemoriaView
            runs={searchRuns}
            isLoadingCloud={isLoadingCloud}
            canRecordCurrent={stats.climatempo + stats.openMeteo + stats.manual > 0}
            userEmail={user?.email ?? null}
            onRecordCurrentBulletin={handleRecordCurrentBulletin}
            onDeleteRun={handleDeleteRun}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
          />
        )}

        {activeTab === "resolve" && (
          <div className="space-y-6">
            <div className="inline-flex items-center gap-1 p-1 bg-surface border border-hairline rounded-md">
              <button
                type="button"
                onClick={() => setResolveSubTab("bridge")}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  resolveSubTab === "bridge"
                    ? "bg-ink text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Bridge Lua & Endpoints
              </button>
              <button
                type="button"
                onClick={() => setResolveSubTab("trilhas")}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  resolveSubTab === "trilhas"
                    ? "bg-ink text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Trilhas V1–V10
              </button>
            </div>

            {resolveSubTab === "bridge" ? (
              <BridgeLuaView
                blocks={blocks}
                trackConfig={trackConfig}
                targetDateIso={targetDate.iso || "amanha"}
                targetDateLabel={targetDate.label}
                published={published}
                hasUnpublishedChanges={hasUnpublishedChanges}
                endpoints={endpoints}
                copiedKey={copiedKey}
                isPublishing={isPublishing}
                onCopy={handleCopy}
                onPublish={handlePublish}
              />
            ) : (
              <ResolveTracksView
                blocks={blocks}
                trackConfig={trackConfig}
                onChangeTrackConfig={handleTrackConfigChange}
              />
            )}
          </div>
        )}

        {activeTab === "regras" && (
          <EditorialRulesView
            rules={editorialRules}
            isSaving={isSavingRules}
            userEmail={user?.email ?? null}
            onSaveRules={handleSaveRules}
            onRestoreDefaults={handleRestoreDefaultRules}
            onSignInGoogle={handleSignInGoogle}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-hairline bg-surface mt-12">
        <div className="max-w-[1380px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-ink-muted">
          <span>
            Boletim TempoRN · Previsão de amanhã para o Rio Grande do Norte (UTC-3)
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab("memoria")}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Memória de pesquisas
            </button>
            <button
              type="button"
              onClick={() => {
                setResolveSubTab("bridge");
                setActiveTab("resolve");
              }}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Bridge Lua
            </button>
            <button
              type="button"
              onClick={() => {
                setResolveSubTab("trilhas");
                setActiveTab("resolve");
              }}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Mapa V1–V10
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("regras")}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Regras editoriais
            </button>
          </div>
        </div>
      </footer>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-ink text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-md max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
