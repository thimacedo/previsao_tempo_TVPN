import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import {
  DEFAULT_EDITORIAL_RULES,
  sanitizeEditorialRules,
  type EditorialRulesConfig,
  type ForecastBlock,
  type SearchRunEntry,
  type SearchRunRecord,
} from "../shared/types";
import { OperationType, auth, db, handleFirestoreError } from "./firebase";

const LOCAL_RUNS_KEY = "temporn_search_runs_v1";
const LOCAL_RULES_KEY = "temporn_editorial_rules_v1";

export function loadLocalSearchRuns(): SearchRunRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SearchRunRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSearchRuns(runs: SearchRunRecord[]): void {
  try {
    localStorage.setItem(LOCAL_RUNS_KEY, JSON.stringify(runs.slice(0, 200)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalEditorialRules(): EditorialRulesConfig {
  try {
    const raw = localStorage.getItem(LOCAL_RULES_KEY);
    if (!raw) return { ...DEFAULT_EDITORIAL_RULES };
    return sanitizeEditorialRules(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_EDITORIAL_RULES };
  }
}

export function saveLocalEditorialRules(rules: EditorialRulesConfig): void {
  try {
    localStorage.setItem(LOCAL_RULES_KEY, JSON.stringify(sanitizeEditorialRules(rules)));
  } catch {
    // Ignore storage quota issues
  }
}

export function buildSearchRunPayload(
  blocks: ForecastBlock[],
  targetDateIso: string,
  targetDateLabel: string
): Omit<SearchRunRecord, "id" | "createdAtIso" | "storage"> | null {
  const entries: SearchRunEntry[] = [];
  let climatempoCount = 0;
  let openMeteoCount = 0;

  for (const block of blocks) {
    for (const c of block.cities) {
      if (
        c.max !== null &&
        c.min !== null &&
        c.panorama !== null &&
        (c.source === "climatempo" || c.source === "open-meteo" || c.source === "manual")
      ) {
        if (entries.length >= 12) break;
        if (c.source === "climatempo") climatempoCount += 1;
        if (c.source === "open-meteo") openMeteoCount += 1;
        entries.push({
          city: c.city.slice(0, 80),
          canonicalKey: c.normalizedKey.slice(0, 80),
          blockNumber: block.blockNumber,
          max: Math.trunc(c.max),
          min: Math.trunc(c.min),
          panorama: c.panorama,
          source: c.source,
        });
      }
    }
  }

  if (entries.length === 0) return null;

  let highest = entries[0];
  let lowest = entries[0];
  for (const item of entries) {
    if (item.max > highest.max) highest = item;
    if (item.min < lowest.min) lowest = item;
  }

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDateIso)
    ? targetDateIso
    : new Date().toISOString().slice(0, 10);

  return {
    targetDate: safeDate,
    targetDateLabel: (targetDateLabel || safeDate).slice(0, 120),
    cityCount: entries.length,
    climatempoCount,
    openMeteoCount,
    highestTemp: highest.max,
    highestCity: highest.city.slice(0, 80),
    lowestTemp: lowest.min,
    lowestCity: lowest.city.slice(0, 80),
    entries,
  };
}

export async function fetchCloudSearchRuns(uid: string): Promise<SearchRunRecord[]> {
  const path = `users/${uid}/searchRuns`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      limit(200)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      const createdAtIso = ts?.toDate ? ts.toDate().toISOString() : new Date().toISOString();
      return {
        id: d.id,
        targetDate: String(data.targetDate ?? ""),
        targetDateLabel: String(data.targetDateLabel ?? ""),
        cityCount: Number(data.cityCount ?? 0),
        climatempoCount: Number(data.climatempoCount ?? 0),
        openMeteoCount: Number(data.openMeteoCount ?? 0),
        highestTemp: Number(data.highestTemp ?? 0),
        highestCity: String(data.highestCity ?? ""),
        lowestTemp: Number(data.lowestTemp ?? 0),
        lowestCity: String(data.lowestCity ?? ""),
        entries: Array.isArray(data.entries) ? (data.entries as SearchRunEntry[]) : [],
        createdAtIso,
        storage: "cloud" as const,
      };
    });
    return items.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudSearchRun(
  uid: string,
  payload: Omit<SearchRunRecord, "id" | "createdAtIso" | "storage">
): Promise<SearchRunRecord> {
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/searchRuns/${runId}`;
  try {
    await setDoc(doc(db, "users", uid, "searchRuns", runId), {
      ownerId: uid,
      targetDate: payload.targetDate,
      targetDateLabel: payload.targetDateLabel,
      cityCount: payload.cityCount,
      climatempoCount: payload.climatempoCount,
      openMeteoCount: payload.openMeteoCount,
      highestTemp: payload.highestTemp,
      highestCity: payload.highestCity,
      lowestTemp: payload.lowestTemp,
      lowestCity: payload.lowestCity,
      entries: payload.entries,
      createdAt: serverTimestamp(),
    });
    return {
      ...payload,
      id: runId,
      createdAtIso: new Date().toISOString(),
      storage: "cloud",
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudSearchRun(uid: string, runId: string): Promise<void> {
  const path = `users/${uid}/searchRuns/${runId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "searchRuns", runId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudEditorialRules(
  uid: string
): Promise<EditorialRulesConfig | null> {
  const path = `users/${uid}/settings/editorialRules`;
  try {
    const snap = await getDoc(doc(db, "users", uid, "settings", "editorialRules"));
    if (!snap.exists()) return null;
    return sanitizeEditorialRules(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudEditorialRules(
  uid: string,
  rules: EditorialRulesConfig
): Promise<EditorialRulesConfig> {
  const safe = sanitizeEditorialRules(rules);
  const path = `users/${uid}/settings/editorialRules`;
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("Usuário não autenticado para salvar regras na nuvem.");
  }
  try {
    await setDoc(doc(db, "users", uid, "settings", "editorialRules"), {
      ownerId: uid,
      allowOpenMeteoFallback: safe.allowOpenMeteoFallback,
      minValidTemp: safe.minValidTemp,
      maxValidTemp: safe.maxValidTemp,
      solarPhrases: safe.solarPhrases,
      rainKeywords: safe.rainKeywords,
      cloudyKeywords: safe.cloudyKeywords,
      solarWmoCodes: safe.solarWmoCodes,
      journalEditorialNote: safe.journalEditorialNote,
      updatedAt: serverTimestamp(),
    });
    return safe;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
