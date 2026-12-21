import type { Session, Side } from '../types.ts';
import { computePRs, qualifyingSets, type PrRecord } from '../coach/prs.ts';
import { getExercise } from '../exercises.ts';
import { toKg } from '../util.ts';

// Exercise records for the Progress dashboard. A grouped view of coach/prs.ts computePRs, so the
// eligibility and comparison rules are exactly the ones used for "New records" on each workout:
// finished (completed or ended-early) sessions only; working sets that were completed, finished and
// pain-free; pain-stopped movements excluded; per exercise ID, per side, never combined; no 1RM estimates.
// Records are recomputed from raw sessions every time, so edits, deletions and restores just recompute.

export interface ExerciseRecords {
  exerciseId: string;
  name: string;
  side?: Side;
  /** Heaviest load lifted for reps (load-based exercises). */
  maxLoad?: PrRecord;
  /** Most reps (bodyweight, or per band label). */
  maxReps: PrRecord[];
  /** Longest hold (timed exercises), per load if loaded. */
  maxSeconds: PrRecord[];
  /** Most reps at each load, heaviest load first. */
  repsAtLoad: PrRecord[];
  /** Heaviest load in each rep band (spec §9 "max recorded weight at rep band"), fewest reps first. */
  loadByRepBand: RepBandRecord[];
  /** Latest date any of these records was set. */
  lastDateKey: string;
}

export interface RepBand {
  /** Lowest rep count in the band. */
  min: number;
  /** Highest rep count; undefined means "and up". */
  max?: number;
  /** 'exercise' bands come from the exercise's own rep range; 'descriptive' bands are used when it has none. */
  source: 'exercise' | 'descriptive';
  position: 'below' | 'in' | 'above';
}

/** A max_load record restricted to one rep band. `context` is `reps:<min>-<max|up>`. */
export interface RepBandRecord extends PrRecord {
  band: RepBand;
}

// Descriptive bands for loaded rep exercises with no defined range. Together they cover every rep count.
const DESCRIPTIVE: RepBand[] = [
  { min: 1, max: 5, source: 'descriptive', position: 'below' },
  { min: 6, max: 12, source: 'descriptive', position: 'in' },
  { min: 13, source: 'descriptive', position: 'above' },
];

/** Rep bands for an exercise: below / within / above its own rep range, or descriptive bands. Every rep count ≥ 1 lands in exactly one band. */
export function repBandsFor(exerciseId: string): RepBand[] {
  const r = getExercise(exerciseId)?.defaultReps;
  if (!r) return DESCRIPTIVE;
  const [lo, hi] = r;
  const out: RepBand[] = [];
  if (lo > 1) out.push({ min: 1, max: lo - 1, source: 'exercise', position: 'below' });
  out.push({ min: lo, max: hi, source: 'exercise', position: 'in' });
  out.push({ min: hi + 1, source: 'exercise', position: 'above' });
  return out;
}

export function repBandOf(exerciseId: string, reps: number): RepBand | undefined {
  return repBandsFor(exerciseId).find((b) => reps >= b.min && (b.max === undefined || reps <= b.max));
}

export const repBandLabel = (b: RepBand): string => {
  const reps = b.max === undefined ? `${b.min}+ reps` : b.min === b.max ? `${b.min} rep${b.min === 1 ? '' : 's'}` : `${b.min}–${b.max} reps`;
  const where = b.source === 'descriptive' ? 'no set range' : b.position === 'in' ? 'exercise range' : `${b.position} exercise range`;
  return `${reps} (${where})`;
};

const finished = (s: Session) => s.status === 'completed' || s.status === 'partial';

/**
 * Heaviest load per exercise, side and rep band. Same eligibility as computePRs (qualifyingSets on
 * finished sessions, oldest first) and the same rounded-kg comparison, so a tie keeps the earliest set.
 * Only loaded rep sets; bodyweight, band and timed sets have no load to compare.
 */
export function repBandRecords(sessions: Session[]): Map<string, RepBandRecord> {
  const best = new Map<string, RepBandRecord>();
  const sorted = sessions.filter(finished).sort((a, b) => (a.endedAt ?? a.updatedAt).localeCompare(b.endedAt ?? b.updatedAt));
  for (const s of sorted) {
    for (const { exerciseId, set } of qualifyingSets(s)) {
      const def = getExercise(exerciseId);
      if (!def || def.metric !== 'reps' || !set.load || !set.reps) continue;
      const band = repBandOf(exerciseId, set.reps);
      if (!band) continue;
      const value = Math.round(toKg(set.load.value, set.load.unit) * 100) / 100;
      const context = `reps:${band.min}-${band.max ?? 'up'}`;
      const k = `${exerciseId}|${set.side ?? ''}|${context}`;
      const prev = best.get(k);
      if (!prev || value > prev.value) {
        best.set(k, { exerciseId, kind: 'max_load', ...(set.side ? { side: set.side } : {}), context, value, set, sessionId: s.id, dateKey: s.dateKey, unverified: !set.rir || set.rir === 'unknown', band });
      }
    }
  }
  return best;
}

const ctxKg = (r: PrRecord): number => (r.context?.endsWith('kg') ? Number(r.context.slice(0, -2)) : 0);

export function exerciseRecords(sessions: Session[]): ExerciseRecords[] {
  const groups = new Map<string, ExerciseRecords>();
  for (const r of computePRs(sessions).values()) {
    const k = `${r.exerciseId}|${r.side ?? ''}`;
    let g = groups.get(k);
    if (!g) {
      g = { exerciseId: r.exerciseId, name: getExercise(r.exerciseId)?.name ?? r.exerciseId, ...(r.side ? { side: r.side } : {}), maxReps: [], maxSeconds: [], repsAtLoad: [], loadByRepBand: [], lastDateKey: r.dateKey };
      groups.set(k, g);
    }
    if (r.dateKey > g.lastDateKey) g.lastDateKey = r.dateKey;
    if (r.kind === 'max_load') g.maxLoad = r;
    else if (r.kind === 'max_reps') g.maxReps.push(r);
    else if (r.kind === 'max_seconds') g.maxSeconds.push(r);
    else g.repsAtLoad.push(r);
  }
  for (const r of repBandRecords(sessions).values()) {
    const g = groups.get(`${r.exerciseId}|${r.side ?? ''}`);
    if (!g) continue; // cannot happen: every loaded rep set also yields a max_load record
    g.loadByRepBand.push(r);
    if (r.dateKey > g.lastDateKey) g.lastDateKey = r.dateKey;
  }
  const sideOrder = (s?: Side) => (s === 'left' ? 1 : s === 'right' ? 2 : 0);
  for (const g of groups.values()) {
    g.repsAtLoad.sort((a, b) => ctxKg(b) - ctxKg(a));
    g.maxSeconds.sort((a, b) => ctxKg(b) - ctxKg(a));
    g.loadByRepBand.sort((a, b) => a.band.min - b.band.min);
    g.maxReps.sort((a, b) => (a.context ?? '').localeCompare(b.context ?? ''));
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name) || sideOrder(a.side) - sideOrder(b.side));
}
