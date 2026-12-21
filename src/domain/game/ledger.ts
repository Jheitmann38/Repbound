import type { AppData, ExerciseInstance, Profile, RirBand, Session, SetRecord } from '../types.ts';
import { isCleanSet } from '../form.ts';
import { getExercise } from '../exercises.ts';
import { weekStartKey } from '../util.ts';
import { newPRs } from '../coach/prs.ts';
import { QUESTS, QUEST_CATALOG_VERSION, type QuestDefinition } from './catalog.ts';
import { isLoggedWork } from '../work.ts';

// XP ledger (spec §8). Pure and idempotent: the ledger is DERIVED from raw records every time, never stored.
// - Every event has a deterministic ID built from what it rewards (a day, a week, an exercise, a quest ID),
//   so edits, restarts and re-imports rebuild the same events and nothing can be awarded twice.
// - Destructive edits (deleting a session, replacing data on import) simply recompute.
// - Rest and missed days never remove XP: nothing here counts absences.
// - Independent of coaching: this module reads raw history only. The coach never reads it.
// - Pain-flagged sets, and every set of a movement stopped for pain, never count toward anything.

export const GAME_RULES_VERSION = 'game-1.1.0';

/** Weekly targets didn't exist before Phase 2 shipped; a target saved without history applies from this date. */
export const LEGACY_TARGET_FROM = '2026-12-20';

/** Proposed XP policy from spec §8. Tunable after testing. */
export const GAME_CONFIG = {
  workoutCompleted: 100,
  workoutPartial: 40,
  technique: 20,
  weeklyConsistency: 100,
  recoveryCheckIn: 25,
  xpPerLevel: 500,
} as const;

export const RANKS: readonly { name: string; minLevel: number }[] = [
  { name: 'Recruit', minLevel: 1 },
  { name: 'Apprentice', minLevel: 5 },
  { name: 'Iron Adept', minLevel: 10 },
  { name: 'Forge Knight', minLevel: 20 },
  { name: 'Vanguard', minLevel: 35 },
  { name: 'Ascendant', minLevel: 50 },
];

export type GameRule = 'workout' | 'technique' | 'weekly' | 'checkin' | 'quest';

export type GameReason =
  | 'WORKOUT_COMPLETED'
  | 'WORKOUT_PARTIAL'
  | 'DAY_ALREADY_CREDITED'
  | 'NO_ELIGIBLE_SETS'
  | 'TECHNIQUE_LEARNED'
  | 'WEEKLY_TARGET_MET'
  | 'RECOVERY_CHECKIN'
  | 'WORKOUT_SAME_DAY'
  | 'QUEST_COMPLETE';

export interface LedgerEvent {
  /** Deterministic: the same source always produces the same ID. */
  id: string;
  rule: GameRule;
  /** The raw record the event comes from (session, check-in, exercise or profile field). */
  sourceId: string;
  /** When the rewarded thing happened (from the source record, never the time of computing). */
  at: string;
  dateKey?: string;
  rulesVersion: string;
  /** XP awarded; 0 when not eligible. */
  xp: number;
  eligible: boolean;
  reason: GameReason;
  questId?: string;
}

export interface QuestStatus {
  quest: QuestDefinition;
  done: boolean;
  at?: string;
  dateKey?: string;
  /** Progress toward a count, when the quest has one. */
  current?: number;
  target?: number;
  /** Plain-language hint about what's missing. */
  note?: string;
}

export interface Ledger {
  rulesVersion: string;
  catalogVersion: string;
  events: LedgerEvent[];
  totalXp: number;
  level: number;
  rank: string;
  xpIntoLevel: number;
  xpPerLevel: number;
  quests: QuestStatus[];
  creditedDays: number;
}

// ------------------------------------------------------------------ eligibility

const finished = (s: Session) => s.status === 'completed' || s.status === 'partial';
const endOf = (s: Session) => s.endedAt ?? s.updatedAt;
const chrono = (a: Session, b: Session) => endOf(a).localeCompare(endOf(b)) || a.id.localeCompare(b.id);

/** A set that can count toward anything: logged, not a warm-up, not pain-flagged, and its movement wasn't stopped for pain. */
export function isEligibleSet(inst: ExerciseInstance, x: SetRecord): boolean {
  return isLoggedWork(x) && x.type !== 'warmup' && !x.pain && !inst.painStopped;
}

export function eligibleSets(s: Session): { inst: ExerciseInstance; set: SetRecord }[] {
  return s.exercises.flatMap((inst) => inst.sets.filter((x) => isEligibleSet(inst, x)).map((set) => ({ inst, set })));
}

export interface CreditedDay {
  dateKey: string;
  session: Session;
  /** Other finished sessions that day (logged, no extra completion XP). */
  others: Session[];
}

