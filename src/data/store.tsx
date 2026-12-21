import { trackWrite } from './writes.ts';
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
  saveError: string | null;
  clearSaveError(): void;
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
  const [saveError, setSaveError] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  // Writes run strictly in order so a later edit can never be overwritten by an earlier one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const enqueue = useCallback((fn: () => Promise<void>) => {
    const p = queue.current.then(fn).catch((e: unknown) => {
      setSaveError(e instanceof Error && e.name === 'QuotaExceededError' ? 'Storage is full. Export a backup and free space.' : 'Could not save the last change on this device. Try again; export a backup if this continues.');
      throw e;
    });
    queue.current = p.catch(() => undefined);
    return trackWrite(p);
  }, []);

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
      updateProfile: (fn) => {
        const prev = dataRef.current.profile;
        const p = { ...withTargetHistory(prev, fn(prev), dateKey(new Date(), localTimeZone())), updatedAt: nowIso() };
        set({ ...dataRef.current, profile: p });
        return enqueue(() => db.saveProfile(p));
      },
      updateSettings: (patch) => {
        const s = { ...dataRef.current.settings, ...patch };
        set({ ...dataRef.current, settings: s });
        return enqueue(() => db.saveSettings(s));
      },
      saveEquipment: (e) => {
        const item = { ...e, updatedAt: nowIso() };
        let list = dataRef.current.equipment.filter((x) => x.id !== e.id);
        if (item.active) list = list.map((x) => ({ ...x, active: false }));
        list = [...list, item];
        // Ensure exactly one active profile when any exist.
        if (!list.some((x) => x.active) && list[0]) list[0] = { ...list[0], active: true };
        set({ ...dataRef.current, equipment: list });
        return enqueue(() => db.saveEquipmentMany(list));
      },
      setActiveEquipment: (id) => {
        const list = dataRef.current.equipment.map((x) => ({ ...x, active: x.id === id }));
        set({ ...dataRef.current, equipment: list });
        return enqueue(() => db.saveEquipmentMany(list));
      },
      deleteEquipment: (id) => {
        let list = dataRef.current.equipment.filter((x) => x.id !== id);
        if (!list.some((x) => x.active) && list[0]) list = [{ ...list[0], active: true }, ...list.slice(1)];
        set({ ...dataRef.current, equipment: list });
        return enqueue(async () => {
          await db.deleteEquipment(id);
          await db.saveEquipmentMany(list);
        });
      },
      saveSession: (s) => {
        const others = dataRef.current.sessions.filter((x) => x.id !== s.id);
        set({ ...dataRef.current, sessions: [...others, s] });
        return enqueue(() => db.saveSession(s));
      },
      deleteSession: (id) => {
        set({ ...dataRef.current, sessions: dataRef.current.sessions.filter((x) => x.id !== id) });
        return enqueue(() => db.deleteSession(id));
      },
      saveMeasurement: (m) => {
        const list = [...dataRef.current.measurements.filter((x) => x.id !== m.id), m];
        set({ ...dataRef.current, measurements: list });
        return enqueue(() => db.saveMeasurements(list));
      },
      deleteMeasurement: (id) => {
        const list = dataRef.current.measurements.filter((x) => x.id !== id);
        set({ ...dataRef.current, measurements: list });
        return enqueue(() => db.saveMeasurements(list));
      },
      replaceAll: async (d) => {
        await enqueue(() => db.replaceAll(d)); // only update memory after the atomic write succeeds
        set(structuredClone(d));
      },
      clearAll: async () => {
        await enqueue(() => db.clearAll());
        set(emptyAppData());
      },
    }),
    [status, error, data, saveError, enqueue],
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
