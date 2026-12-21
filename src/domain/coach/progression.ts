import type { EquipmentProfile, ExerciseInstance, Readiness, RirBand, Session, SetRecord, Unit } from '../types.ts';
import type { ExerciseDefinition } from '../exercises.ts';
import { knownDumbbellLoads } from '../equipment.ts';
import { convertLoad, toKg } from '../util.ts';
import { CONFIG, RULES_VERSION, type ReasonCode } from './rules.ts';
import { wasPoorDay, type ReadinessAssessment } from './readiness.ts';
import { allClean, hasBreakdown } from '../form.ts';
import { isLoggedWork } from '../work.ts';

// Per-exercise progression (spec §6.3–6.4). Pure: same inputs, same output.
// Only completed working sets from the same exercise ID are compared; warm-ups never count,
// practice sets only inform calibration, and a missed day is never a failure.

export type Action = 'calibrate' | 'increase_load' | 'add_reps' | 'add_time' | 'hold' | 'reduce';
export type Confidence = 'unverified' | 'calibrating' | 'established';

export interface Load {
  value: number;
  unit: Unit;
}

export interface Recommendation {
  exerciseId: string;
  rulesVersion: string;
  action: Action;
  reasons: ReasonCode[];
  confidence: Confidence;
  /** Weight to use (per dumbbell or total, per the exercise convention). Undefined when unknown. */
  load?: Load;
  /** A heavier available weight the user may pick instead (large jump). Never applied automatically. */
  optionalLoad?: Load;
  repsMin?: number;
  repsMax?: number;
  /** Suggested total clean reps across working sets (rep progression). */
  repTotalTarget?: number;
  seconds?: number;
  practiceSet: boolean;
  bandLabel?: string;
  /** Setup description carried forward (e.g. push-up support height). */
  setupNote?: string;
  /** Effective per-set results of the last comparable session (weaker side for unilateral). */
  lastValues?: number[];
  inputs: { exposures: number; lastDateKey?: string; lastSets?: string; tier: ReadinessAssessment['tier'] };
}

export interface Exposure {
  sessionId: string;
  dateKey: string;
  endedAt: string;
  status: Session['status'];
  readiness?: Readiness;
  inst: ExerciseInstance;
}

export const isLoaded = (d: ExerciseDefinition) => d.convention === 'per_dumbbell' || d.convention === 'total';

/**
 * Finished sessions (newest first) that include this exact exercise ID. Variants never merge (Q11).
 * Progression reads completed and partial ("ended early, save what I did") workouts only. An abandoned
 * workout never moves the coach either way (F-02), as it already counts for nothing in records, XP and
 * consistency. Pain is the exception: `includeAbandoned` lets the pain check see a pain stop in any workout.
 */
export function exposuresOf(sessions: Session[], exerciseId: string, excludeSessionId?: string, opts: { includeAbandoned?: boolean } = {}): Exposure[] {
  const out: Exposure[] = [];
  const done = sessions
    .filter((s) => s.id !== excludeSessionId && (s.status === 'completed' || s.status === 'partial' || (opts.includeAbandoned === true && s.status === 'abandoned')))
    .sort((a, b) => (b.endedAt ?? b.updatedAt).localeCompare(a.endedAt ?? a.updatedAt));
  for (const s of done) {
    const inst = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!inst) continue;
    if (!inst.painStopped && !inst.sets.some(isLoggedWork)) continue;
    out.push({ sessionId: s.id, dateKey: s.dateKey, endedAt: s.endedAt ?? s.updatedAt, status: s.status, ...(s.readiness ? { readiness: s.readiness } : {}), inst });
  }
  return out;
}

// A completed 0-rep/0-second set from an older build is not work: it reads as a missing set (hold), never as a failure (F-03).
const working = (sets: SetRecord[]) => sets.filter((x) => isLoggedWork(x) && x.type === 'working');

