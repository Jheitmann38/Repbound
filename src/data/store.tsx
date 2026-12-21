import { clearUnsaved, markSaved, markUnsaved, onUnsavedAttention, trackWrite, unsavedCount, unsavedKeys } from './writes.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, EquipmentProfile, Measurement, Profile, Session, Settings } from '../domain/types.ts';
import * as db from './db.ts';
import { emptyAppData } from '../domain/defaults.ts';
import { dateKey, localTimeZone, nowIso } from '../domain/util.ts';
import { buildLedger, withTargetHistory, type Ledger } from '../domain/game/index.ts';



type Status = 'loading' | 'ready' | 'error';

interface Store {
  status: Status;
  error?: string;
  data: AppData;
  saveError: SaveError | null;
  clearSaveError(): void;
  /** Writes every record whose last save failed, as it is in memory now. Resolves true when all are stored. */
  retrySaves(): Promise<boolean>;
  /** True for a moment after a retry stored everything. */
  savedNotice: boolean;
  updateProfile(fn: (p: Profile) => Profile): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  saveEquipment(e: EquipmentProfile): Promise<void>;
  setActiveEquipment(id: string): Promise<void>;
  deleteEquipment(id: string): Promise<void>;
  saveSession(s: Session): Promise<void>;
  deleteSession(id: string): Promise<void>;
  saveMeasurement(m: Measurement): Promise<void>;
  deleteMeasurement(id: string): Promise<void>;
  replaceAll(d: AppData): Promise<void>;
  clearAll(): Promise<void>;
}

export interface SaveError {
  text: string;
  /** Changes with every failure, so the same message is announced again. */
  seq: number;
}

/** A record that can be saved again on its own. Bulk actions (restore, delete all) are repeated by the user instead. */
type SaveKey = 'profile' | 'settings' | 'equipment' | 'measurements' | `equipment-delete:${string}` | `session:${string}`;

