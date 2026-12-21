import type { MuscleGroup, Session } from '../types.ts';
import { getExercise, MUSCLE_LABEL } from '../exercises.ts';
import { isEligibleSet } from './ledger.ts';

// Phase 3 Part 2B: muscle-group training effort (spec §8).
// Game progress from recorded, eligible training. It is NOT a measurement or prediction of muscle size,
// strength or body change, and it never feeds XP, ranks, quests or the coach.
//
// Calculation (rules `effort-1.0.0`):
// - Counted sets: finished sessions (completed or ended early; stopped sessions don't count), working sets
//   that were logged complete. Warm-ups, practice sets, pain-flagged sets and every set of a movement
//   stopped for pain never count (the same eligibility as XP, minus practice sets).
// - Each counted set adds 1 effort point to each primary muscle group of its exercise and 0.5 to each
//   secondary group. A one-side set (left or right) counts half, so a left + right pair counts as one set.
// - Load, reps and volume are ignored: a set is a set. More weight never means more effort points.
// - Stage comes from all-time points; the last 28 days are shown as text only.

export const EFFORT_RULES_VERSION = 'effort-1.0.0';
export const PRIMARY_POINTS = 1;
export const SECONDARY_POINTS = 0.5;
export const RECENT_DAYS = 28;

export const MUSCLE_ORDER: readonly MuscleGroup[] = [
  'chest', 'shoulders', 'back', 'traps', 'biceps', 'triceps', 'forearms_grip', 'abs_core', 'glutes', 'quads', 'hamstrings', 'calves',
];

/** Stage thresholds in all-time effort points. Forge-themed names; symbolic, not physiological grades. */
export const EFFORT_STAGES: readonly { stage: number; name: string; minPoints: number }[] = [
  { stage: 0, name: 'Unlit', minPoints: 0 },
  { stage: 1, name: 'Spark', minPoints: 0.5 },
  { stage: 2, name: 'Ember', minPoints: 10 },
  { stage: 3, name: 'Flame', minPoints: 30 },
  { stage: 4, name: 'Blaze', minPoints: 75 },
  { stage: 5, name: 'Forged', minPoints: 150 },
];
export const MAX_STAGE = 5;

export interface MuscleEffort {
  group: MuscleGroup;
  label: string;
  points: number;
  recentPoints: number;
  stage: number;
  stageName: string;
  /** Points needed for the next stage (undefined at the top stage). */
  nextAt?: number;
}

export interface EffortProfile {
  rulesVersion: string;
  groups: MuscleEffort[];
  countedSets: number;
  /** True when no eligible set has been recorded yet. */
  empty: boolean;
}

export function stageFor(points: number): { stage: number; name: string; nextAt?: number } {
  let cur = EFFORT_STAGES[0]!;
  for (const s of EFFORT_STAGES) if (points >= s.minPoints) cur = s;
  const next = EFFORT_STAGES[cur.stage + 1];
  return { stage: cur.stage, name: cur.name, ...(next ? { nextAt: next.minPoints } : {}) };
}

const finished = (s: Session) => s.status === 'completed' || s.status === 'partial';

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Pure: same sessions and date → same profile. `todayKey` is the local date (YYYY-MM-DD) for the 28-day window. */
export function buildEffort(sessions: readonly Session[], todayKey: string): EffortProfile {
  const all = new Map<MuscleGroup, number>(MUSCLE_ORDER.map((g) => [g, 0]));
  const recent = new Map<MuscleGroup, number>(MUSCLE_ORDER.map((g) => [g, 0]));
  let countedSets = 0;
  for (const s of sessions) {
    if (!finished(s)) continue;
    const age = daysBetween(s.dateKey, todayKey);
    const isRecent = age >= 0 && age < RECENT_DAYS;
    for (const inst of s.exercises) {
      const def = getExercise(inst.exerciseId);
      if (!def) continue;
      for (const x of inst.sets) {
        if (x.type !== 'working' || !isEligibleSet(inst, x)) continue;
        const share = x.side === 'left' || x.side === 'right' ? 0.5 : 1;
        countedSets += share;
        const add = (g: MuscleGroup, pts: number) => {
          all.set(g, (all.get(g) ?? 0) + pts * share);
          if (isRecent) recent.set(g, (recent.get(g) ?? 0) + pts * share);
        };
        for (const g of def.primary) add(g, PRIMARY_POINTS);
        for (const g of def.secondary) if (!def.primary.includes(g)) add(g, SECONDARY_POINTS);
      }
    }
  }
  const groups = MUSCLE_ORDER.map((group) => {
    const points = all.get(group) ?? 0;
    const st = stageFor(points);
    return { group, label: MUSCLE_LABEL[group], points, recentPoints: recent.get(group) ?? 0, stage: st.stage, stageName: st.name, ...(st.nextAt !== undefined ? { nextAt: st.nextAt } : {}) };
  });
  return { rulesVersion: EFFORT_RULES_VERSION, groups, countedSets, empty: countedSets === 0 };
}

/** Readable number: whole or one decimal (half points). */
export const fmtPoints = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Plain-text equivalent of one group's meter, for screen readers and the text list. */
export function effortText(g: MuscleEffort): string {
  const next = g.nextAt !== undefined ? `, ${fmtPoints(g.nextAt - g.points)} to ${EFFORT_STAGES[g.stage + 1]!.name}` : ', top stage';
  return `${g.label}: ${g.stageName} (stage ${g.stage} of ${MAX_STAGE}), ${fmtPoints(g.points)} effort points${next}; ${fmtPoints(g.recentPoints)} in the last ${RECENT_DAYS} days`;
}
