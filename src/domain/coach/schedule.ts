import type { Experience, Profile, Session } from '../types.ts';
import { weekStartKey } from '../util.ts';
import { CONFIG } from './rules.ts';
import { hasLoggedWork } from '../work.ts';

// Weekly rhythm and breaks (spec §6.1, §6.5). Flexible targets, no make-up volume, no penalties.

export interface WeeklyTarget {
  min: number;
  max: number;
}

export interface TargetOption {
  id: string;
  label: string;
  target: WeeklyTarget;
  note: string;
}

export const TARGET_OPTIONS: TargetOption[] = [
  { id: '2', label: '2 a week', target: { min: 2, max: 2 }, note: 'Easiest to fit in. Every session still trains the whole body.' },
  { id: '2-3', label: '2–3 a week', target: { min: 2, max: 3 }, note: 'Flexible: aim for 2, add a 3rd when you have time and feel recovered.' },
  { id: '3', label: '3 a week', target: { min: 3, max: 3 }, note: 'The classic full-body rhythm, ideally with a rest day between.' },
  { id: '4', label: '4 a week', target: { min: 4, max: 4 }, note: 'For experienced lifters with good recovery. Four full-body days is a lot; rest days still matter.' },
];

/** Recommended option by stated experience: beginners start flexible, experienced lifters can choose more. */
export function recommendedTargetId(experience: Experience): string {
  switch (experience) {
    case 'some':
      return '3';
    case 'returning':
      return '2-3';
    default:
      return '2-3';
  }
}

export const targetId = (t: WeeklyTarget | undefined): string | undefined =>
  t ? TARGET_OPTIONS.find((o) => o.target.min === t.min && o.target.max === t.max)?.id : undefined;

export function targetLabel(t: WeeklyTarget | undefined): string {
  if (!t) return 'not set';
  return t.min === t.max ? `${t.min} a week` : `${t.min}–${t.max} a week`;
}

// Finished (completed or ended early) with at least one set of logged work (F-03: zero reps isn't a training day).
const finished = (s: Session) => (s.status === 'completed' || s.status === 'partial') && hasLoggedWork(s);

/** Whole calendar days between two YYYY-MM-DD keys (DST-proof: computed on dates, not instants). */
export function daysBetween(a: string, b: string): number {
  const t = (k: string) => {
    const [y, m, d] = k.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

export interface WeekStatus {
  weekKey: string;
  done: number;
  target?: WeeklyTarget;
  met: boolean;
  lastDateKey?: string;
  daysSinceLast?: number;
  trainedYesterday: boolean;
  returning: boolean;
  completedTotal: number;
}

export function weekStatus(sessions: Session[], profile: Profile, todayKey: string): WeekStatus {
  const done = sessions.filter(finished);
  const weekKey = weekStartKey(todayKey);
  // Count training days, not sessions: two short sessions on one day are one training day.
  const days = new Set(done.filter((s) => weekStartKey(s.dateKey) === weekKey).map((s) => s.dateKey));
  const lastDateKey = done.map((s) => s.dateKey).sort().pop();
  const daysSinceLast = lastDateKey ? daysBetween(lastDateKey, todayKey) : undefined;
  return {
    weekKey,
    done: days.size,
    ...(profile.weeklyTarget ? { target: profile.weeklyTarget } : {}),
    // Flexible target: the minimum meets it (product decision 2026-12-20). A session up to the max is still within plan.
    met: !!profile.weeklyTarget && days.size >= profile.weeklyTarget.min,
    ...(lastDateKey ? { lastDateKey } : {}),
    ...(daysSinceLast !== undefined ? { daysSinceLast } : {}),
    trainedYesterday: daysSinceLast === 1,
    returning: daysSinceLast !== undefined && daysSinceLast >= CONFIG.breakDays,
    completedTotal: done.length,
  };
}

/** Next full-body template: alternate A/B from the last coach session so key lifts repeat each week. */
export function nextTemplate(sessions: Session[]): 'A' | 'B' {
  const last = sessions
    .filter((s) => finished(s) && s.plan && (s.plan.template === 'A' || s.plan.template === 'B'))
    .sort((a, b) => (b.endedAt ?? b.updatedAt).localeCompare(a.endedAt ?? a.updatedAt))[0];
  return last?.plan?.template === 'A' ? 'B' : 'A';
}
