import type { ExerciseInstance, Session, SessionStatus, SetRecord, Side } from './types.ts';
import { getExercise, type ExerciseDefinition } from './exercises.ts';
import { dateKey, nowIso, uid } from './util.ts';
import { hasAmount, isLoggedWork } from './work.ts';

// Pure session operations. Every function returns a new Session; persistence happens in the data layer.

export function createDraft(opts: { title?: string; timeZone: string; equipmentProfileId?: string; now?: Date }): Session {
  const now = opts.now ?? new Date();
  const iso = now.toISOString();
  return {
    id: uid(),
    title: opts.title?.trim() || 'Manual workout',
    source: 'manual',
    status: 'draft',
    dateKey: dateKey(now, opts.timeZone),
    timezone: opts.timeZone,
    createdAt: iso,
    updatedAt: iso,
    ...(opts.equipmentProfileId ? { equipmentProfileId: opts.equipmentProfileId } : {}),
    exercises: [],
    restTimer: null,
  };
}

const touch = (s: Session): Session => ({ ...s, updatedAt: nowIso() });

function blankSet(def: ExerciseDefinition, side?: Side): SetRecord {
  return { id: uid(), type: 'working', convention: def.convention, completed: false, ...(side ? { side } : {}) };
}

export function makeInstance(def: ExerciseDefinition, targetSets = 2): ExerciseInstance {
  const sets: SetRecord[] = [];
  for (let i = 0; i < targetSets; i++) {
    if (def.unilateral) sets.push(blankSet(def, 'left'), blankSet(def, 'right'));
    else sets.push(blankSet(def));
  }
  return {
    id: uid(),
    exerciseId: def.id,
    targetSets,
    ...(def.metric === 'reps' && def.defaultReps ? { targetRepsMin: def.defaultReps[0], targetRepsMax: def.defaultReps[1] } : {}),
    ...(def.metric === 'time' && def.defaultSeconds ? { targetSeconds: def.defaultSeconds } : {}),
    restSec: def.restSec,
    sets,
  };
}

export function addExercise(s: Session, exerciseId: string, targetSets = 2): Session {
  const def = getExercise(exerciseId);
  if (!def) throw new Error(`Unknown exercise ${exerciseId}`);
  return touch({ ...s, exercises: [...s.exercises, makeInstance(def, targetSets)] });
}

export function removeExercise(s: Session, instanceId: string): Session {
  return touch({ ...s, exercises: s.exercises.filter((e) => e.id !== instanceId) });
}

export function moveExercise(s: Session, instanceId: string, delta: -1 | 1): Session {
  const i = s.exercises.findIndex((e) => e.id === instanceId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= s.exercises.length) return s;
  const list = [...s.exercises];
  [list[i], list[j]] = [list[j]!, list[i]!];
  return touch({ ...s, exercises: list });
}

function mapInstance(s: Session, instanceId: string, fn: (e: ExerciseInstance) => ExerciseInstance): Session {
  return touch({ ...s, exercises: s.exercises.map((e) => (e.id === instanceId ? fn(e) : e)) });
}

export function updateInstance(s: Session, instanceId: string, patch: Partial<Pick<ExerciseInstance, 'targetRepsMin' | 'targetRepsMax' | 'targetSeconds' | 'restSec' | 'note'>>): Session {
  return mapInstance(s, instanceId, (e) => ({ ...e, ...patch }));
}

/** Adds a set, copying load/reps/time from the last set of the same side so a correct prefill is one tap. */
export function addSet(s: Session, instanceId: string, side?: Side): Session {
  return mapInstance(s, instanceId, (e) => {
    if (e.painStopped) return e;
    const def = getExercise(e.exerciseId);
    const sides: (Side | undefined)[] = def?.unilateral && !side ? ['left', 'right'] : [side];
    const added = sides.map((sd) => {
      const prev = [...e.sets].reverse().find((x) => x.side === sd && x.type === 'working') ?? [...e.sets].reverse().find((x) => x.side === sd && x.type !== 'warmup');
      const base: SetRecord = { id: uid(), type: 'working', convention: def?.convention ?? 'none', completed: false };
      if (sd) base.side = sd;
      if (prev?.load) base.load = { ...prev.load };
      if (prev?.reps !== undefined) base.reps = prev.reps;
      if (prev?.seconds !== undefined) base.seconds = prev.seconds;
      if (prev?.bandLabel) base.bandLabel = prev.bandLabel;
      return base;
    });
    return { ...e, sets: [...e.sets, ...added] };
  });
}

/** Removes the last not-yet-completed set (one per side for unilateral exercises). Logged work is never removed. */
export function removeLastOpenSet(s: Session, instanceId: string): Session {
  return mapInstance(s, instanceId, (e) => {
    const def = getExercise(e.exerciseId);
    const sides: (Side | undefined)[] = def?.unilateral ? ['left', 'right'] : [undefined];
    let sets = [...e.sets];
    for (const sd of sides) {
      for (let i = sets.length - 1; i >= 0; i--) {
        const x = sets[i]!;
        if (!x.completed && (sd === undefined || x.side === sd)) {
          sets = sets.filter((_, j) => j !== i);
          break;
        }
      }
    }
    return { ...e, sets };
  });
}