const isQuota = (e: unknown) => (e as { name?: unknown } | null)?.name === 'QuotaExceededError';
const saveErrorText = (e: unknown) =>
  isQuota(e)
    ? 'Not saved: storage is full. Keep the app open, export a backup, free some space, then try again.'
    : "Not saved: your last change couldn't be stored. Keep the app open and try again. If it continues, export a backup.";

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string>();
  const [data, setData] = useState<AppData>(emptyAppData);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  // Writes run strictly in order so a later edit can never be overwritten by an earlier one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // Records whose latest save failed live in writes.ts, so the reload gate sees them too (relay 047).
  const lastErrorText = useRef('');
  // Hiding the warning never forgets the failure: a held restart or update shows it again.
  useEffect(
    () =>
      onUnsavedAttention(() => {
        if (unsavedCount() > 0) setSaveError((prev) => ({ text: lastErrorText.current, seq: (prev?.seq ?? 0) + 1 }));
      }),
    [],
  );

  const enqueue = useCallback((fn: () => Promise<void>, key?: SaveKey) => {
    const p = queue.current.then(fn).then(
      () => {
        // A later save of the same record includes the earlier change, so nothing is left to retry.
        if (key && markSaved(key) && unsavedCount() === 0) setSaveError(null);
      },
      (e: unknown) => {
        if (key) {
          markUnsaved(key); // before this save settles, so the reload gate never sees it as done and clean
          lastErrorText.current = saveErrorText(e);
          setSavedNotice(false);
          setSaveError((prev) => ({ text: lastErrorText.current, seq: (prev?.seq ?? 0) + 1 }));
        }
        throw e;
      },
    );
    queue.current = p.catch(() => undefined);
    return trackWrite(p);
  }, []);

  /** Saves one record from memory, read when the write runs, so a retry can never bring back an older version. */
  const sync = useCallback((key: SaveKey) => {
    const now = () => dataRef.current;
    return enqueue(() => {
      if (key === 'profile') return db.saveProfile(now().profile);
      if (key === 'settings') return db.saveSettings(now().settings);
      if (key === 'equipment') return db.saveEquipmentMany(now().equipment);
      if (key === 'measurements') return db.saveMeasurements(now().measurements);
      const id = key.slice(key.indexOf(':') + 1);
      if (key.startsWith('equipment-delete:')) return db.saveEquipmentMany(now().equipment, id);
      const s = now().sessions.find((x) => x.id === id);
      return s ? db.saveSession(s) : db.deleteSession(id);
    }, key);
  }, [enqueue]);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(false), 4000);
    return () => clearTimeout(t);
  }, [savedNotice]);

  useEffect(() => {
    db.loadAll()
      .then((d) => {
        setData(d);
        setStatus('ready');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
      });
  }, []);

  /** Everything stored was just replaced or removed, so earlier failed saves no longer apply. */
  const settled = () => {
    clearUnsaved();
    setSaveError(null);
  };
  const set = (next: AppData) => {
    dataRef.current = next;
    setData(next);
  };

  const store = useMemo<Store>(
    () => ({
      status,
      error,
      data,
      saveError,
      clearSaveError: () => setSaveError(null),
      savedNotice,
      retrySaves: async () => {
        const results = await Promise.allSettled((unsavedKeys() as SaveKey[]).map(sync));
        const ok = results.every((r) => r.status === 'fulfilled') && unsavedCount() === 0;
        if (ok) {
          setSaveError(null);
          setSavedNotice(true);
        }
        return ok;
      },
      updateProfile: (fn) => {
        const prev = dataRef.current.profile;
        const p = { ...withTargetHistory(prev, fn(prev), dateKey(new Date(), localTimeZone())), updatedAt: nowIso() };
        set({ ...dataRef.current, profile: p });
        return enqueue(() => db.saveProfile(p), 'profile');
      },
      updateSettings: (patch) => {
        const s = { ...dataRef.current.settings, ...patch };
        set({ ...dataRef.current, settings: s });
        return enqueue(() => db.saveSettings(s), 'settings');
      },
      saveEquipment: (e) => {
        const item = { ...e, updatedAt: nowIso() };
        let list = dataRef.current.equipment.filter((x) => x.id !== e.id);
        if (item.active) list = list.map((x) => ({ ...x, active: false }));
        list = [...list, item];
        // Ensure exactly one active profile when any exist.
        if (!list.some((x) => x.active) && list[0]) list[0] = { ...list[0], active: true };
        set({ ...dataRef.current, equipment: list });
        return enqueue(() => db.saveEquipmentMany(list), 'equipment');
      },
      setActiveEquipment: (id) => {
        const list = dataRef.current.equipment.map((x) => ({ ...x, active: x.id === id }));
        set({ ...dataRef.current, equipment: list });
        return enqueue(() => db.saveEquipmentMany(list), 'equipment');
      },
      deleteEquipment: (id) => {
        let list = dataRef.current.equipment.filter((x) => x.id !== id);
        if (!list.some((x) => x.active) && list[0]) list = [{ ...list[0], active: true }, ...list.slice(1)];
        set({ ...dataRef.current, equipment: list });
        return enqueue(() => db.saveEquipmentMany(list, id), `equipment-delete:${id}`);
      },
      saveSession: (s) => {
        const others = dataRef.current.sessions.filter((x) => x.id !== s.id);
        set({ ...dataRef.current, sessions: [...others, s] });
        return enqueue(() => db.saveSession(s), `session:${s.id}`);
      },
      deleteSession: (id) => {
        set({ ...dataRef.current, sessions: dataRef.current.sessions.filter((x) => x.id !== id) });
        return enqueue(() => db.deleteSession(id), `session:${id}`);
      },
      saveMeasurement: (m) => {
        const list = [...dataRef.current.measurements.filter((x) => x.id !== m.id), m];
        set({ ...dataRef.current, measurements: list });
        return enqueue(() => db.saveMeasurements(list), 'measurements');
      },
      deleteMeasurement: (id) => {
        const list = dataRef.current.measurements.filter((x) => x.id !== id);
        set({ ...dataRef.current, measurements: list });
        return enqueue(() => db.saveMeasurements(list), 'measurements');
      },
      replaceAll: async (d) => {
        await enqueue(() => db.replaceAll(d)); // only update memory after the atomic write succeeds
        settled();
        set(structuredClone(d));
      },
      clearAll: async () => {
        await enqueue(() => db.clearAll());
        settled();
        set(emptyAppData());
      },
    }),
    [status, error, data, saveError, savedNotice, enqueue, sync],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

/** The XP ledger, derived from stored records (never stored itself), so it is identical after restarts and imports. */
export function useLedger(): Ledger {
  const { data } = useStore();
  return useMemo(() => buildLedger(data), [data.profile, data.sessions, data.equipment]);
}

export function useActiveEquipment(): EquipmentProfile | undefined {
  const { data } = useStore();
  return data.equipment.find((e) => e.active) ?? data.equipment[0];
}
