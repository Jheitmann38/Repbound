import type { Profile, Session } from '../types.ts';
import { weekStartKey } from '../util.ts';
import { targetForWeek } from '../game/ledger.ts';
import { hasLoggedWork } from '../work.ts';

// Weekly training consistency (spec §4, §9). Read-only view of raw sessions.
// Same counting rule as the Today weekly card (coach/schedule.ts weekStatus): finished sessions
// (completed or ended early) count; stopped sessions don't; several sessions on one local date
// are one training day. No streaks, no penalties, nothing is fed back into XP or the coach.

export const RANGE_WEEKS = [4, 12, 26] as const;
export type RangeWeeks = (typeof RANGE_WEEKS)[number];

// Finished (completed or ended early) with at least one set of logged work (F-03: zero reps isn't a training day).
const finished = (s: Session) => (s.status === 'completed' || s.status === 'partial') && hasLoggedWork(s);

/** YYYY-MM-DD plus whole days, on the calendar (DST-proof). */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** First day (a Monday) of the window of `weeks` calendar weeks ending with the current week. */
export function rangeStart(todayKey: string, weeks: number): string {
  return addDays(weekStartKey(todayKey), -7 * (weeks - 1));
}

export interface WeekRow {
  weekKey: string;
  trainingDays: number;
  completed: number;
  endedEarly: number;
  /** Weekly target that applied that week (target changes apply forward only), if one was set. */
  target?: { min: number; max: number };
}

export interface Consistency {
  weeks: WeekRow[];
  fromKey: string;
  totalDays: number;
  weeksWithTraining: number;
  /** Average training days per week over the window, one decimal. */
  averagePerWeek: number;
}

export function consistency(sessions: Session[], profile: Profile, todayKey: string, weeks: number): Consistency {
  const fromKey = rangeStart(todayKey, weeks);
  const rows: WeekRow[] = [];
  for (let i = 0; i < weeks; i++) {
    const weekKey = addDays(fromKey, 7 * i);
    const inWeek = sessions.filter((s) => finished(s) && s.dateKey <= todayKey && weekStartKey(s.dateKey) === weekKey);
    const t = targetForWeek(profile, weekKey)?.target;
    rows.push({
      weekKey,
      trainingDays: new Set(inWeek.map((s) => s.dateKey)).size,
      completed: inWeek.filter((s) => s.status === 'completed').length,
      endedEarly: inWeek.filter((s) => s.status === 'partial').length,
      ...(t ? { target: { min: t.min, max: t.max } } : {}),
    });
  }
  const totalDays = rows.reduce((n, r) => n + r.trainingDays, 0);
  return {
    weeks: rows,
    fromKey,
    totalDays,
    weeksWithTraining: rows.filter((r) => r.trainingDays > 0).length,
    averagePerWeek: Math.round((totalDays / weeks) * 10) / 10,
  };
}