/**
 * One credited session per local training day (spec §8: cap to avoid grind).
 * Only finished sessions with at least one eligible set qualify; a completed session beats a partial one,
 * then the earliest, then the lowest ID, so the choice never depends on input order.
 */
export function creditedDays(sessions: Session[]): { days: CreditedDay[]; noEligible: Session[] } {
  const byDay = new Map<string, Session[]>();
  const noEligible: Session[] = [];
  for (const s of sessions.filter(finished)) {
    if (!eligibleSets(s).length) {
      noEligible.push(s);
      continue;
    }
    byDay.set(s.dateKey, [...(byDay.get(s.dateKey) ?? []), s]);
  }
  const days: CreditedDay[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, list]) => {
      const sorted = [...list].sort((a, b) => (a.status === b.status ? chrono(a, b) : a.status === 'completed' ? -1 : 1));
      return { dateKey, session: sorted[0]!, others: sorted.slice(1) };
    });
  return { days, noEligible: noEligible.sort(chrono) };
}

type Target = { min: number; max: number };

function targetHistory(profile: Profile): { fromDateKey: string; target: Target }[] {
  const h = [...(profile.weeklyTargetHistory ?? [])].sort((a, b) => a.fromDateKey.localeCompare(b.fromDateKey));
  if (h.length) return h;
  return profile.weeklyTarget ? [{ fromDateKey: LEGACY_TARGET_FROM, target: profile.weeklyTarget }] : [];
}

/** The target in effect on a local date: the latest change made on or before it. None before the first target. */
export function targetOnDay(profile: Profile, dateKey: string): Target | undefined {
  let t: Target | undefined;
  for (const h of targetHistory(profile)) if (h.fromDateKey <= dateKey) t = h.target;
  return t;
}

/**
 * The target for a week, and the first date that counts toward it. Changes apply forward only:
 * the target in effect when the week starts holds for the whole week (a mid-week change waits for next week),
 * and a first-ever target set mid-week counts only the days from when it was set.
 */
export function targetForWeek(profile: Profile, weekKey: string): { target: Target; countFrom: string } | undefined {
  const atStart = targetOnDay(profile, weekKey);
  if (atStart) return { target: atStart, countFrom: weekKey };
  const first = targetHistory(profile).find((h) => weekStartKey(h.fromDateKey) === weekKey);
  return first ? { target: first.target, countFrom: first.fromDateKey } : undefined;
}

const GOOD_RIR: RirBand[] = ['4+', '2-3', '1'];

/**
 * Strict view of a session for the PR quest: only planned working sets (not extras beyond the target)
 * that were finished, pain-free, with self-reported clean form and reps in reserve.
 */
function strictPrView(s: Session): Session {
  return {
    ...s,
    exercises: s.exercises
      .filter((e) => !e.painStopped)
      .map((e) => {
        const ordinal = new Map<string, number>();
        const sets = e.sets.filter((x) => {
          if (x.type !== 'working') return false;
          const side = x.side ?? 'both';
          const n = (ordinal.get(side) ?? 0) + 1;
          ordinal.set(side, n);
          const planned = n <= e.targetSets;
          return planned && isLoggedWork(x) && !x.incomplete && !x.pain && isCleanSet(e, x) && !!x.rir && GOOD_RIR.includes(x.rir);
        });
        return { ...e, sets };
      }),
  };
}

// ------------------------------------------------------------------ ledger

