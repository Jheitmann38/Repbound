// F-03 (Grok independent review 034): zero reps / zero seconds is not logged work. Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Session, SetRecord } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import * as S from '../../src/domain/session.ts';
import { assessReadiness, computePRs, recommend, weekStatus } from '../../src/domain/coach/index.ts';
import { buildLedger } from '../../src/domain/game/index.ts';
import { buildEffort } from '../../src/domain/game/effort.ts';
import { consistency, exerciseRecords } from '../../src/domain/progress/index.ts';
import { hasLoggedWork, isLoggedWork } from '../../src/domain/work.ts';
import { homeKit } from './fixtures.ts';

const ready = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
const kit = homeKit();
let n = 0;
/** A finished session as an older build could have saved it: completed sets may hold 0. */
function legacy(day: string, exerciseId: string, sets: Partial<SetRecord>[], targetSets = sets.length): Session {
  const def = getExercise(exerciseId)!;
  n++;
  return {
    id: `w${n}-${day}`, title: 'Fixture', source: 'manual', status: 'completed', dateKey: day, timezone: 'America/New_York',
    createdAt: `${day}T12:00:00Z`, updatedAt: `${day}T13:00:00Z`, startedAt: `${day}T12:00:00Z`, endedAt: `${day}T13:00:00Z`,
    exercises: [{
      id: `wi${n}`, exerciseId, targetSets, restSec: def.restSec,
      ...(def.metric === 'reps' ? { targetRepsMin: def.defaultReps![0], targetRepsMax: def.defaultReps![1] } : { targetSeconds: def.defaultSeconds ?? 20 }),
      sets: sets.map((x, k) => ({ id: `wx${n}-${k}`, type: 'working', convention: def.convention, completed: true, completedAt: `${day}T12:30:00Z`, ...x }) as SetRecord),
    }],
  };
}

test('F-03: completing a set needs at least 1 rep or 1 second (shared by guided and list mode)', () => {
  let s = S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl', 2);
  const e = s.exercises[0]!;
  const id = e.sets[0]!.id;
  s = S.updateSet(s, e.id, id, { load: { value: 15, unit: 'lb' }, reps: 0 });
  assert.deepEqual(S.completeSet(s, e.id, id), { ok: false, reason: 'zero_value' });
  s = S.updateSet(s, e.id, id, { reps: 1 });
  assert.ok(S.completeSet(s, e.id, id).ok);
  let t = S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'incline_plank', 1);
  const te = t.exercises[0]!;
  t = S.updateSet(t, te.id, te.sets[0]!.id, { seconds: 0 });
  assert.deepEqual(S.completeSet(t, te.id, te.sets[0]!.id), { ok: false, reason: 'zero_value' });
  // Nothing entered is still "missing", as before.
  const blank = S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl', 1);
  const be = blank.exercises[0]!;
  assert.deepEqual(S.completeSet(S.updateSet(blank, be.id, be.sets[0]!.id, { reps: undefined }), be.id, be.sets[0]!.id), { ok: false, reason: 'missing_value' });
});

test('F-03: a legacy workout of only completed zero sets earns no XP, training day, records, effort or coaching', () => {
  const zero = legacy('2026-01-06', 'db_curl', [{ load: { value: 15, unit: 'lb' }, reps: 0 }, { load: { value: 15, unit: 'lb' }, reps: 0, rir: '2-3' }]);
  assert.equal(hasLoggedWork(zero), false);
  assert.ok(zero.exercises[0]!.sets.every((x) => x.completed && !isLoggedWork(x)), 'kept as history, not counted');
  const ledger = buildLedger({ profile: defaultProfile(), sessions: [zero], equipment: [kit] });
  assert.equal(ledger.totalXp, 0);
  assert.deepEqual(ledger.events.map((e) => [e.reason, e.xp, e.eligible]), [['NO_ELIGIBLE_SETS', 0, false]], 'logged, explained, no XP');
  const p = { ...defaultProfile(), weeklyTarget: { min: 2, max: 3 } };
  assert.equal(weekStatus([zero], p, '2026-01-07').done, 0);
  assert.equal(consistency([zero], p, '2026-01-07', 4).totalDays, 0);
  assert.equal(computePRs([zero]).size, 0);
  assert.equal(exerciseRecords([zero]).length, 0);
  assert.equal(buildEffort([zero], '2026-01-07').countedSets, 0);
  // Coaching: no exposure, so the movement is still new (calibrate), never "reduce below range".
  const r = recommend(getExercise('db_curl')!, { sessions: [zero], equipment: kit, unit: 'lb', assessment: ready });
  assert.equal(r.action, 'calibrate');
  // Same for a zero-second hold.
  const hold = legacy('2026-01-06', 'incline_plank', [{ seconds: 0 }]);
  assert.equal(buildLedger({ profile: defaultProfile(), sessions: [hold], equipment: [kit] }).totalXp, 0);
});

test('F-03: in a mixed workout only real sets count; a zero set reads as missing, not as a failure', () => {
  const sets: Partial<SetRecord>[] = [
    { load: { value: 15, unit: 'lb' }, reps: 12 },
    { load: { value: 15, unit: 'lb' }, reps: 12 },
    { load: { value: 15, unit: 'lb' }, reps: 0, rir: '2-3' },
  ];
  const mixed = legacy('2026-01-06', 'db_curl', sets, 3);
  assert.equal(hasLoggedWork(mixed), true);
  const ledger = buildLedger({ profile: defaultProfile(), sessions: [mixed], equipment: [kit] });
  assert.ok(ledger.events.some((e) => e.reason === 'WORKOUT_COMPLETED' || e.reason === 'WORKOUT_PARTIAL'), 'the workout still counts once');
  assert.equal(ledger.events.filter((e) => e.rule === 'workout').length, 1);
  assert.equal(consistency([mixed], defaultProfile(), '2026-01-07', 4).totalDays, 1);
  assert.equal(buildEffort([mixed], '2026-01-07').countedSets, 2);
  assert.equal(S.countSets(mixed).completed, 2);
  assert.equal(S.suggestedOutcome(mixed), 'partial');
  const r = recommend(getExercise('db_curl')!, { sessions: [mixed], equipment: kit, unit: 'lb', assessment: ready });
  assert.equal(r.action, 'hold');
  assert.ok(r.reasons.includes('INCOMPLETE_DATA'));
  assert.ok(!r.reasons.includes('REDUCE_BELOW_RANGE'));
  // Prefill for the next workout ignores the zero set.
  assert.equal(S.previousPerformance([mixed], 'db_curl')?.sets.length, 2);
});
