import { SCHEMA_VERSION, SESSION_STATUSES, type AppData, type EquipmentProfile, type Session } from './types.ts';
import { LIBRARY_VERSION } from './exercises.ts';
import { storedMeasurementProblems } from './progress/measurements.ts';

export const BACKUP_FORMAT = 'repbound-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  libraryVersion: number;
  createdAt: string;
  data: AppData;
}

export interface BackupCounts {
  sessions: number;
  sets: number;
  equipmentProfiles: number;
  inProgress: number;
  measurements: number;
}

export function makeBackup(data: AppData, appVersion: string, now = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    libraryVersion: LIBRARY_VERSION,
    createdAt: now.toISOString(),
    data: structuredClone(data),
  };
}

export function serializeBackup(b: BackupFile): string {
  return JSON.stringify(b, null, 2);
}

export function countBackup(data: AppData): BackupCounts {
  return {
    sessions: data.sessions.length,
    sets: data.sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.length, 0), 0),
    equipmentProfiles: data.equipment.length,
    inProgress: data.sessions.filter((s) => s.status === 'in_progress').length,
    measurements: data.measurements?.length ?? 0,
  };
}

export type ParseResult = { ok: true; backup: BackupFile; counts: BackupCounts } | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optNum = (v: unknown) => v === undefined || isNum(v);
const RIR_BANDS = ['4+', '2-3', '1', '0', 'unknown'];

function checkSession(s: unknown, i: number, errors: string[]): void {
  const at = `sessions[${i}]`;
  if (!isObj(s)) return void errors.push(`${at} is not an object`);
  if (!isStr(s.id)) errors.push(`${at}.id missing`);
  if (!SESSION_STATUSES.includes(s.status as Session['status'])) errors.push(`${at}.status invalid`);
  if (!isStr(s.dateKey) || !/^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)) errors.push(`${at}.dateKey invalid`);
  if (s.source !== undefined && s.source !== 'manual' && s.source !== 'coach') errors.push(`${at}.source invalid`);
  if (s.mode !== undefined && s.mode !== 'guided' && s.mode !== 'list') errors.push(`${at}.mode invalid`);
  if (s.readiness !== undefined && (!isObj(s.readiness) || typeof s.readiness.skipped !== 'boolean')) errors.push(`${at}.readiness invalid`);
  if (!Array.isArray(s.exercises)) return void errors.push(`${at}.exercises missing`);
  s.exercises.forEach((e, j) => {
    const ea = `${at}.exercises[${j}]`;
    if (!isObj(e) || !isStr(e.id) || !isStr(e.exerciseId) || !Array.isArray(e.sets)) return void errors.push(`${ea} invalid`);
    if (e.form !== undefined && e.form !== 'clean' && e.form !== 'breakdown') errors.push(`${ea}.form invalid`);
    e.sets.forEach((x, k) => {
      const sa = `${ea}.sets[${k}]`;
      if (!isObj(x) || !isStr(x.id) || typeof x.completed !== 'boolean') return void errors.push(`${sa} invalid`);
      if (!optNum(x.reps) || !optNum(x.seconds)) errors.push(`${sa} has non-numeric reps/seconds`);
      if (x.load !== undefined && (!isObj(x.load) || !isNum(x.load.value) || (x.load.unit !== 'lb' && x.load.unit !== 'kg'))) errors.push(`${sa}.load invalid`);
      if (x.rir !== undefined && !RIR_BANDS.includes(x.rir as string)) errors.push(`${sa}.rir invalid`);
      if (x.form !== undefined && x.form !== 'clean') errors.push(`${sa}.form invalid`);
    });
  });
}

function checkGameFields(p: Record<string, unknown>, errors: string[]): void {
  if (p.learned !== undefined && (!isObj(p.learned) || Object.values(p.learned).some((v) => !isStr(v) || Number.isNaN(Date.parse(v))))) errors.push('profile.learned invalid');
  const c = p.equipmentConfirmation;
  if (c !== undefined && (!isObj(c) || !isStr(c.at) || typeof c.noEquipment !== 'boolean')) errors.push('profile.equipmentConfirmation invalid');
  if (p.checkIns !== undefined) {
    if (!Array.isArray(p.checkIns)) errors.push('profile.checkIns invalid');
    else p.checkIns.forEach((x, i) => {
      if (!isObj(x) || !isStr(x.id) || !isStr(x.at) || !isStr(x.dateKey) || !/^\d{4}-\d{2}-\d{2}$/.test(x.dateKey) || x.recommended !== 'recovery' || (x.source !== undefined && x.source !== 'readiness' && x.source !== 'user')) errors.push(`profile.checkIns[${i}] invalid`);
    });
  }
  // v4: avatar choices. Only the shape is checked; unknown tier numbers are ignored when shown (avatarFor).
  if (p.avatar !== undefined && (!isObj(p.avatar) || !Array.isArray(p.avatar.hidden) || p.avatar.hidden.some((t) => !isNum(t)))) errors.push('profile.avatar invalid');
  if (p.weeklyTargetHistory !== undefined && (!Array.isArray(p.weeklyTargetHistory) || p.weeklyTargetHistory.some((h) => !isObj(h) || !isStr(h.fromDateKey) || !isObj(h.target) || !isNum(h.target.min) || !isNum(h.target.max)))) errors.push('profile.weeklyTargetHistory invalid');
}

