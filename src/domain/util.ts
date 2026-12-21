import type { Unit } from './types.ts';

export function uid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Fallback for very old engines; not used for security.
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export const nowIso = (): string => new Date().toISOString();

export const LB_PER_KG = 2.2046226218;

/** Convert a load to another unit for display or comparison. Raw stored values are never rewritten. */
export function convertLoad(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return from === 'kg' ? value * LB_PER_KG : value / LB_PER_KG;
}

/**
 * Largest number any field accepts, typed or imported. Far above any real entry; it only stops corrupt values
 * (e.g. 1e308) that would overflow to Infinity in totals or unit conversion.
 */
export const MAX_VALUE = 1e9;

/** Canonical comparison value in kilograms. */
export function toKg(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value / LB_PER_KG;
}

export function formatLoad(value: number, from: Unit, display: Unit): string {
  const v = convertLoad(value, from, display);
  const rounded = from === display ? v : Math.round(v * 10) / 10;
  return `${trimNum(rounded)} ${display}`;
}

export function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** Local calendar date (YYYY-MM-DD) of an instant in an IANA time zone. */
export function dateKey(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Monday-based week key for a YYYY-MM-DD date key, computed on the calendar date (DST-proof). */
export function weekStartKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = (utc.getUTCDay() + 6) % 7; // 0 = Monday
  utc.setUTCDate(utc.getUTCDate() - dow);
  return utc.toISOString().slice(0, 10);
}

/** Remaining rest in whole seconds, computed from the absolute end time. */
export function restRemainingSec(endsAt: number, now: number): number {
  const left = Math.ceil((endsAt - now) / 1000);
  return Number.isFinite(left) ? Math.max(0, left) : 0; // a corrupt end time reads as finished, never "NaN:NaN"
}

export function parseNumberList(text: string): number[] {
  const out = text
    .split(/[\s,;/]+/)
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_VALUE);
  return Array.from(new Set(out)).sort((a, b) => a - b);
}