export function updateSet(s: Session, instanceId: string, setId: string, patch: Partial<Omit<SetRecord, 'id'>>): Session {
  // F-11: once a movement is stopped for pain, its logged sets are read-only for the session (undo included).
  return mapInstance(s, instanceId, (e) => (e.painStopped ? e : { ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }));
}

/**
 * Movement-level form report (v6): 'clean' or 'breakdown' for every working set of this movement in this workout,
 * or undefined (not reported). Per-set "Form felt clean" ticks from older versions are kept as they are.
 */
export function setMovementForm(s: Session, instanceId: string, form: 'clean' | 'breakdown' | undefined): Session {
  return mapInstance(s, instanceId, (e) => {
    const { form: _old, ...rest } = e;
    return form ? { ...rest, form } : rest;
  });
}

export function removeSet(s: Session, instanceId: string, setId: string): Session {
  return mapInstance(s, instanceId, (e) => (e.painStopped ? e : { ...e, sets: e.sets.filter((x) => x.id !== setId) }));
}

export type CompleteResult = { ok: true; session: Session } | { ok: false; reason: 'pain_stopped' | 'missing_value' | 'zero_value' };

export function completeSet(s: Session, instanceId: string, setId: string, at = new Date()): CompleteResult {
  const inst = s.exercises.find((e) => e.id === instanceId);
  const set = inst?.sets.find((x) => x.id === setId);
  if (!inst || !set) return { ok: false, reason: 'missing_value' };
  if (inst.painStopped) return { ok: false, reason: 'pain_stopped' };
  if (set.reps === undefined && set.seconds === undefined) return { ok: false, reason: 'missing_value' };
  if (!hasAmount(set)) return { ok: false, reason: 'zero_value' }; // F-03: 0 reps / 0 s is not a completed set
  return { ok: true, session: updateSet(s, instanceId, setId, { completed: true, completedAt: at.toISOString() }) };
}

export function uncompleteSet(s: Session, instanceId: string, setId: string): Session {
  return updateSet(s, instanceId, setId, { completed: false, completedAt: undefined });
}

/** Pain stops the movement for this session. Completed sets stay logged; open sets are removed, not prescribed. */
export function reportPain(s: Session, instanceId: string): Session {
  return mapInstance(s, instanceId, (e) => ({
    ...e,
    painStopped: true,
    sets: e.sets.filter((x) => x.completed),
  }));
}

export function startSession(s: Session, timeZone: string, now = new Date()): Session {
  if (s.status !== 'draft') return s;
  return touch({ ...s, status: 'in_progress', startedAt: now.toISOString(), dateKey: dateKey(now, timeZone), timezone: timeZone });
}

export function startRest(s: Session, durationSec: number, exerciseInstanceId?: string, now = Date.now()): Session {
  return touch({ ...s, restTimer: { endsAt: now + durationSec * 1000, durationSec, ...(exerciseInstanceId ? { exerciseInstanceId } : {}) } });
}

/**
 * +/- rest from the absolute end time (Q17). F-05: adding time to a rest that already ended counts from now,
 * so "+15" after "Rest done" gives 15 s more; subtracting never moves the end before now.
 */
export function adjustRest(s: Session, deltaSec: number, now = Date.now()): Session {
  if (!s.restTimer) return s;
  const base = deltaSec > 0 ? Math.max(s.restTimer.endsAt, now) : s.restTimer.endsAt;
  const endsAt = Math.max(now, base + deltaSec * 1000);
  return touch({ ...s, restTimer: { ...s.restTimer, endsAt, durationSec: Math.max(0, s.restTimer.durationSec + deltaSec) } });
}

export function clearRest(s: Session): Session {
  return touch({ ...s, restTimer: null });
}

export function countSets(s: Session): { completed: number; planned: number } {
  let completed = 0;
  let planned = 0;
  for (const e of s.exercises) for (const x of e.sets) {
    planned++;
    if (isLoggedWork(x)) completed++;
  }
  return { completed, planned };
}

/**
 * Ends a session. Incomplete sets are dropped so history only holds work that happened;
 * the status records whether the plan was finished.
 */
export function finishSession(s: Session, outcome: Extract<SessionStatus, 'completed' | 'partial' | 'abandoned'>, reason?: string, now = new Date()): Session {
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.completed) }))
    .filter((e) => e.sets.length > 0 || e.painStopped);
  return touch({
    ...s,
    status: outcome,
    endedAt: now.toISOString(),
    restTimer: null,
    exercises,
    ...(reason ? { endReason: reason } : {}),
  });
}

/** Suggests the outcome from what was logged; the user always confirms. */
export function suggestedOutcome(s: Session): 'completed' | 'partial' {
  const { completed, planned } = countSets(s);
  return planned > 0 && completed === planned ? 'completed' : 'partial';
}

export interface PreviousPerformance {
  sessionId: string;
  dateKey: string;
  sets: SetRecord[];
}

