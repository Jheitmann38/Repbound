import type { EquipmentProfile, ExerciseInstance, Profile, Readiness, Session, SetRecord, Side, Unit } from '../types.ts';
import { getExercise, type ExerciseDefinition } from '../exercises.ts';
import { exerciseAvailability } from '../equipment.ts';
import { dateKey, uid } from '../util.ts';
import { CONFIG, RULES_VERSION, type ReasonCode } from './rules.ts';
import { assessReadiness, type ReadinessAssessment } from './readiness.ts';
import { exposuresOf, recommend, type Recommendation } from './progression.ts';
import { nextTemplate, weekStatus, type WeekStatus } from './schedule.ts';
import { isLoggedWork } from '../work.ts';

// Session planner (spec §6.1–6.2, §6.5). Deterministic: candidates are ordered by familiarity,
// difficulty (for beginners) and a fixed list order; ties never use randomness.

type SlotId = 'push' | 'vpush' | 'pull' | 'knee' | 'hinge' | 'core' | 'acc';

interface Slot {
  id: SlotId;
  candidates: string[];
  compound: boolean;
}

const TEMPLATES: Record<'A' | 'B', Slot[]> = {
  A: [
    { id: 'push', candidates: ['db_bench_press', 'incline_db_press', 'elevated_pushup'], compound: true },
    { id: 'pull', candidates: ['chest_supported_db_row', 'single_arm_db_row', 'band_row'], compound: true },
    { id: 'knee', candidates: ['goblet_squat', 'sit_to_stand', 'supported_split_squat'], compound: true },
    { id: 'core', candidates: ['incline_plank', 'bird_dog'], compound: false },
    { id: 'acc', candidates: ['db_curl', 'hammer_curl'], compound: false },
    { id: 'acc', candidates: ['db_lateral_raise'], compound: false },
    { id: 'acc', candidates: ['db_shrug', 'suitcase_carry'], compound: false },
  ],
  B: [
    { id: 'vpush', candidates: ['standing_db_shoulder_press', 'incline_db_press', 'elevated_pushup'], compound: true },
    { id: 'pull', candidates: ['single_arm_db_row', 'chest_supported_db_row', 'band_row'], compound: true },
    { id: 'hinge', candidates: ['db_romanian_deadlift', 'supported_split_squat', 'sit_to_stand'], compound: true },
    { id: 'core', candidates: ['bird_dog', 'incline_plank'], compound: false },
    { id: 'acc', candidates: ['supported_triceps_kickback', 'band_triceps_pressdown'], compound: false },
    { id: 'acc', candidates: ['reverse_fly', 'band_row'], compound: false },
    { id: 'acc', candidates: ['standing_calf_raise'], compound: false },
  ],
};

/** Gentle bodyweight options for a recovery day. Easy effort only. */
const RECOVERY = ['sit_to_stand', 'incline_plank', 'bird_dog', 'standing_calf_raise'];

export interface PlannedExercise {
  def: ExerciseDefinition;
  rec: Recommendation;
  /** Working sets (per side for unilateral). A practice set, if any, is extra. */
  sets: number;
  restSec: number;
  compound: boolean;
  slot: SlotId;
}

export interface Exclusion {
  exerciseId: string;
  reason: ReasonCode;
}

export type PlanKind = 'standard' | 'short' | 'recovery' | 'return' | 'rest';

export interface Plan {
  rulesVersion: string;
  kind: PlanKind;
  template: 'A' | 'B' | 'R';
  assessment: ReadinessAssessment;
  week: WeekStatus;
  exercises: PlannedExercise[];
  minutesAvailable: number;
  estimateMin: number;
  fits: boolean;
  reasons: ReasonCode[];
  dropped: string[];
  excluded: Exclusion[];
}

export interface PlanInput {
  profile: Profile;
  equipment: EquipmentProfile | undefined;
  sessions: Session[];
  unit: Unit;
  readiness?: Readiness;
  minutes: number;
  todayKey: string;
  /** Force a recovery session (user's choice), regardless of tier. */
  recovery?: boolean;
}

