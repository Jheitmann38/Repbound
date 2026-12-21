import { SCHEMA_VERSION, SESSION_STATUSES, type AppData, type EquipmentProfile, type Session } from './types.ts';
import { LIBRARY_VERSION } from './exercises.ts';
import { storedMeasurementProblems } from './progress/measurements.ts';
import { MAX_VALUE } from './util.ts';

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
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_VALUE;
const isEpoch = (v: unknown): v is number => typeof v === 'number' && v > 0 && v <= 8.64e15; // valid Date range
const opt = (ok: (v: unknown) => boolean) => (v: unknown) => v === undefined || ok(v);
const optNum = opt(isNum);
const optText = opt((v) => typeof v === 'string');
const optBool = opt((v) => typeof v === 'boolean');
const optStrArr = opt((v) => Array.isArray(v) && v.every((x) => typeof x === 'string'));
const RIR_BANDS = ['4+', '2-3', '1', '0', 'unknown'];
const SET_TYPES = ['practice', 'warmup', 'working'];
const isIso = (v: unknown) => isStr(v) && !Number.isNaN(Date.parse(v));
/** Timestamps the app writes itself (`toISOString`). History is sorted by these as text, so the shape matters. */
const isStamp = (v: unknown) => isIso(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v as string);
const isDateKey = (v: unknown) => {
  if (!isStr(v) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; // a real calendar date
};
const isLoad = (v: unknown) => isObj(v) && isNum(v.value) && v.value >= 0 && (v.unit === 'lb' || v.unit === 'kg');
const SIDES = ['left', 'right', 'both'];
const CONVENTIONS = ['per_dumbbell', 'total', 'bodyweight', 'band', 'none'];
const KINDS = ['dumbbell_fixed', 'dumbbell_adjustable', 'bench', 'band', 'support'];
const isStrArr = (v: unknown) => Array.isArray(v) && v.every(isStr);
const isIsoMap = (v: unknown) => isObj(v) && Object.values(v).every(isIso);

/**
 * F-01: the profile and settings the app reads without checks. Every required field here has existed since
 * schema v1, so supported older backups still pass; a skeleton or corrupted record is refused before anything
 * is replaced.
 */
function checkProfile(p: Record<string, unknown>, errors: string[]): void {
  const o = p.onboarding;
  if (!isObj(o) || !['not_started', 'in_progress', 'skipped', 'complete'].includes(o.status as string) || !isNum(o.step)) errors.push('profile.onboarding invalid');
  if (!['new', 'some', 'returning', 'unknown'].includes(p.experience as string)) errors.push('profile.experience invalid');
  if (!isStrArr(p.goals)) errors.push('profile.goals invalid');
  if (!isStrArr(p.priorityGroups)) errors.push('profile.priorityGroups invalid');
  if (!Array.isArray(p.restrictions) || p.restrictions.some((r) => !isObj(r) || !isStr(r.id) || (r.exerciseId !== undefined && !isStr(r.exerciseId)) || (r.source !== undefined && r.source !== 'user' && r.source !== 'pain') || !optText(r.note))) errors.push('profile.restrictions invalid');
  if (p.sessionMinutes !== undefined && (!isNum(p.sessionMinutes) || p.sessionMinutes <= 0)) errors.push('profile.sessionMinutes invalid');
  const t = p.weeklyTarget;
  if (t !== undefined && (!isObj(t) || !isNum(t.min) || !isNum(t.max) || t.min < 0 || t.max < t.min)) errors.push('profile.weeklyTarget invalid');
  if (p.painReviews !== undefined && !isIsoMap(p.painReviews)) errors.push('profile.painReviews invalid');
}

function checkSettings(st: Record<string, unknown>, errors: string[]): void {
  if (st.unit !== 'lb' && st.unit !== 'kg') errors.push('settings.unit invalid');
  if (st.theme !== 'dark' && st.theme !== 'light') errors.push('settings.theme invalid');
  if (typeof st.reduceMotion !== 'boolean') errors.push('settings.reduceMotion invalid');
  if (!isNum(st.defaultRestSec) || st.defaultRestSec < 0) errors.push('settings.defaultRestSec invalid');
  if (st.lastExportAt !== undefined && !isIso(st.lastExportAt)) errors.push('settings.lastExportAt invalid');
  if (st.storagePersisted !== undefined && st.storagePersisted !== null && typeof st.storagePersisted !== 'boolean') errors.push('settings.storagePersisted invalid');
}

/**
 * Relay 045 (Grok 040): fields every released build has always written are required; optional ones must be well
 * formed when present. Kept on purpose, never guessed or refused:
 * - an exercise ID this build doesn't know (history from another version): preserved and shown by its ID;
 * - a time zone name this browser doesn't know: only its shape is checked, nothing is computed from it;
 * - values the app itself can save: an empty workout name or band label, 0 as "max per dumbbell" or default rest, 0 or fractional reps.
 */
function checkSessionMeta(s: Record<string, unknown>, at: string, errors: string[]): void {
  if (typeof s.title !== 'string') errors.push(`${at}.title missing`);
  if (!isStr(s.timezone) || !/^[A-Za-z0-9_+\-/]+$/.test(s.timezone)) errors.push(`${at}.timezone invalid`);
  for (const k of ['createdAt', 'updatedAt'] as const) if (!isStamp(s[k])) errors.push(`${at}.${k} invalid`);
  for (const k of ['startedAt', 'endedAt'] as const) if (s[k] !== undefined && !isStamp(s[k])) errors.push(`${at}.${k} invalid`);
  for (const k of ['endReason', 'notes', 'equipmentProfileId'] as const) if (!optText(s[k])) errors.push(`${at}.${k} invalid`);
  const t = s.restTimer;
  if (t !== undefined && t !== null && (!isObj(t) || !isEpoch(t.endsAt) || !isNum(t.durationSec) || t.durationSec < 0 || !optText(t.exerciseInstanceId))) errors.push(`${at}.restTimer invalid`);
  const r = s.readiness;
  if (isObj(r) && (!optStrArr(r.painRegions) || !optStrArr(r.sorenessRegions) || !optStrArr(r.painExerciseIds))) errors.push(`${at}.readiness regions invalid`);
  const p = s.plan;
  if (p !== undefined && (!isObj(p) || !isStrArr(p.reasons) || !isStrArr(p.dropped) || !optNum(p.minutesAvailable) || !optNum(p.estimateMin) || !optText(p.rulesVersion))) errors.push(`${at}.plan invalid`);
}

const isAdvice = (c: unknown) =>
  isObj(c) && isStrArr(c.reasons) && ['unverified', 'calibrating', 'established'].includes(c.confidence as string) && opt(isLoad)(c.recommendedLoad) && opt(isLoad)(c.optionalLoad);

function checkSession(s: unknown, i: number, errors: string[]): void {
  const at = `sessions[${i}]`;
  if (!isObj(s)) return void errors.push(`${at} is not an object`);
  if (!isStr(s.id)) errors.push(`${at}.id missing`);
  if (!SESSION_STATUSES.includes(s.status as Session['status'])) errors.push(`${at}.status invalid`);
  if (!isDateKey(s.dateKey)) errors.push(`${at}.dateKey invalid`);
  checkSessionMeta(s, at, errors);
  if (s.source !== undefined && s.source !== 'manual' && s.source !== 'coach') errors.push(`${at}.source invalid`);
  if (s.mode !== undefined && s.mode !== 'guided' && s.mode !== 'list') errors.push(`${at}.mode invalid`);
  if (s.readiness !== undefined && (!isObj(s.readiness) || typeof s.readiness.skipped !== 'boolean')) errors.push(`${at}.readiness invalid`);
  if (!Array.isArray(s.exercises)) return void errors.push(`${at}.exercises missing`);
  s.exercises.forEach((e, j) => {
    const ea = `${at}.exercises[${j}]`;
    if (!isObj(e) || !isStr(e.id) || !isStr(e.exerciseId) || !Array.isArray(e.sets)) return void errors.push(`${ea} invalid`);
    if (!isNum(e.targetSets) || e.targetSets < 0 || !isNum(e.restSec) || e.restSec < 0) errors.push(`${ea} has invalid target sets or rest`);
    for (const k of ['targetRepsMin', 'targetRepsMax', 'targetSeconds'] as const) if (e[k] !== undefined && (!isNum(e[k]) || (e[k] as number) < 0)) errors.push(`${ea}.${k} invalid`);
    if (e.form !== undefined && e.form !== 'clean' && e.form !== 'breakdown') errors.push(`${ea}.form invalid`);
    if (!optText(e.note) || !optBool(e.painStopped)) errors.push(`${ea} has an invalid note or pain flag`);
    if (e.coach !== undefined && !isAdvice(e.coach)) errors.push(`${ea}.coach invalid`);
    e.sets.forEach((x, k) => {
      const sa = `${ea}.sets[${k}]`;
      if (!isObj(x) || !isStr(x.id) || typeof x.completed !== 'boolean') return void errors.push(`${sa} invalid`);
      if (!optNum(x.reps) || !optNum(x.seconds)) errors.push(`${sa} has non-numeric reps/seconds`);
      // F-01: negative values are never real logged work. Zero is kept (older builds could save it); it never counts (see isLoggedWork).
      else if ((isNum(x.reps) && x.reps < 0) || (isNum(x.seconds) && x.seconds < 0)) errors.push(`${sa} has negative reps/seconds`);
      if (!opt(isLoad)(x.load)) errors.push(`${sa}.load invalid`);
      if (!SET_TYPES.includes(x.type as string)) errors.push(`${sa}.type invalid`);
      // A side is never guessed: treating a bad one as left or both would mix up per-side history (Q13).
      if (x.side !== undefined && !SIDES.includes(x.side as string)) errors.push(`${sa}.side invalid`);
      if (!CONVENTIONS.includes(x.convention as string)) errors.push(`${sa}.convention invalid`);
      if (!optText(x.bandLabel) || !optText(x.note) || !optBool(x.pain) || !optBool(x.incomplete) || !opt(isStamp)(x.completedAt)) errors.push(`${sa} has invalid details`);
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
    if (!isObj(it) || !isStr(it.id) || !isStr(it.kind)) return void errors.push(`${at}.items[${j}] invalid`);
    if (!KINDS.includes(it.kind)) return void errors.push(`${at}.items[${j}].kind unknown`);
    if (((it.kind === 'band' || it.kind === 'support') && typeof it.label !== 'string') || (it.kind === 'band' && typeof it.anchorAvailable !== 'boolean') || (it.kind === 'bench' && (typeof it.adjustable !== 'boolean' || typeof it.inclineAvailable !== 'boolean'))) errors.push(`${at}.items[${j}] has invalid details`);
    // F-01: weights the coach steps between must be real, positive numbers.
    const w = it.kind === 'dumbbell_fixed' ? it.weights : it.kind === 'dumbbell_adjustable' && it.settings !== 'unsure' ? it.settings : undefined;
    if ((it.kind === 'dumbbell_fixed' || it.kind === 'dumbbell_adjustable') && it.unit !== 'lb' && it.unit !== 'kg') errors.push(`${at}.items[${j}].unit invalid`);
    if (w !== undefined && (!Array.isArray(w) || w.some((v) => !isNum(v) || v <= 0))) errors.push(`${at}.items[${j}] has invalid weights`);
    if (it.kind === 'dumbbell_adjustable' && it.maxPerDumbbell !== undefined && (!isNum(it.maxPerDumbbell) || it.maxPerDumbbell < 0)) errors.push(`${at}.items[${j}].maxPerDumbbell invalid`);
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
  else {
    checkProfile(data.profile, errors);
    checkGameFields(data.profile, errors);
  }
  if (!isObj(data.settings) || data.settings.id !== 'settings') errors.push('Settings missing.');
  else checkSettings(data.settings, errors);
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
