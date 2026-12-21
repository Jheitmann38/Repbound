import type { Measurement, MeasurementKind, MeasurementMethod, MeasurementUnit, Unit } from '../types.ts';
import { convertLoad } from '../util.ts';

// Optional body measurements (spec §9). Raw entries only: nothing is inferred, estimated from other
// entries, or fed to the coach, XP ledger, quests or avatar. Body fat and lean mass are always labelled
// as estimates; lean mass is fat-free mass, never "muscle".

export const MEASUREMENT_RULES = 'metrics-1.0.0';

export interface KindInfo {
  kind: MeasurementKind;
  label: string;
  short: string;
  units: MeasurementUnit[];
  methods: MeasurementMethod[];
  /** Plausible range per unit, to catch typos (not a health judgement). */
  range: Partial<Record<MeasurementUnit, [number, number]>>;
  note: string;
}

export const KINDS: Record<MeasurementKind, KindInfo> = {
  body_weight: {
    kind: 'body_weight',
    label: 'Body weight',
    short: 'Weight',
    units: ['lb', 'kg'],
    methods: ['scale', 'smart_scale_bia', 'other'],
    range: { lb: [40, 1000], kg: [18, 455] },
    note: 'Scale weight changes day to day with water, food and time of day.',
  },
  body_fat: {
    kind: 'body_fat',
    label: 'Estimated body fat',
    short: 'Est. body fat',
    units: ['%'],
    methods: ['smart_scale_bia', 'handheld_bia', 'calipers', 'dexa', 'other'],
    range: { '%': [2, 75] },
    note: 'An estimate from your device or method. Smart scales (BIA) vary with hydration and time of day.',
  },
  lean_mass: {
    kind: 'lean_mass',
    label: 'Estimated lean mass',
    short: 'Est. lean mass',
    units: ['lb', 'kg'],
    methods: ['smart_scale_bia', 'handheld_bia', 'dexa', 'other'],
    range: { lb: [20, 450], kg: [9, 205] },
    note: 'Lean (fat-free) mass includes water, bone and organs. It is not a measurement of muscle.',
  },
};

export const KIND_ORDER: MeasurementKind[] = ['body_weight', 'body_fat', 'lean_mass'];

export const METHOD_LABEL: Record<MeasurementMethod, string> = {
  scale: 'Scale',
  smart_scale_bia: 'Smart scale (BIA)',
  handheld_bia: 'Handheld BIA device',
  calipers: 'Skinfold calipers',
  dexa: 'DEXA scan',
  other: 'Other or not sure',
};

export const NOTE_MAX = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function realDate(key: string): boolean {
  if (!DATE_RE.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 1900;
}

export interface MeasurementInput {
  kind: MeasurementKind;
  value: number | undefined;
  unit: MeasurementUnit;
  dateKey: string;
  method: MeasurementMethod;
  note?: string;
}

/** Validates one entry. Returns plain-language problems (empty = valid). `todayKey` blocks future dates. */
export function measurementProblems(m: MeasurementInput, todayKey: string): string[] {
  const out: string[] = [];
  const info = KINDS[m.kind];
  if (!info) return ['Unknown measurement type.'];
  if (!info.units.includes(m.unit)) out.push(`${info.label} can't be recorded in ${m.unit}.`);
  if (m.value === undefined || !Number.isFinite(m.value)) out.push('Enter a number.');
  else {
    const r = info.range[m.unit];
    if (r && (m.value < r[0] || m.value > r[1])) out.push(`Enter a value between ${r[0]} and ${r[1]} ${m.unit}.`);
  }
  if (!realDate(m.dateKey)) out.push('Choose a valid date.');
  else if (m.dateKey > todayKey) out.push("The date can't be in the future.");
  if (!info.methods.includes(m.method)) out.push('Choose how it was measured.');
  if (m.note !== undefined && m.note.length > NOTE_MAX) out.push(`Keep the note under ${NOTE_MAX} characters.`);
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Backup validation for stored records (shape + the same rules as entry, without the future-date check). */
export function storedMeasurementProblems(v: unknown): string[] {
  if (!isObj(v)) return ['not an object'];
  const out: string[] = [];
  if (!isStr(v.id)) out.push('id missing');
  if (!isStr(v.timezone)) out.push('timezone missing');
  if (v.source !== 'manual') out.push('source invalid');
  if (!isStr(v.createdAt) || Number.isNaN(Date.parse(v.createdAt))) out.push('createdAt invalid');
  if (!isStr(v.updatedAt) || Number.isNaN(Date.parse(v.updatedAt))) out.push('updatedAt invalid');
  if (v.note !== undefined && typeof v.note !== 'string') out.push('note invalid');
  if (typeof v.kind !== 'string' || !(v.kind in KINDS)) return [...out, 'kind invalid'];
  const problems = measurementProblems(
    { kind: v.kind as MeasurementKind, value: typeof v.value === 'number' ? v.value : undefined, unit: v.unit as MeasurementUnit, dateKey: String(v.dateKey ?? ''), method: v.method as MeasurementMethod, ...(typeof v.note === 'string' ? { note: v.note } : {}) },
    '9999-12-31',
  );
  return [...out, ...problems];
}

/** Value in the display unit (mass kinds convert lb/kg; % is unchanged). Raw values are never rewritten. */
export function displayValue(m: Pick<Measurement, 'value' | 'unit'>, display: Unit): { value: number; unit: MeasurementUnit } {
  if (m.unit === '%') return { value: m.value, unit: '%' };
  return { value: m.unit === display ? m.value : Math.round(convertLoad(m.value, m.unit, display) * 10) / 10, unit: display };
}

export interface SeriesPoint {
  id: string;
  dateKey: string;
  value: number;
}

/**
 * Raw points of one kind on or after `fromDateKey`, oldest first, in the display unit. Several entries
 * on one day stay separate points (no averaging, no smoothing). Missing days are simply absent.
 */
export function series(list: Measurement[], kind: MeasurementKind, display: Unit, fromDateKey?: string): { unit: MeasurementUnit; points: SeriesPoint[] } {
  const unit: MeasurementUnit = KINDS[kind].units.includes('%') ? '%' : display;
  const points = list
    .filter((m) => m.kind === kind && (!fromDateKey || m.dateKey >= fromDateKey))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((m) => ({ id: m.id, dateKey: m.dateKey, value: displayValue(m, display).value }));
  return { unit, points };
}

/** Entries of one kind, newest first (the raw list the user can read, correct or remove). */
export function entriesNewestFirst(list: Measurement[], kind: MeasurementKind): Measurement[] {
  return list
    .filter((m) => m.kind === kind)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}