/** True when the movement's most recent exposure was stopped for pain and the user hasn't cleared it since. */
/**
 * Manual exercise picker groups (F-04). Equipment comes first (Q10): a movement the active equipment can't
 * support is never offered, even if it's also restricted. Restricted = marked to avoid or pain-flagged; those
 * stay addable only through the Q25 warning with safe alternatives.
 */
export function pickerGroups(list: ExerciseDefinition[], equipment: EquipmentProfile | undefined, restricted: ReadonlySet<string>): { available: ExerciseDefinition[]; restricted: ExerciseDefinition[]; unavailable: ExerciseDefinition[] } {
  const groups = { available: [] as ExerciseDefinition[], restricted: [] as ExerciseDefinition[], unavailable: [] as ExerciseDefinition[] };
  for (const e of list) {
    if (!exerciseAvailability(e, equipment).available) groups.unavailable.push(e);
    else if (restricted.has(e.id)) groups.restricted.push(e);
    else groups.available.push(e);
  }
  return groups;
}

export function painFlagged(sessions: Session[], profile: Profile, exerciseId: string): boolean {
  const last = exposuresOf(sessions, exerciseId, undefined, { includeAbandoned: true }).find((e) => e.inst.painStopped); // pain counts from any workout, abandoned included
  if (!last) return false;
  const reviewed = profile.painReviews?.[exerciseId];
  return !reviewed || reviewed < last.endedAt;
}

function exclusionFor(def: ExerciseDefinition, input: PlanInput, a: ReadinessAssessment): ReasonCode | 'UNAVAILABLE' | null {
  if (!exerciseAvailability(def, input.equipment).available) return 'UNAVAILABLE';
  if (input.profile.restrictions.some((r) => r.exerciseId === def.id)) return 'RESTRICTED_EXCLUDED';
  if (painFlagged(input.sessions, input.profile, def.id)) return 'PAIN_EXCLUDED';
  // Pain (F-08): leave out anything that works the painful area, as a primary or a secondary mover. Soreness
  // (below) stays primary-only: it limits hard direct work, it isn't a stop.
  if (a.painExerciseIds.includes(def.id) || [...def.primary, ...(def.secondary ?? [])].some((m) => a.painRegions.includes(m))) return 'PAIN_EXCLUDED';
  if (def.primary.some((m) => a.avoidRegions.includes(m))) return 'SORE_REGION_AVOIDED';
  return null;
}

/** Honest time estimate in seconds: warm-up + transitions + work + every rest period (rest is never compressed). */
export function estimateSeconds(list: Pick<PlannedExercise, 'def' | 'rec' | 'sets' | 'restSec'>[], minutesAvailable: number): number {
  if (!list.length) return 0;
  let t = (minutesAvailable <= 15 ? CONFIG.warmupMin.short : CONFIG.warmupMin.normal) * 60;
  let totalSets = 0;
  for (const p of list) {
    const n = p.sets + (p.rec.practiceSet ? 1 : 0);
    const reps = p.rec.repsMax !== undefined && p.rec.repsMin !== undefined ? Math.round((p.rec.repsMin + p.rec.repsMax) / 2) : 10;
    const work = p.def.metric === 'time' ? (p.rec.seconds ?? 20) : reps * CONFIG.secPerRep;
    const perSet = p.def.unilateral ? work * 2 + 10 : work;
    const practiceRest = p.rec.practiceSet ? Math.min(CONFIG.practiceRestSec, p.restSec) : 0;
    t += CONFIG.transitionSec + n * perSet + p.sets * p.restSec + practiceRest;
    totalSets += n;
  }
  // No rest after the final set of the session.
  const lastEx = list[list.length - 1]!;
  if (totalSets > 0) t -= lastEx.restSec;
  return t;
}

const movementCap = (minutes: number) => (minutes <= 15 ? 3 : minutes <= 20 ? 4 : minutes <= 30 ? 5 : 7);

