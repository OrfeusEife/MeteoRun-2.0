import type { HrSample, LapSplit, RunnerRun, TrackPoint } from '../types/meteo';

const DB_NAME = 'MeteoRunDB';
const DB_VERSION = 1;
const STORE_NAME = 'runTelemetry';

export interface RunTelemetryRecord {
  id: string;
  splits?: LapSplit[];
  trackPoints?: TrackPoint[];
  hrSamples?: HrSample[];
  updatedAt: number;
}

export function stripTelemetryFromRun(run: RunnerRun): RunnerRun {
  const { splits: _s, trackPoints: _tp, hrSamples: _hr, ...lite } = run;
  return lite;
}

export function stripTelemetryFromRuns(runs: RunnerRun[]): RunnerRun[] {
  return runs.map(stripTelemetryFromRun);
}

export function extractTelemetryFromRun(run: RunnerRun): RunTelemetryRecord | null {
  const hasSplits = Boolean(run.splits && run.splits.length > 0);
  const hasTp = Boolean(run.trackPoints && run.trackPoints.length > 0);
  const hasHr = Boolean(run.hrSamples && run.hrSamples.length > 0);
  if (!hasSplits && !hasTp && !hasHr) return null;

  return {
    id: run.id,
    splits: hasSplits ? run.splits : undefined,
    trackPoints: hasTp ? run.trackPoints : undefined,
    hrSamples: hasHr ? run.hrSamples : undefined,
    updatedAt: Date.now(),
  };
}

function openTelemetryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveTelemetryBatch(records: RunTelemetryRecord[]): Promise<void> {
  if (!records || records.length === 0) return;
  const db = await openTelemetryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const rec of records) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteTelemetry(id: string): Promise<void> {
  const db = await openTelemetryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllTelemetry(): Promise<void> {
  const db = await openTelemetryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAllTelemetry(): Promise<Record<string, RunTelemetryRecord>> {
  const db = await openTelemetryDb();
  if (!db) return {};

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as RunTelemetryRecord[];
        const map: Record<string, RunTelemetryRecord> = {};
        for (const item of list) {
          if (item && item.id) map[item.id] = item;
        }
        resolve(map);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

/**
 * Hydrates lightweight localStorage runs with IndexedDB telemetry and automatically
 * migrates any legacy inline telemetry out of localStorage into IndexedDB.
 */
export async function migrateAndHydrateRuns(localRuns: RunnerRun[]): Promise<RunnerRun[]> {
  const toMigrate: RunTelemetryRecord[] = [];
  for (const r of localRuns) {
    const rec = extractTelemetryFromRun(r);
    if (rec) toMigrate.push(rec);
  }

  if (toMigrate.length > 0) {
    await saveTelemetryBatch(toMigrate);
    try {
      localStorage.setItem('meteoRuns', JSON.stringify(stripTelemetryFromRuns(localRuns)));
    } catch {
      // ignore if localStorage write fails
    }
  }

  const telemetryMap = await loadAllTelemetry();
  return localRuns.map((r) => {
    const t = telemetryMap[r.id];
    if (!t) return r;
    return {
      ...r,
      splits: t.splits ?? r.splits,
      trackPoints: t.trackPoints ?? r.trackPoints,
      hrSamples: t.hrSamples ?? r.hrSamples,
    };
  });
}
