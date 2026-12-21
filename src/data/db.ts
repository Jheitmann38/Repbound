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
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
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

async function put(storeName: string, value: unknown): Promise<void> {
  const db = await open();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await done(tx);
}

async function del(storeName: string, key: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await done(tx);
}

export const saveProfile = (p: Profile) => put(META, p);
export const saveSettings = (s: Settings) => put(META, s);
export const saveEquipment = (e: EquipmentProfile) => put(EQUIPMENT, e);
export const deleteEquipment = (id: string) => del(EQUIPMENT, id);
export const saveSession = (s: Session) => put(SESSIONS, s);
export const deleteSession = (id: string) => del(SESSIONS, id);
/** Writes the whole (small) measurement list in one transaction. */
export const saveMeasurements = (entries: Measurement[]) => put(META, { id: MEASUREMENTS_ID, entries } satisfies MeasurementsRecord);

/** Saves several equipment profiles in one transaction (used when switching the active profile). */
export async function saveEquipmentMany(list: EquipmentProfile[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(EQUIPMENT, 'readwrite');
  for (const e of list) tx.objectStore(EQUIPMENT).put(e);
  await done(tx);
}

/** Atomically replaces all stored data. If anything fails, the transaction aborts and existing data is untouched. */
export async function replaceAll(data: AppData): Promise<void> {
  const db = await open();
  const tx = db.transaction([META, EQUIPMENT, SESSIONS], 'readwrite');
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
  await done(tx);
}

export async function clearAll(): Promise<void> {
  const db = await open();
  const tx = db.transaction([META, EQUIPMENT, SESSIONS], 'readwrite');
  tx.objectStore(META).clear();
  tx.objectStore(EQUIPMENT).clear();
  tx.objectStore(SESSIONS).clear();
  await done(tx);
}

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