export function planSession(input: PlanInput): Plan {
  const assessment = assessReadiness(input.readiness);
  const week = weekStatus(input.sessions, input.profile, input.todayKey);
  const reasons: ReasonCode[] = [...assessment.reasons];
  const excluded: Exclusion[] = [];
  const base = { rulesVersion: RULES_VERSION, assessment, week, minutesAvailable: input.minutes, excluded };

  if (assessment.tier === 'stop') {
    return { ...base, kind: 'rest', template: 'R', exercises: [], estimateMin: 0, fits: true, reasons, dropped: [] };
  }
  if (week.trainedYesterday) reasons.push('TRAINED_YESTERDAY');
  if (week.met) reasons.push('WEEKLY_TARGET_MET');
  if (week.target && week.done < week.target.min && (week.daysSinceLast ?? 0) > 3) reasons.push('NO_MAKEUP');

  const recovery = input.recovery || assessment.tier === 'recovery';
  const returning = !recovery && week.returning;
  const experienced = (input.profile.experience === 'some' || input.profile.experience === 'returning') && week.completedTotal >= CONFIG.beginnerSessions;
  const beginner = week.completedTotal < CONFIG.beginnerSessions;
  const recCtx = { sessions: input.sessions, equipment: input.equipment, unit: input.unit, assessment, returning };
  let equipmentFiltered = false;

  const choose = (candidates: string[], used: Set<string>): ExerciseDefinition | null => {
    const defs = candidates.map(getExercise).filter((d): d is ExerciseDefinition => !!d && !used.has(d.id));
    const ok: ExerciseDefinition[] = [];
    for (const d of defs) {
      const why = exclusionFor(d, input, assessment);
      if (why === 'UNAVAILABLE') equipmentFiltered = true;
      else if (why) {
        if (!excluded.some((e) => e.exerciseId === d.id)) excluded.push({ exerciseId: d.id, reason: why });
      } else ok.push(d);
    }
    const order = new Map(candidates.map((id, i) => [id, i]));
    const familiar = (d: ExerciseDefinition) => (exposuresOf(input.sessions, d.id).some((e) => e.inst.sets.some((x) => isLoggedWork(x) && x.type === 'working')) ? 0 : 1);
    ok.sort((a, b) => familiar(a) - familiar(b) || (beginner ? a.difficulty - b.difficulty : 0) || order.get(a.id)! - order.get(b.id)! || a.id.localeCompare(b.id));
    return ok[0] ?? null;
  };

  let exercises: PlannedExercise[] = [];
  const used = new Set<string>();
  let template: 'A' | 'B' | 'R';

  if (recovery) {
    template = 'R';
    for (const id of RECOVERY) {
      const d = choose([id], used);
      if (!d) continue;
      used.add(d.id);
      const rec = recommend(d, { ...recCtx, assessment: { ...assessment, allowPromotion: false }, returning: false });
      // Recovery: lower end of the range, one easy set, no practice-set testing.
      if (rec.repsMin !== undefined) rec.repsMax = rec.repsMin;
      rec.practiceSet = false;
      exercises.push({ def: d, rec, sets: 1, restSec: Math.min(d.restSec, 60), compound: false, slot: 'core' });
    }
    if (!reasons.includes('READINESS_RECOVERY')) reasons.push('READINESS_RECOVERY');
  } else {
    template = nextTemplate(input.sessions);
    reasons.push(template === 'A' ? 'TEMPLATE_A' : 'TEMPLATE_B');
    const slots = [...TEMPLATES[template]];
    // Priority muscle groups move matching accessories forward (extra emphasis, never at the cost of main patterns).
    const main = slots.filter((s) => s.id !== 'acc');
    const acc = slots
      .filter((s) => s.id === 'acc')
      .map((s, i) => ({ s, i, hit: s.candidates.some((c) => getExercise(c)?.primary.some((m) => input.profile.priorityGroups.includes(m))) }))
      .sort((a, b) => Number(b.hit) - Number(a.hit) || a.i - b.i)
      .map((x) => x.s);
    for (const slot of [...main, ...acc]) {
      const d = choose(slot.candidates, used);
      if (!d) continue;
      used.add(d.id);
      const rec = recommend(d, recCtx);
      let sets = slot.compound ? (experienced ? 3 : 2) : beginner ? 1 : 2;
      if (rec.action === 'calibrate') sets = Math.min(sets, 2);
      if (returning) sets = slot.compound ? Math.min(sets, 2) : 1;
      sets = Math.max(1, sets - assessment.setReduction);
      exercises.push({ def: d, rec, sets, restSec: d.restSec, compound: slot.compound, slot: slot.id });
    }
    if (returning) reasons.push('RETURN_AFTER_BREAK');
  }
  if (equipmentFiltered) reasons.push('EQUIPMENT_FILTERED');

  // ---- Fit the time budget: drop accessories first, then trim sets; rest periods are never cut.
  const dropped: string[] = [];
  const budget = input.minutes * 60;
  const cap = returning ? Math.min(4, movementCap(input.minutes)) : movementCap(input.minutes);
  while (exercises.length > cap) dropped.push(exercises.pop()!.def.id);
  const over = () => estimateSeconds(exercises, input.minutes) > budget;
  const trimSets = (pred: (p: PlannedExercise) => boolean) => {
    for (let i = exercises.length - 1; i >= 0 && over(); i--) {
      const p = exercises[i]!;
      if (pred(p) && p.sets > 1) exercises[i] = { ...p, sets: p.sets - 1 };
    }
  };
  while (over() && exercises.some((p) => p.slot === 'acc')) {
    const i = exercises.map((p) => p.slot).lastIndexOf('acc');
    dropped.push(exercises.splice(i, 1)[0]!.def.id);
  }
  trimSets((p) => !p.compound);
  trimSets((p) => p.compound);
  const floor = input.minutes <= 15 ? 2 : 3;
  while (over() && exercises.length > floor) {
    const i = exercises.findIndex((p) => p.slot === 'core');
    const j = i >= 0 ? i : exercises.length - 1;
    dropped.push(exercises.splice(j, 1)[0]!.def.id);
  }
  if (dropped.length) reasons.push('DROPPED_FOR_TIME');

  const est = estimateSeconds(exercises, input.minutes);
  const fits = est <= budget;
  if (!fits) reasons.push('TIME_TOO_SHORT');
  const kind: PlanKind = recovery ? 'recovery' : returning ? 'return' : input.minutes <= 15 ? 'short' : 'standard';
  if (kind === 'short') reasons.push('SHORT_SESSION');
  return { ...base, kind, template, exercises, estimateMin: Math.ceil(est / 60), fits, reasons: Array.from(new Set(reasons)), dropped };
}