export function buildLedger(data: Pick<AppData, 'profile' | 'sessions' | 'equipment'>): Ledger {
  const { profile, sessions, equipment } = data;
  const events = new Map<string, LedgerEvent>();
  const add = (e: Omit<LedgerEvent, 'rulesVersion'>) => {
    if (!events.has(e.id)) events.set(e.id, { ...e, rulesVersion: GAME_RULES_VERSION });
  };
  const questDone = new Map<string, { at: string; sourceId: string; dateKey?: string }>();
  const complete = (q: QuestDefinition, at: string, sourceId: string, dateKey?: string) => {
    if (questDone.has(q.id)) return;
    questDone.set(q.id, { at, sourceId, ...(dateKey ? { dateKey } : {}) });
  };
  const notes = new Map<string, { current?: number; target?: number; note?: string }>();

  // --- workouts: one credited session per day
  const { days, noEligible } = creditedDays(sessions);
  const creditedKeys = new Set(days.map((d) => d.dateKey));
  for (const d of days) {
    const s = d.session;
    const completed = s.status === 'completed';
    add({ id: `workout:${d.dateKey}`, rule: 'workout', sourceId: s.id, at: endOf(s), dateKey: d.dateKey, xp: completed ? GAME_CONFIG.workoutCompleted : GAME_CONFIG.workoutPartial, eligible: true, reason: completed ? 'WORKOUT_COMPLETED' : 'WORKOUT_PARTIAL' });
    for (const o of d.others) add({ id: `workout-extra:${o.id}`, rule: 'workout', sourceId: o.id, at: endOf(o), dateKey: o.dateKey, xp: 0, eligible: false, reason: 'DAY_ALREADY_CREDITED' });
  }
  for (const s of noEligible) add({ id: `workout-none:${s.id}`, rule: 'workout', sourceId: s.id, at: endOf(s), dateKey: s.dateKey, xp: 0, eligible: false, reason: 'NO_ELIGIBLE_SETS' });

  // --- weekly consistency: once per week the (flexible) target's minimum is reached
  const byWeek = new Map<string, CreditedDay[]>();
  for (const d of days) byWeek.set(weekStartKey(d.dateKey), [...(byWeek.get(weekStartKey(d.dateKey)) ?? []), d]);
  for (const [week, list] of byWeek) {
    const t = targetForWeek(profile, week);
    if (!t) continue;
    const counted = list.filter((d) => d.dateKey >= t.countFrom);
    if (counted.length < t.target.min) continue;
    const hit = counted[t.target.min - 1]!;
    add({ id: `weekly:${week}`, rule: 'weekly', sourceId: hit.session.id, at: endOf(hit.session), dateKey: hit.dateKey, xp: GAME_CONFIG.weeklyConsistency, eligible: true, reason: 'WEEKLY_TARGET_MET' });
  }

  // --- technique checklist: once per exercise variant, only when the user marked it complete
  const learned = Object.entries(profile.learned ?? {})
    .filter(([id]) => !!getExercise(id))
    .sort(([a, at], [b, bt]) => at.localeCompare(bt) || a.localeCompare(b));
  for (const [exerciseId, at] of learned) add({ id: `technique:${exerciseId}`, rule: 'technique', sourceId: exerciseId, at, xp: GAME_CONFIG.technique, eligible: true, reason: 'TECHNIQUE_LEARNED' });

  // --- recovery check-ins: once per day; a credited workout that day excludes it
  const checkInDays = new Map<string, NonNullable<Profile['checkIns']>[number]>();
  for (const c of [...(profile.checkIns ?? [])].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
    // Readiness-recommended or user-chosen recovery; one per day however many times it was selected.
    if (c.recommended === 'recovery' && (c.source === undefined || c.source === 'readiness' || c.source === 'user') && !checkInDays.has(c.dateKey)) checkInDays.set(c.dateKey, c);
  }
  const recoveryDays: { dateKey: string; at: string; id: string }[] = [];
  for (const [dateKey, c] of [...checkInDays.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const clash = creditedKeys.has(dateKey);
    add({ id: `checkin:${dateKey}`, rule: 'checkin', sourceId: c.id, at: c.at, dateKey, xp: clash ? 0 : GAME_CONFIG.recoveryCheckIn, eligible: !clash, reason: clash ? 'WORKOUT_SAME_DAY' : 'RECOVERY_CHECKIN' });
    if (!clash) recoveryDays.push({ dateKey, at: c.at, id: c.id });
  }

  // --- quests (approved catalog), each at most once per ID
  for (const q of QUESTS) {
    switch (q.type) {
      case 'learn-movement': {
        const first = learned[0];
        if (first) complete(q, first[1], first[0]);
        break;
      }
      case 'equipment-inventory': {
        const c = profile.equipmentConfirmation;
        const listed = equipment.some((p) => p.items.length > 0);
        if (c && (c.noEquipment || listed)) complete(q, c.at, 'profile.equipmentConfirmation');
        else notes.set(q.id, { note: c ? 'Add at least one item, or choose "No equipment".' : 'Confirm your equipment list in Settings.' });
        break;
      }
      case 'recovery': {
        const first = recoveryDays[0];
        if (first) complete(q, first.at, first.id, first.dateKey);
        break;
      }
      case 'sessions-milestone': {
        const n = q.threshold ?? 0;
        const hit = n > 0 ? days[n - 1] : undefined;
        if (hit) complete(q, endOf(hit.session), hit.session.id, hit.dateKey);
        else notes.set(q.id, { current: Math.min(days.length, n), target: n });
        break;
      }
      case 'weekly-challenge': {
        // One-time introductory quest. Progress carries across weeks and breaks: credited days are counted in
        // order and never reset. It can only complete on a credited day when a target is in effect, never backdated.
        let hit: CreditedDay | undefined;
        days.forEach((d, i) => {
          const t = targetOnDay(profile, d.dateKey);
          if (!hit && t && i + 1 >= t.min) hit = d;
        });
        if (hit) complete(q, endOf(hit.session), hit.session.id, hit.dateKey);
        else if (!profile.weeklyTarget) notes.set(q.id, { current: days.length, note: 'Choose a weekly target first.' });
        else notes.set(q.id, { current: days.length, target: profile.weeklyTarget.min });
        break;
      }
      case 'clean-form-repeat': {
        const seen = new Set<string>();
        const cleanSessions = new Map<string, Set<string>>();
        let best = 0;
        for (const s of sessions.filter(finished).sort(chrono)) {
          const sets = eligibleSets(s);
          // Valid exposures only: a set the user couldn't finish doesn't calibrate (pain was already excluded).
          const valid = sets.filter((x) => !x.set.incomplete);
          const practiced = new Set(valid.filter((x) => x.set.type === 'practice').map((x) => x.inst.exerciseId));
          const clean = new Set(sets.filter((x) => isCleanSet(x.inst, x.set)).map((x) => x.inst.exerciseId));
          for (const id of [...clean].sort()) {
            if (!seen.has(id) && !practiced.has(id)) continue; // not calibrated yet
            const set = cleanSessions.get(id) ?? new Set<string>();
            set.add(s.id);
            cleanSessions.set(id, set);
            best = Math.max(best, set.size);
            if (set.size >= 2) complete(q, endOf(s), s.id, s.dateKey);
          }
          for (const x of valid) seen.add(x.inst.exerciseId);
        }
        if (!questDone.has(q.id)) notes.set(q.id, { current: best, target: 2 });
        break;
      }
      case 'pr-improvement': {
        const strict = sessions.filter(finished).map(strictPrView);
        for (const s of [...strict].sort(chrono)) {
          // Never load alone. Timed holds are left out: the effort row asks "reps left", which isn't a valid
          // effort measure for a hold, and reps in reserve is never invented (product decision 2026-12-20).
          const prs = newPRs(s, strict).filter((p) => p.kind !== 'max_load' && p.kind !== 'max_seconds');
          if (prs.length) {
            complete(q, endOf(s), s.id, s.dateKey);
            break;
          }
        }
        break;
      }
      default: {
        const never: never = q.type;
        throw new Error(`Unhandled quest type ${String(never)}`);
      }
    }
    const d = questDone.get(q.id);
    if (d) add({ id: `quest:${q.id}`, rule: 'quest', sourceId: d.sourceId, at: d.at, ...(d.dateKey ? { dateKey: d.dateKey } : {}), xp: q.xp, eligible: true, reason: 'QUEST_COMPLETE', questId: q.id });
  }

  const list = [...events.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const totalXp = list.reduce((n, e) => n + (e.eligible ? e.xp : 0), 0);
  const level = levelFor(totalXp);
  return {
    rulesVersion: GAME_RULES_VERSION,
    catalogVersion: QUEST_CATALOG_VERSION,
    events: list,
    totalXp,
    level,
    rank: rankFor(level),
    xpIntoLevel: totalXp % GAME_CONFIG.xpPerLevel,
    xpPerLevel: GAME_CONFIG.xpPerLevel,
    creditedDays: days.length,
    quests: QUESTS.map((quest) => {
      const d = questDone.get(quest.id);
      return d ? { quest, done: true, at: d.at, ...(d.dateKey ? { dateKey: d.dateKey } : {}) } : { quest, done: false, ...(notes.get(quest.id) ?? {}) };
    }),
  };
}

/**
 * Records weekly-target changes so past weeks keep the target that applied then (spec §8: targets adapt prospectively).
 * The first change also records a previous target saved before history existed, as applying from LEGACY_TARGET_FROM.
 */
export function withTargetHistory(prev: Profile, next: Profile, todayKey: string): Profile {
  const a = prev.weeklyTarget;
  const b = next.weeklyTarget;
  if (!b || (a && a.min === b.min && a.max === b.max)) return next;
  let history = [...(next.weeklyTargetHistory ?? [])];
  if (!history.length && a) history.push({ fromDateKey: LEGACY_TARGET_FROM, target: { ...a } });
  history = history.filter((h) => h.fromDateKey !== todayKey);
  history.push({ fromDateKey: todayKey, target: { ...b } });
  return { ...next, weeklyTargetHistory: history };
}

/** level = floor(XP / 500) + 1 (spec §8 MVP). */
export const levelFor = (xp: number): number => Math.floor(Math.max(0, xp) / GAME_CONFIG.xpPerLevel) + 1;

export function rankFor(level: number): string {
  let name = RANKS[0]!.name;
  for (const r of RANKS) if (level >= r.minLevel) name = r.name;
  return name;
}