/** Known loads in the unit that matches the exercise history (or the preferred unit). Never inferred. */
export function loadsFor(equipment: EquipmentProfile | undefined, unit: Unit): { unit: Unit; loads: number[] } {
  const same = knownDumbbellLoads(equipment, unit);
  if (same.length) return { unit, loads: same };
  const other: Unit = unit === 'lb' ? 'kg' : 'lb';
  const alt = knownDumbbellLoads(equipment, other);
  return alt.length ? { unit: other, loads: alt } : { unit, loads: [] };
}

/** True when stepping from `from` to `to` exceeds the guardrail (10% or 5 lb per dumbbell, whichever is stricter). */
export function isLargeJump(from: number, to: number, unit: Unit): boolean {
  const capAbs = convertLoad(CONFIG.jumpMaxLb, 'lb', unit);
  const cap = Math.min(from * CONFIG.jumpMaxFraction, capAbs);
  return to - from > cap + 1e-9;
}

const nextUp = (loads: number[], v: number) => loads.find((w) => w > v + 1e-9);
const nextDown = (loads: number[], v: number) => [...loads].reverse().find((w) => w < v - 1e-9);

/** A converted load matches a listed weight when it is within this fraction of that listed weight. */
const LOAD_MATCH_FRACTION = 0.015;

/**
 * A logged load expressed in the equipment's unit (Q20, F-06). A converted value within 1.5% of a listed
 * weight is that weight (6.8 kg is the 15 lb dumbbell, not 14.99 lb), so "next weight up" never lands on
 * the same dumbbell. When several listed weights are that close, the nearest one wins whatever the list
 * order (45.36 kg is 100 lb, not 99); an exact tie takes the lighter, the conservative choice. With no
 * match the plain conversion is used. Same-unit loads and raw logged values are never changed.
 */
export function inEquipmentUnit(load: Load, unit: Unit, loads: number[]): number {
  if (load.unit === unit) return load.value;
  const v = convertLoad(load.value, load.unit, unit);
  if (!Number.isFinite(v)) return v; // NaN compares false with everything, so it must never reach the match below (Grok 044)
  let best: number | undefined;
  for (const w of loads) {
    const gap = Math.abs(w - v);
    if (!(gap <= w * LOAD_MATCH_FRACTION)) continue; // also skips a non-finite listed weight
    // Distances within 1e-9 count as equal, so conversion rounding can't decide a tie.
    const diff = best === undefined ? -1 : gap - Math.abs(best - v);
    if (diff < -1e-9 || (diff <= 1e-9 && w < best!)) best = w;
  }
  return best ?? v;
}

/**
 * Effective per-set results. For unilateral movements each set index takes the weaker side,
 * so progression follows the more conservative side (Q13). Sides are never summed.
 */
function effective(def: ExerciseDefinition, sets: SetRecord[]): { values: number[]; sidesDiffer: boolean; loads: (Load | undefined)[]; rirs: (RirBand | undefined)[]; incomplete: boolean } {
  const metric = (x: SetRecord) => (def.metric === 'time' ? x.seconds : x.reps) ?? 0;
  if (!def.unilateral) {
    return { values: sets.map(metric), sidesDiffer: false, loads: sets.map((x) => x.load), rirs: sets.map((x) => x.rir), incomplete: sets.some((x) => x.incomplete) };
  }
  const left = sets.filter((x) => x.side !== 'right');
  const right = sets.filter((x) => x.side === 'right');
  const n = Math.min(left.length, right.length);
  const values: number[] = [];
  const loads: (Load | undefined)[] = [];
  const rirs: (RirBand | undefined)[] = [];
  let sidesDiffer = left.length !== right.length;
  for (let i = 0; i < n; i++) {
    const l = left[i]!;
    const r = right[i]!;
    if (metric(l) !== metric(r)) sidesDiffer = true;
    values.push(Math.min(metric(l), metric(r)));
    const ll = l.load;
    const rl = r.load;
    loads.push(ll && rl ? (ll.value <= rl.value ? ll : rl) : ll ?? rl);
    rirs.push(worseRir(l.rir, r.rir));
  }
  return { values, sidesDiffer, loads, rirs, incomplete: sets.some((x) => x.incomplete) };
}