const TITLES: Record<Exclude<PlanKind, 'rest'>, (t: string) => string> = {
  standard: (t) => `Workout ${t}`,
  short: (t) => `Short workout ${t}`,
  return: (t) => `Return session ${t}`,
  recovery: () => 'Recovery session',
};

/** Prefilled reps per working set: repeat last values (adding toward the total target), else the low end of the range. */
export function prefillReps(rec: Recommendation, sets: number): number[] {
  const low = rec.repsMin ?? 8;
  const vals = rec.lastValues && rec.lastValues.length === sets && (rec.action === 'add_reps' || rec.action === 'hold') ? rec.lastValues.map((v) => Math.max(low, Math.min(v, rec.repsMax ?? v))) : Array(sets).fill(low);
  if (rec.repTotalTarget !== undefined && rec.lastValues?.length === sets) {
    let total = vals.reduce((a, b) => a + b, 0);
    const top = rec.repsMax ?? 99;
    for (let guard = 0; total < rec.repTotalTarget && guard < 50; guard++) {
      const i = vals.indexOf(Math.min(...vals));
      if (vals[i]! >= top) break;
      vals[i]!++;
      total++;
    }
  }
  return vals;
}

export function plannedInstance(p: PlannedExercise): ExerciseInstance {
  const { def, rec } = p;
  const sides: (Side | undefined)[] = def.unilateral ? ['left', 'right'] : [undefined];
  const reps = def.metric === 'reps' ? prefillReps(rec, p.sets) : [];
  const mk = (type: SetRecord['type'], i: number, side?: Side): SetRecord => {
    const s: SetRecord = { id: uid(), type, convention: def.convention, completed: false };
    if (side) s.side = side;
    if (rec.load) s.load = { ...rec.load };
    if (rec.bandLabel) s.bandLabel = rec.bandLabel;
    if (def.metric === 'time') s.seconds = rec.seconds;
    else s.reps = type === 'practice' ? rec.repsMin ?? 8 : reps[i] ?? rec.repsMin ?? 8;
    return s;
  };
  const sets: SetRecord[] = [];
  if (rec.practiceSet) for (const sd of sides) sets.push(mk('practice', 0, sd));
  for (let i = 0; i < p.sets; i++) for (const sd of sides) sets.push(mk('working', i, sd));
  return {
    id: uid(),
    exerciseId: def.id,
    targetSets: p.sets,
    ...(def.metric === 'reps' ? { targetRepsMin: rec.repsMin ?? def.defaultReps?.[0], targetRepsMax: rec.repsMax ?? def.defaultReps?.[1] } : { targetSeconds: rec.seconds ?? def.defaultSeconds }),
    restSec: p.restSec,
    ...(rec.setupNote ? { note: rec.setupNote } : {}),
    sets,
    coach: {
      rulesVersion: rec.rulesVersion,
      action: rec.action,
      reasons: rec.reasons,
      confidence: rec.confidence,
      ...(rec.load ? { recommendedLoad: { ...rec.load } } : {}),
      ...(rec.optionalLoad ? { optionalLoad: { ...rec.optionalLoad } } : {}),
    },
  };
}