function checkEquipment(p: unknown, i: number, errors: string[]): void {
  const at = `equipment[${i}]`;
  if (!isObj(p) || !isStr(p.id) || typeof p.name !== 'string' || !Array.isArray(p.items)) return void errors.push(`${at} invalid`);
  (p.items as unknown[]).forEach((it, j) => {
    if (!isObj(it) || !isStr(it.id) || !isStr(it.kind)) errors.push(`${at}.items[${j}] invalid`);
  });
}

/** Parses and validates a backup file. Never touches stored data; callers replace only after a valid result and user confirmation. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['File is not valid JSON.'] };
  }
  const errors: string[] = [];
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) return { ok: false, errors: ['Not a Repbound backup file.'] };
  if (!isNum(raw.schemaVersion)) errors.push('Missing schema version.');
  else if (raw.schemaVersion > SCHEMA_VERSION) errors.push(`Backup schema v${raw.schemaVersion} is newer than this app supports (v${SCHEMA_VERSION}). Update the app first.`);
  else if (raw.schemaVersion < 1) errors.push('Unsupported schema version.');
  if (!isStr(raw.createdAt) || Number.isNaN(Date.parse(raw.createdAt))) errors.push('Missing or invalid creation time.');
  const data = raw.data;
  if (!isObj(data)) return { ok: false, errors: [...errors, 'Missing data section.'] };
  if (!isObj(data.profile) || data.profile.id !== 'profile') errors.push('Profile missing.');
  else checkGameFields(data.profile, errors);
  if (!isObj(data.settings) || data.settings.id !== 'settings') errors.push('Settings missing.');
  if (!Array.isArray(data.equipment)) errors.push('Equipment list missing.');
  else data.equipment.forEach((p, i) => checkEquipment(p, i, errors));
  if (!Array.isArray(data.sessions)) errors.push('Session list missing.');
  else {
    data.sessions.forEach((s, i) => checkSession(s, i, errors));
    const ids = new Set<string>();
    for (const s of data.sessions as { id?: unknown }[]) {
      if (typeof s?.id === 'string') {
        if (ids.has(s.id)) errors.push(`Duplicate session id ${s.id}`);
        ids.add(s.id);
      }
    }
    if ((data.sessions as Session[]).filter((s) => s?.status === 'in_progress').length > 1) errors.push('More than one in-progress session.');
  }
  // v5: optional body measurements. Older backups have none; when present every entry must be valid.
  if (data.measurements !== undefined) {
    if (!Array.isArray(data.measurements)) errors.push('Measurement list invalid.');
    else {
      const ids = new Set<string>();
      data.measurements.forEach((m, i) => {
        const p = storedMeasurementProblems(m);
        if (p.length) errors.push(`measurements[${i}]: ${p.join(', ')}`);
        const id = (m as { id?: unknown })?.id;
        if (typeof id === 'string') {
          if (ids.has(id)) errors.push(`Duplicate measurement id ${id}`);
          ids.add(id);
        }
      });
    }
  } else if (isNum(raw.schemaVersion) && raw.schemaVersion >= 5) errors.push('Measurement list missing.');
  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  const backup = migrateBackup(raw as unknown as BackupFile);
  return { ok: true, backup, counts: countBackup(backup.data) };
}

/**
 * Brings older data up to the current schema. v1 → v2 → v3 → v4 only added optional fields
 * (v2: readiness, plan, coach advice, effort flags, weekly target; v3: form, learned, equipment
 * confirmation, check-ins, target history; v4: avatar cosmetic choices; v5: body measurements, empty for older backups; v6: movement-level form report, absent = not reported), so older records are valid as-is. XP is never stored: it is recomputed.
 * Raw values are never rewritten.
 */
export function migrateData(data: AppData, fromVersion: number): AppData {
  if (fromVersion >= SCHEMA_VERSION) return data;
  return { ...data, sessions: data.sessions.map((s) => ({ ...s, source: s.source ?? 'manual' })), measurements: data.measurements ?? [] };
}

function migrateBackup(b: BackupFile): BackupFile {
  if (b.schemaVersion >= SCHEMA_VERSION) return b;
  return { ...b, schemaVersion: SCHEMA_VERSION, data: migrateData(b.data, b.schemaVersion) };
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `repbound-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export type { EquipmentProfile };