const RIR_RANK: Record<RirBand, number> = { '0': 0, '1': 1, '2-3': 2, '4+': 3, unknown: -1 };
function worseRir(a?: RirBand, b?: RirBand): RirBand | undefined {
  if (!a || a === 'unknown') return a ?? b;
  if (!b || b === 'unknown') return b ?? a;
  return RIR_RANK[a] <= RIR_RANK[b] ? a : b;
}

function summarize(def: ExerciseDefinition, sets: SetRecord[]): string {
  return sets
    .map((x) => {
      const side = x.side && x.side !== 'both' ? `${x.side[0]!.toUpperCase()} ` : '';
      const load = x.load ? `${x.load.value}${x.load.unit}×` : x.bandLabel ? `${x.bandLabel}×` : '';
      return side + load + (def.metric === 'time' ? `${x.seconds ?? 0}s` : `${x.reps ?? 0}`);
    })
    .join(', ');
}

export interface RecommendContext {
  sessions: Session[];
  equipment: EquipmentProfile | undefined;
  unit: Unit;
  assessment: ReadinessAssessment;
  /** Session-level return after a break (≥ CONFIG.breakDays without training). */
  returning?: boolean;
  excludeSessionId?: string;
}

export function recommend(def: ExerciseDefinition, ctx: RecommendContext): Recommendation {
  const exps = exposuresOf(ctx.sessions, def.id, ctx.excludeSessionId);
  const last = exps[0];
  const baseRange: [number, number] | undefined = def.metric === 'reps' ? def.defaultReps : undefined;
  const lastMin = last?.inst.targetRepsMin ?? baseRange?.[0];
  const lastMax = last?.inst.targetRepsMax ?? baseRange?.[1];
  const loadedEx = isLoaded(def);
  const historyUnit = last ? working(last.inst.sets).find((x) => x.load)?.load?.unit ?? last.inst.sets.find((x) => x.load)?.load?.unit : undefined;
  const { unit, loads } = loadsFor(ctx.equipment, historyUnit ?? ctx.unit);
  const lastBand = last?.inst.sets.find((x) => x.completed && x.bandLabel)?.bandLabel;
  const setupNote = last?.inst.note;

  const rec: Recommendation = {
    exerciseId: def.id,
    rulesVersion: RULES_VERSION,
    action: 'hold',
    reasons: [],
    confidence: 'unverified',
    practiceSet: false,
    ...(lastMin !== undefined ? { repsMin: lastMin } : {}),
    ...(lastMax !== undefined ? { repsMax: lastMax } : {}),
    ...(def.metric === 'time' ? { seconds: last?.inst.targetSeconds ?? def.defaultSeconds ?? 20 } : {}),
    ...(lastBand ? { bandLabel: lastBand } : {}),
    ...(setupNote ? { setupNote } : {}),
    inputs: { exposures: exps.length, tier: ctx.assessment.tier, ...(last ? { lastDateKey: last.dateKey, lastSets: summarize(def, last.inst.sets.filter(isLoggedWork)) } : {}) },
  };

  // ---------------------------------------------------------------- calibration: never tested
  const withWorking = exps.filter((e) => working(e.inst.sets).length > 0);
  if (withWorking.length === 0) {
    const practice = last?.inst.sets.filter((x) => isLoggedWork(x) && x.type === 'practice') ?? [];
    rec.action = 'calibrate';
    rec.practiceSet = true;
    if (baseRange) {
      rec.repsMin = baseRange[0];
      rec.repsMax = baseRange[1];
    }
    if (practice.length && last) {
      // A practice set exists but no working sets yet: continue calibrating from it.
      rec.confidence = 'calibrating';
      rec.reasons.push('CALIBRATE_CONTINUE');
      const p = practice[practice.length - 1]!;
      if (p.load) rec.load = { ...p.load };
      return rec;
    }
    rec.reasons.push('CALIBRATE_NEW');
    if (loadedEx) {
      if (loads.length) {
        rec.load = { value: loads[0]!, unit };
        rec.reasons.push('LIGHTEST_KNOWN_LOAD');
      } else rec.reasons.push('LOADS_UNKNOWN');
    }
    return rec;
  }

  rec.confidence = withWorking.length >= 2 ? 'established' : 'calibrating';
  const lw = last && working(last.inst.sets).length ? last : withWorking[0]!;
  const sets = working(lw.inst.sets);
  const eff = effective(def, sets);
  rec.lastValues = eff.values;
  if (eff.sidesDiffer && def.unilateral) rec.reasons.push('UNILATERAL_CONSERVATIVE');
  const presentLoads = eff.loads.filter((l): l is Load => !!l && Number.isFinite(l.value)); // a corrupt load is missing data, never a weight to step from
  const minLoad = presentLoads.length ? presentLoads.reduce((a, b) => (convertLoad(b.value, b.unit, a.unit) < a.value ? b : a)) : undefined;
  if (minLoad) rec.load = { ...minLoad };
  const cur = minLoad ? inEquipmentUnit(minLoad, unit, loads) : undefined;
  const hold = (code: ReasonCode): Recommendation => {
    rec.action = 'hold';
    rec.reasons.push(code);
    return rec;
  };

  // ---------------------------------------------------------------- return after a break: lighter, never "pick up where you left off"
  if (ctx.returning) {
    rec.action = 'reduce';
    rec.reasons.push('RETURN_AFTER_BREAK');
    if (loadedEx && cur !== undefined) {
      const down = nextDown(loads, cur);
      if (down !== undefined) rec.load = { value: down, unit };
    }
    if (def.metric === 'reps' && baseRange) {
      rec.repsMin = baseRange[0];
      rec.repsMax = baseRange[1];
    }
    if (def.metric === 'time' && rec.seconds !== undefined) rec.seconds = Math.max(def.defaultSeconds ?? 10, rec.seconds - CONFIG.timeStepSec);
    return rec;
  }

  // ---------------------------------------------------------------- data quality: never progress from incomplete data (Q05)
  const plannedSets = lw.inst.targetSets;
  if (lw.inst.painStopped || eff.values.length < plannedSets) return hold('INCOMPLETE_DATA');
  if (loadedEx && presentLoads.length < eff.values.length) return hold('INCOMPLETE_DATA');
  const distinct = new Set(presentLoads.map((l) => `${l.value}${l.unit}`));
  if (distinct.size > 1) return hold('MIXED_LOADS');

  const poorDay = wasPoorDay(lw.readiness);
  const lastRir = eff.rirs[eff.rirs.length - 1];
  const nearFailure = eff.rirs.some((r) => r === '0' || r === '1');

  // ---------------------------------------------------------------- time-based holds and carries
  if (def.metric === 'time' && hasBreakdown(lw.inst)) return formBreakdown(def, rec, withWorking, loads, unit, cur);
  if (def.metric === 'time') {
    const target = lw.inst.targetSeconds ?? def.defaultSeconds ?? 20;
    const allHit = eff.values.every((v) => v >= target);
    if (eff.incomplete || nearFailure || !lastRir || lastRir === 'unknown' || !allHit || !ctx.assessment.allowPromotion) {
      if (!ctx.assessment.allowPromotion && allHit) rec.reasons.push('NO_PROMOTION_TODAY');
      rec.seconds = target;
      return hold('TIME_HOLD');
    }
    rec.action = 'add_time';
    rec.seconds = Math.min(CONFIG.timeCeilingSec, target + CONFIG.timeStepSec);
    rec.reasons.push(rec.seconds > target ? 'TIME_ADD' : 'TIME_HOLD');
    if (rec.seconds === target) rec.action = 'hold';
    return rec;
  }

  // ---------------------------------------------------------------- reps-based double progression
  const min = lastMin ?? 8;
  const max = lastMax ?? 12;
  const below = eff.values.some((v) => v < min);
  const allTop = eff.values.every((v) => v >= max);
  const total = eff.values.reduce((a, b) => a + b, 0);

  if (below) {
    if (poorDay) return hold('POOR_DAY_NOT_COUNTED');
    rec.action = 'reduce';
    rec.reasons.push('REDUCE_BELOW_RANGE');
    if (loadedEx && cur !== undefined) {
      const down = nextDown(loads, cur);
      if (down !== undefined) rec.load = { value: down, unit };
      else rec.action = 'hold';
    } else rec.action = 'hold'; // bodyweight/band: same setup; the exercise page lists easier regressions
    return rec;
  }
  // Self-reported form breakdown (spec §6.3): a single report holds; repeated reports step back.
  if (hasBreakdown(lw.inst)) return formBreakdown(def, rec, withWorking, loads, unit, cur);
  if (eff.incomplete) return hold('HOLD_UNFINISHED');
  // A load increase (or a harder setup) needs explicit clean evidence on every contributing working set.
  // Clean is never inferred from reps or RIR; an unreported set holds with an explanation.
  const clean = allClean(lw.inst, sets);

  const extendRange = () => {
    rec.repsMin = min;
    rec.repsMax = Math.min(CONFIG.maxRepCeiling, max + 2);
    rec.repTotalTarget = Math.min(total + 2, eff.values.length * rec.repsMax);
    // F-09: already at the rep ceiling, so there are no reps left to add. Say so and hold rather than "add 0 reps".
    if (rec.repTotalTarget <= total) {
      rec.action = 'hold';
      rec.reasons.push('REP_CEILING_REACHED');
    }
  };

  if (allTop) {
    if (!lastRir || lastRir === 'unknown') return hold('HOLD_TOP_EFFORT_UNKNOWN');
    if (nearFailure) return hold('HOLD_NEAR_FAILURE');
    if (!ctx.assessment.allowPromotion) return hold('NO_PROMOTION_TODAY');
    if (!clean && (def.convention === 'bodyweight' || def.convention === 'band')) return hold('HOLD_FORM_UNCONFIRMED');
    if (def.convention === 'bodyweight') {
      // Q12: no extrapolation to a harder variant or a max; the user decides on a harder setup.
      rec.action = 'add_reps';
      extendRange();
      rec.reasons.push('BW_VARIANT_READY');
      return rec;
    }
    if (def.convention === 'band') {
      rec.action = 'add_reps';
      extendRange();
      rec.reasons.push('BAND_NEXT_READY');
      return rec;
    }
    if (cur === undefined) return hold('INCOMPLETE_DATA');
    const up = nextUp(loads, cur);
    if (up === undefined) {
      rec.action = 'add_reps';
      extendRange();
      rec.reasons.push(loads.length ? 'AT_MAX_KNOWN_LOAD' : 'LOADS_UNKNOWN');
      return rec;
    }
    if (!clean) return hold('HOLD_FORM_UNCONFIRMED');
    if (isLargeJump(cur, up, unit)) {
      rec.action = 'add_reps';
      extendRange();
      rec.optionalLoad = { value: up, unit };
      rec.reasons.push('LARGE_JUMP');
      return rec;
    }
    rec.action = 'increase_load';
    rec.load = { value: up, unit };
    rec.repsMin = baseRange?.[0] ?? min;
    rec.repsMax = baseRange?.[1] ?? max;
    rec.reasons.push('INCREASE_LOAD');
    return rec;
  }

  // Within range: same load, a little more total work, unless the last set was already hard or today isn't a promotion day.
  if (nearFailure) return hold('HOLD_NEAR_FAILURE');
  if (!ctx.assessment.allowPromotion) return hold('NO_PROMOTION_TODAY');
  if (isPlateau(def, withWorking, min, max)) return hold('PLATEAU');
  rec.action = 'add_reps';
  rec.repTotalTarget = Math.min(total + 2, eff.values.length * max);
  rec.reasons.push(def.convention === 'bodyweight' ? 'BW_ADD_REPS' : def.convention === 'band' ? 'BAND_ADD_REPS' : 'ADD_REPS');
  return rec;
}

