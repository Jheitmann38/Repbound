import type { AppData, EquipmentProfile, Measurement, Profile, Session, Settings } from '../domain/types.ts';
import { emptyAppData } from '../domain/defaults.ts';

// Thin IndexedDB layer. Schema v2 (Phase 2) added only optional record fields, so DB_VERSION and stores are unchanged.
// Each write is its own transaction; replaceAll is a single atomic transaction.
// Schema v5 keeps body measurements as one `meta` record (id 'measurements') rather than a new store, so the
// IndexedDB version stays 1 and an older app build can still open the database (it ignores the extra record).

const DB_NAME = 'repbound';
const DB_VERSION = 1;
const META = 'meta';
const EQUIPMENT = 'equipment';
const SESSIONS = 'sessions';
const MEASUREMENTS_ID = 'measurements';

interface MeasurementsRecord {
  id: typeof MEASUREMENTS_ID;
  entries: Measurement[];
}
type MetaRecord = Profile | Settings | MeasurementsRecord;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // v1 schema. Future versions add migrations here; never delete user stores.
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(EQUIPMENT)) db.createObjectStore(EQUIPMENT, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked by another open tab.'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // tx.error is only set once the transaction aborts, so take a failed request's own error (e.g. QuotaExceededError).
    tx.onerror = (e) => reject((e.target as IDBRequest | null)?.error ?? tx.error ?? new Error('Write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * Runs all writes in one transaction: every one lands or none does. If a call throws straight away (rather than
 * failing later), the browser would still commit what was queued before it, e.g. the clears in `replaceAll`,
 * so the transaction is aborted explicitly.
 */
async function write(stores: string[], fn: (tx: IDBTransaction) => void): Promise<void> {
  const db = await open();
  const tx = db.transaction(stores, 'readwrite');
  const finished = done(tx);
  try {
    fn(tx);
  } catch (e) {
    finished.catch(() => undefined);
    try {
      tx.abort();
    } catch {
      /* already finished */
    }
    await finished.catch(() => undefined); // resolved only after the rollback, so callers see settled storage
    throw e;
  }
  await finished;
}

function getAll<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const r = store.getAll();
    r.onsuccess = () => resolve(r.result as T[]);
    r.onerror = () => reject(r.error);
  });
}

export async function loadAll(): Promise<AppData> {
  const db = await open();
  const tx = db.transaction([META, EQUIPMENT, SESSIONS], 'readonly');
  const [meta, equipment, sessions] = await Promise.all([
    getAll<MetaRecord>(tx.objectStore(META)),
    getAll<EquipmentProfile>(tx.objectStore(EQUIPMENT)),
    getAll<Session>(tx.objectStore(SESSIONS)),
  ]);
  const base = emptyAppData();
  const profile = meta.find((m): m is Profile => m.id === 'profile');
  const settings = meta.find((m): m is Settings => m.id === 'settings');
  const measurements = meta.find((m): m is MeasurementsRecord => m.id === MEASUREMENTS_ID);
  return {
    profile: profile ? { ...base.profile, ...profile } : base.profile,
    settings: settings ? { ...base.settings, ...settings } : base.settings,
    equipment,
    // v1 sessions predate the coach; they are manual by definition.
    sessions: sessions.map((s) => (s.source ? s : { ...s, source: 'manual' as const })),
    measurements: Array.isArray(measurements?.entries) ? measurements.entries : [],
  };
}

const put = (store: string, value: unknown) => write([store], (tx) => void tx.objectStore(store).put(value));
const del = (store: string, key: string) => write([store], (tx) => void tx.objectStore(store).delete(key));

export const saveProfile = (p: Profile) => put(META, p);
export const saveSettings = (s: Settings) => put(META, s);
export const saveEquipment = (e: EquipmentProfile) => put(EQUIPMENT, e);
export const saveSession = (s: Session) => put(SESSIONS, s);
export const deleteSession = (id: string) => del(SESSIONS, id);
/** Writes the whole (small) measurement list in one transaction. */
export const saveMeasurements = (entries: Measurement[]) => put(META, { id: MEASUREMENTS_ID, entries } satisfies MeasurementsRecord);

/** Saves the equipment profiles, and optionally removes one, in one transaction. */
export const saveEquipmentMany = (list: EquipmentProfile[], removeId?: string) =>
  write([EQUIPMENT], (tx) => {
    if (removeId) tx.objectStore(EQUIPMENT).delete(removeId);
    for (const e of list) tx.objectStore(EQUIPMENT).put(e);
  });

/** Atomically replaces all stored data. If anything fails, the transaction aborts and existing data is untouched. */
export const replaceAll = (data: AppData): Promise<void> => write([META, EQUIPMENT, SESSIONS], (tx) => {
  const meta = tx.objectStore(META);
  const eq = tx.objectStore(EQUIPMENT);
  const ss = tx.objectStore(SESSIONS);
  meta.clear();
  eq.clear();
  ss.clear();
  meta.put(data.profile);
  meta.put(data.settings);
  meta.put({ id: MEASUREMENTS_ID, entries: data.measurements ?? [] } satisfies MeasurementsRecord);
  for (const e of data.equipment) eq.put(e);
  for (const s of data.sessions) ss.put(s);
});

export const clearAll = (): Promise<void> => write([META, EQUIPMENT, SESSIONS], (tx) => {
  for (const s of [META, EQUIPMENT, SESSIONS]) tx.objectStore(s).clear();
});

export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function storageEstimate(): Promise<{ usage?: number; quota?: number } | null> {
  try {
    return navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  } catch {
    return null;
  }
}