/** Turns a plan into an editable draft session (source: coach). Nothing is logged until the user completes sets. */
export function planToSession(plan: Plan, opts: { timeZone: string; now?: Date; equipmentProfileId?: string; readiness?: Readiness }): Session {
  if (plan.kind === 'rest') throw new Error('A rest-day plan has no session');
  const now = opts.now ?? new Date();
  const iso = now.toISOString();
  return {
    id: uid(),
    title: TITLES[plan.kind](plan.template),
    source: 'coach',
    status: 'draft',
    dateKey: dateKey(now, opts.timeZone),
    timezone: opts.timeZone,
    createdAt: iso,
    updatedAt: iso,
    ...(opts.equipmentProfileId ? { equipmentProfileId: opts.equipmentProfileId } : {}),
    exercises: plan.exercises.map(plannedInstance),
    restTimer: null,
    mode: 'guided',
    ...(opts.readiness ? { readiness: opts.readiness } : {}),
    plan: {
      rulesVersion: plan.rulesVersion,
      kind: plan.kind,
      template: plan.template,
      minutesAvailable: plan.minutesAvailable,
      estimateMin: plan.estimateMin,
      reasons: plan.reasons,
      dropped: plan.dropped,
    },
  };
}

/** Substitutes for a planned movement: same pattern or listed alternatives, available, not restricted or pain-flagged. */
export function substitutes(exerciseId: string, input: Pick<PlanInput, 'profile' | 'equipment' | 'sessions' | 'readiness'>, exclude: string[] = []): ExerciseDefinition[] {
  const def = getExercise(exerciseId);
  if (!def) return [];
  const a = assessReadiness(input.readiness);
  const full: PlanInput = { ...input, unit: 'lb', minutes: 30, todayKey: '2000-01-01' };
  const ids = new Set(def.alternatives);
  const all = [...ids].map(getExercise).filter((d): d is ExerciseDefinition => !!d && d.id !== def.id && !exclude.includes(d.id));
  return all.filter((d) => exclusionFor(d, full, a) === null);
}

/** Estimate for a draft or edited session, using its actual instances (so edits update the estimate honestly). */
export function estimateSession(s: Session, minutesAvailable = s.plan?.minutesAvailable ?? 30): number {
  const list = s.exercises.flatMap((e) => {
    const def = getExercise(e.exerciseId);
    if (!def) return [];
    const practice = e.sets.some((x) => x.type === 'practice' && !x.completed);
    const working = e.sets.filter((x) => x.type !== 'practice' && (!def.unilateral || x.side !== 'right')).length;
    const rec = { practiceSet: practice, ...(e.targetRepsMin !== undefined ? { repsMin: e.targetRepsMin } : {}), ...(e.targetRepsMax !== undefined ? { repsMax: e.targetRepsMax } : {}), ...(e.targetSeconds !== undefined ? { seconds: e.targetSeconds } : {}) } as Recommendation;
    return [{ def, rec, sets: working, restSec: e.restSec }];
  });
  return Math.ceil(estimateSeconds(list, minutesAvailable) / 60);
}
