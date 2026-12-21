import type { Session, Side } from '../types.ts';
import { computePRs, type PrRecord } from '../coach/prs.ts';
import { getExercise } from '../exercises.ts';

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
  /** Latest date any of these records was set. */
  lastDateKey: string;
}

const ctxKg = (r: PrRecord): number => (r.context?.endsWith('kg') ? Number(r.context.slice(0, -2)) : 0);

export function exerciseRecords(sessions: Session[]): ExerciseRecords[] {
  const groups = new Map<string, ExerciseRecords>();
  for (const r of computePRs(sessions).values()) {
    const k = `${r.exerciseId}|${r.side ?? ''}`;
    let g = groups.get(k);
    if (!g) {
      g = { exerciseId: r.exerciseId, name: getExercise(r.exerciseId)?.name ?? r.exerciseId, ...(r.side ? { side: r.side } : {}), maxReps: [], maxSeconds: [], repsAtLoad: [], lastDateKey: r.dateKey };
      groups.set(k, g);
    }
    if (r.dateKey > g.lastDateKey) g.lastDateKey = r.dateKey;
    if (r.kind === 'max_load') g.maxLoad = r;
    else if (r.kind === 'max_reps') g.maxReps.push(r);
    else if (r.kind === 'max_seconds') g.maxSeconds.push(r);
    else g.repsAtLoad.push(r);
  }
  const sideOrder = (s?: Side) => (s === 'left' ? 1 : s === 'right' ? 2 : 0);
  for (const g of groups.values()) {
    g.repsAtLoad.sort((a, b) => ctxKg(b) - ctxKg(a));
    g.maxSeconds.sort((a, b) => ctxKg(b) - ctxKg(a));
    g.maxReps.sort((a, b) => (a.context ?? '').localeCompare(b.context ?? ''));
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name) || sideOrder(a.side) - sideOrder(b.side));
}