/**
 * Form broke down last time. Once → keep the setup and repeat. On the last two comparable exposures in a row
 * ("repeated poor form", §6.3) → the next smaller known load, a shorter hold, or the same bodyweight/band setup
 * with the exercise page's easier regressions. Never a forced failure, never an increase.
 */
function formBreakdown(def: ExerciseDefinition, rec: Recommendation, exps: Exposure[], loads: number[], unit: Unit, cur: number | undefined): Recommendation {
  const repeated = exps.length >= 2 && hasBreakdown(exps[0]!.inst) && hasBreakdown(exps[1]!.inst);
  if (def.metric === 'time') rec.seconds = exps[0]!.inst.targetSeconds ?? def.defaultSeconds ?? 20;
  if (!repeated) {
    rec.action = 'hold';
    rec.reasons.push('HOLD_FORM_BREAKDOWN');
    return rec;
  }
  rec.reasons.push('REDUCE_REPEATED_BREAKDOWN');
  rec.action = 'hold';
  if (def.metric === 'time' && rec.seconds !== undefined) {
    const shorter = Math.max(def.defaultSeconds ?? 10, rec.seconds - CONFIG.timeStepSec);
    if (shorter < rec.seconds) {
      rec.seconds = shorter;
      rec.action = 'reduce';
    }
  } else if (isLoaded(def) && cur !== undefined) {
    const down = nextDown(loads, cur);
    if (down !== undefined) {
      rec.load = { value: down, unit };
      rec.action = 'reduce';
    }
  }
  return rec;
}

