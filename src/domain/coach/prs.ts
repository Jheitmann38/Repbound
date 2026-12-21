import type { Session, SetRecord, Side } from '../types.ts';
import { getExercise } from '../exercises.ts';
import { toKg } from '../util.ts';
import { hasBreakdown } from '../form.ts';
import { isLoggedWork } from '../work.ts';

// Personal records (spec §9). Computed only from completed, comparable working sets:
// warm-ups, practice sets, sets the user couldn't finish, movements stopped for pain and movements where the user
// reported that form broke down (v6) never count.
// Records stay per exercise ID, per side and per kind; per-side loads are never combined. No 1RM estimates.

export type PrKind = 'max_load' | 'reps_at_load' | 'max_reps' | 'max_seconds';

export interface PrRecord {
  exerciseId: string;
  kind: PrKind;
  side?: Side;
  /** Context key: load (kg, rounded) for reps_at_load / timed carries, band label for bands. */
  context?: string;
  value: number;
  set: SetRecord;
  sessionId: string;
  dateKey: string;
  /** Effort wasn't recorded for this set, so form/effort is unverified. */
  unverified: boolean;
}

const finished = (s: Session) => s.status === 'completed' || s.status === 'partial';

export function qualifyingSets(s: Session): { exerciseId: string; set: SetRecord }[] {
  const out: { exerciseId: string; set: SetRecord }[] = [];
  for (const e of s.exercises) {
    if (e.painStopped || hasBreakdown(e)) continue;
    for (const x of e.sets) {
      if (!isLoggedWork(x) || x.type !== 'working' || x.incomplete || x.pain) continue;
      out.push({ exerciseId: e.exerciseId, set: x });
    }
  }
  return out;
}

function candidates(exerciseId: string, x: SetRecord): { kind: PrKind; context?: string; value: number }[] {
  const def = getExercise(exerciseId);
  if (!def) return [];
  const out: { kind: PrKind; context?: string; value: number }[] = [];
  const loadKg = x.load ? Math.round(toKg(x.load.value, x.load.unit) * 100) / 100 : undefined;
  if (def.metric === 'time') {
    if (x.seconds) out.push({ kind: 'max_seconds', ...(loadKg !== undefined ? { context: `${loadKg}kg` } : {}), value: x.seconds });
    return out;
  }
  if (!x.reps) return out;
  if (loadKg !== undefined) {
    out.push({ kind: 'max_load', value: loadKg });
    out.push({ kind: 'reps_at_load', context: `${loadKg}kg`, value: x.reps });
  } else if (def.convention === 'band') out.push({ kind: 'max_reps', context: x.bandLabel ?? 'band', value: x.reps });
  else out.push({ kind: 'max_reps', value: x.reps });
  return out;
}

const key = (exerciseId: string, kind: PrKind, side?: Side, context?: string) => `${exerciseId}|${kind}|${side ?? ''}|${context ?? ''}`;

/** Best records over all finished sessions. */
export function computePRs(sessions: Session[]): Map<string, PrRecord> {
  const best = new Map<string, PrRecord>();
  const sorted = sessions.filter(finished).sort((a, b) => (a.endedAt ?? a.updatedAt).localeCompare(b.endedAt ?? b.updatedAt));
  for (const s of sorted) {
    for (const { exerciseId, set } of qualifyingSets(s)) {
      for (const c of candidates(exerciseId, set)) {
        const k = key(exerciseId, c.kind, set.side, c.context);
        const prev = best.get(k);
        if (!prev || c.value > prev.value) {
          best.set(k, { exerciseId, kind: c.kind, ...(set.side ? { side: set.side } : {}), ...(c.context ? { context: c.context } : {}), value: c.value, set, sessionId: s.id, dateKey: s.dateKey, unverified: !set.rir || set.rir === 'unknown' });
        }
      }
    }
  }
  return best;
}

/**
 * New records set in `session` compared with everything finished before it.
 * A first-ever exposure is a baseline, not a record (no PR spam on day one).
 * Records are deterministic and idempotent: recomputing returns the same list.
 */
export function newPRs(session: Session, all: Session[]): PrRecord[] {
  if (!finished(session)) return [];
  const end = session.endedAt ?? session.updatedAt;
  const before = all.filter((s) => s.id !== session.id && finished(s) && (s.endedAt ?? s.updatedAt) < end);
  const prior = computePRs(before);
  const seen = new Set(before.flatMap((s) => qualifyingSets(s).map((q) => q.exerciseId)));
  const mine = new Map<string, PrRecord>();
  for (const { exerciseId, set } of qualifyingSets(session)) {
    if (!seen.has(exerciseId)) continue;
    for (const c of candidates(exerciseId, set)) {
      const k = key(exerciseId, c.kind, set.side, c.context);
      const p = prior.get(k);
      // reps_at_load only counts when that exact load was done before; otherwise max_load covers it.
      if (!p) continue;
      if (c.value > p.value && (!mine.has(k) || c.value > mine.get(k)!.value)) {
        mine.set(k, { exerciseId, kind: c.kind, ...(set.side ? { side: set.side } : {}), ...(c.context ? { context: c.context } : {}), value: c.value, set, sessionId: session.id, dateKey: session.dateKey, unverified: !set.rir || set.rir === 'unknown' });
      }
    }
  }
  return [...mine.values()];
}