/** Most recent finished session's completed working/practice sets for this exact exercise ID (variants never merge). */
export function previousPerformance(sessions: Session[], exerciseId: string, excludeSessionId?: string): PreviousPerformance | undefined {
  const done = sessions
    .filter((s) => s.id !== excludeSessionId && (s.status === 'completed' || s.status === 'partial'))
    .sort((a, b) => (b.endedAt ?? b.updatedAt).localeCompare(a.endedAt ?? a.updatedAt));
  for (const s of done) {
    const sets = s.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets.filter((x) => isLoggedWork(x) && x.type !== 'warmup'));
    if (sets.length) return { sessionId: s.id, dateKey: s.dateKey, sets };
  }
  return undefined;
}

/** Copies a finished session's structure (exercises and set targets/values) into a new draft. No values are invented. */
export function repeatAsDraft(src: Session, timeZone: string, now = new Date()): Session {
  const draft = createDraft({ title: src.title, timeZone, now, ...(src.equipmentProfileId ? { equipmentProfileId: src.equipmentProfileId } : {}) });
  draft.exercises = src.exercises
    .filter((e) => !e.painStopped)
    .map(({ coach: _advice, ...e }) => ({
      ...e,
      id: uid(),
      painStopped: false,
      sets: e.sets
        .filter((x) => x.type !== 'warmup')
        .map((x) => ({ ...x, id: uid(), completed: false, completedAt: undefined, pain: false })),
    }))
    .filter((e) => e.sets.length > 0);
  return draft;
}

export function activeSession(sessions: Session[]): Session | undefined {
  return sessions.find((s) => s.status === 'in_progress');
}

// ------------------------------------------------------------------ Phase 2 helpers (shared by guided and list views)

/** The set that gets the optional effort question: the last working set of the movement. */
export function effortSet(inst: ExerciseInstance): SetRecord | undefined {
  const w = inst.sets.filter((x) => x.type === 'working');
  return w[w.length - 1];
}

/** Where guided mode should be: the first open set of the first movement that isn't pain-stopped. */
export function guidedPosition(s: Session): { index: number; setId?: string } {
  for (let i = 0; i < s.exercises.length; i++) {
    const e = s.exercises[i]!;
    if (e.painStopped) continue;
    const open = e.sets.find((x) => !x.completed);
    if (open) return { index: i, setId: open.id };
  }
  return { index: Math.max(0, s.exercises.length - 1) };
}

/** Applies a load to every open set of one movement (e.g. the user picks the heavier option). Logged sets are untouched. */
export function setOpenLoads(s: Session, instanceId: string, load: { value: number; unit: 'lb' | 'kg' }, onlyType?: SetRecord['type']): Session {
  return mapInstance(s, instanceId, (e) => ({
    ...e,
    sets: e.sets.map((x) => (x.completed || (onlyType && x.type !== onlyType) ? x : { ...x, load: { ...load } })),
  }));
}

/**
 * Swaps a movement for another. If sets were already logged, those stay with the original movement
 * and only its open sets are removed; the substitute is inserted right after it.
 */
export function swapExercise(s: Session, instanceId: string, newExerciseId: string, replacement?: ExerciseInstance): Session {
  const def = getExercise(newExerciseId);
  const i = s.exercises.findIndex((e) => e.id === instanceId);
  if (!def || i < 0) return s;
  const old = s.exercises[i]!;
  const fresh = replacement ?? makeInstance(def, old.targetSets);
  const list = [...s.exercises];
  if (old.sets.some((x) => x.completed)) {
    list[i] = { ...old, sets: old.sets.filter((x) => x.completed) };
    list.splice(i + 1, 0, fresh);
  } else list[i] = fresh;
  return touch({ ...s, exercises: list });
}

export function setMode(s: Session, mode: 'guided' | 'list'): Session {
  return s.mode === mode ? s : touch({ ...s, mode });
}

/** Sets the number of working sets (per side for unilateral), copying values forward and never removing logged sets. */
export function setWorkingSets(s: Session, instanceId: string, n: number): Session {
  const inst = s.exercises.find((e) => e.id === instanceId);
  if (!inst || n < 1) return s;
  const def = getExercise(inst.exerciseId);
  const perSide = (sets: SetRecord[]) => sets.filter((x) => x.type === 'working' && (!def?.unilateral || x.side === 'left')).length;
  let next = s;
  let guard = 0;
  while (perSide(next.exercises.find((e) => e.id === instanceId)!.sets) < n && guard++ < 20) next = addSet(next, instanceId);
  while (perSide(next.exercises.find((e) => e.id === instanceId)!.sets) > n && guard++ < 40) {
    const before = next.exercises.find((e) => e.id === instanceId)!.sets.length;
    next = removeLastOpenSet(next, instanceId);
    if (next.exercises.find((e) => e.id === instanceId)!.sets.length === before) break; // only logged sets left
  }
  return mapInstance(next, instanceId, (e) => ({ ...e, targetSets: perSide(e.sets) }));
}