/** Plateau: the last N comparable exposures (same load, same range, complete) show no gain in total reps. */
function isPlateau(def: ExerciseDefinition, exps: Exposure[], min: number, max: number): boolean {
  const n = CONFIG.plateauExposures;
  const recent = exps.slice(0, n);
  if (recent.length < n) return false;
  // F-10: only complete, comparable exposures form a plateau window. A pain stop, a missing or unfinished set,
  // or mixed loads in any of the last N breaks it (no plateau claimed). Loads compare canonically (lb = kg).
  const kg = (l: Load) => Math.round(toKg(l.value, l.unit) * 10) / 10;
  const keys: string[] = [];
  for (const e of recent) {
    const sets = working(e.inst.sets);
    const v = effective(def, sets);
    if (e.inst.painStopped || v.incomplete || v.values.length < e.inst.targetSets) return false;
    const ls = new Set(sets.map((x) => (x.load ? String(kg(x.load)) : 'bw')));
    if (ls.size !== 1) return false;
    keys.push(`${[...ls][0]}|${e.inst.targetRepsMin ?? min}-${e.inst.targetRepsMax ?? max}|${e.inst.targetSets}`);
  }
  if (new Set(keys).size !== 1) return false;
  const totals = recent.map((e) => effective(def, working(e.inst.sets)).values.reduce((a, b) => a + b, 0));
  return totals[0]! <= totals[n - 1]!;
}

export type PracticeAdvice = { kind: 'try_next'; load: Load } | { kind: 'keep' } | { kind: 'lighter'; load?: Load };

/**
 * After a practice set (calibration): easy → the next known weight may be tried for working sets
 * if it isn't a large jump; challenging → keep; very hard → lighter if one exists. Painful → pain stop (handled by UI).
 */
export function practiceAdvice(rir: RirBand | undefined, load: Load | undefined, equipment: EquipmentProfile | undefined): PracticeAdvice {
  if (!load || !Number.isFinite(load.value) || !rir || rir === 'unknown') return { kind: 'keep' };
  const { unit, loads } = loadsFor(equipment, load.unit);
  const v = inEquipmentUnit(load, unit, loads); // F-06: a kg practice set on lb equipment (or the reverse) still gets advice
  if (rir === '4+') {
    const up = nextUp(loads, v);
    return up !== undefined && !isLargeJump(v, up, unit) ? { kind: 'try_next', load: { value: up, unit } } : { kind: 'keep' };
  }
  if (rir === '0' || rir === '1') {
    const down = nextDown(loads, v);
    return down !== undefined ? { kind: 'lighter', load: { value: down, unit } } : { kind: 'lighter' };
  }
  return { kind: 'keep' };
}
