import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restRemainingSec } from '../../src/domain/util.ts';
import * as S from '../../src/domain/session.ts';
import type { Session } from '../../src/domain/types.ts';

const TZ = 'America/New_York';
const at = new Date('2026-05-04T22:00:00Z');

function started(...ids: string[]): Session {
  let s = S.createDraft({ timeZone: TZ, now: at });
  for (const id of ids) s = S.addExercise(s, id, 3);
  return S.startSession(s, TZ, at);
}

function logAll(s: Session, load: number, reps: number): Session {
  for (const e of s.exercises)
    for (const x of e.sets) {
      s = S.updateSet(s, e.id, x.id, { load: { value: load, unit: 'lb' }, reps });
      const r = S.completeSet(s, e.id, x.id);
      assert.ok(r.ok);
      s = r.session;
    }
  return s;
}

test('draft → in progress records local date and status', () => {
  const s = started('db_curl');
  assert.equal(s.status, 'in_progress');
  assert.equal(s.dateKey, '2026-05-04');
  assert.equal(s.exercises[0]!.sets.length, 3);
  assert.equal(s.exercises[0]!.targetRepsMin, 8);
});

test('Q13: unilateral exercises create separate left/right sets', () => {
  const s = started('single_arm_db_row');
  const sides = s.exercises[0]!.sets.map((x) => x.side);
  assert.deepEqual(sides, ['left', 'right', 'left', 'right', 'left', 'right']);
  let t = S.addSet(s, s.exercises[0]!.id);
  assert.equal(t.exercises[0]!.sets.length, 8, 'adding a set adds one per side');
  t = S.updateSet(t, t.exercises[0]!.id, t.exercises[0]!.sets[0]!.id, { reps: 10 });
  t = S.updateSet(t, t.exercises[0]!.id, t.exercises[0]!.sets[1]!.id, { reps: 8 });
  assert.equal(t.exercises[0]!.sets[0]!.reps, 10);
  assert.equal(t.exercises[0]!.sets[1]!.reps, 8, 'sides never combined');
});

test('one-tap logging: a new set copies the previous same-side values', () => {
  let s = started('db_curl');
  const e = s.exercises[0]!;
  s = S.updateSet(s, e.id, e.sets[2]!.id, { load: { value: 12, unit: 'lb' }, reps: 10 });
  s = S.addSet(s, e.id);
  const last = s.exercises[0]!.sets.at(-1)!;
  assert.deepEqual(last.load, { value: 12, unit: 'lb' });
  assert.equal(last.reps, 10);
  assert.equal(last.completed, false);
});

test('a set without reps or seconds cannot be completed', () => {
  const s = started('db_curl');
  const r = S.completeSet(s, s.exercises[0]!.id, s.exercises[0]!.sets[0]!.id);
  assert.deepEqual(r, { ok: false, reason: 'missing_value' });
});

test('Q05: partial session keeps only completed sets and is not marked complete', () => {
  let s = started('db_curl');
  const e = s.exercises[0]!;
  for (const x of e.sets.slice(0, 2)) {
    s = S.updateSet(s, e.id, x.id, { load: { value: 12, unit: 'lb' }, reps: 10 });
    s = (S.completeSet(s, e.id, x.id) as { ok: true; session: Session }).session;
  }
  assert.equal(S.suggestedOutcome(s), 'partial');
  const done = S.finishSession(s, 'partial', 'late night');
  assert.equal(done.status, 'partial');
  assert.equal(done.exercises[0]!.sets.length, 2);
  assert.equal(done.endReason, 'late night');
  assert.equal(done.restTimer, null);
});

test('Q06: pain stops the movement; no more sets can be added or completed', () => {
  let s = started('db_curl', 'hammer_curl');
  const e = s.exercises[0]!;
  s = S.updateSet(s, e.id, e.sets[0]!.id, { reps: 10 });
  s = (S.completeSet(s, e.id, e.sets[0]!.id) as { ok: true; session: Session }).session;
  s = S.reportPain(s, e.id);
  const stopped = s.exercises[0]!;
  assert.equal(stopped.painStopped, true);
  assert.equal(stopped.sets.length, 1, 'open sets removed, completed kept');
  assert.equal(S.addSet(s, e.id).exercises[0]!.sets.length, 1, 'cannot add sets after pain stop');
  const fake = { ...s, exercises: s.exercises.map((x) => (x.id === e.id ? { ...x, sets: [...x.sets, { id: 'z', type: 'working' as const, convention: 'per_dumbbell' as const, completed: false, reps: 5 }] } : x)) };
  assert.deepEqual(S.completeSet(fake, e.id, 'z'), { ok: false, reason: 'pain_stopped' });
  const repeated = S.repeatAsDraft(S.finishSession(s, 'partial'), TZ);
  assert.ok(!repeated.exercises.some((x) => x.exerciseId === 'db_curl'), 'repeat never re-plans a pain-stopped movement');
});

test('rest timer stores absolute end and can be adjusted or cleared', () => {
  let s = started('db_curl');
  s = S.startRest(s, 90, undefined, 1000);
  assert.equal(s.restTimer!.endsAt, 91_000);
  s = S.adjustRest(s, 15, 1000);
  assert.equal(s.restTimer!.endsAt, 106_000);
  s = S.clearRest(s);
  assert.equal(s.restTimer, null);
});

test('F-05: +15 after the rest ended counts from now; -15 never ends before now', () => {
  let s = started('db_curl');
  s = S.startRest(s, 60, undefined, 0); // ends at 60 s
  const later = 120_000; // "Rest done" 60 s ago
  assert.equal(restRemainingSec(s.restTimer!.endsAt, later), 0);
  const plus = S.adjustRest(s, 15, later);
  assert.equal(restRemainingSec(plus.restTimer!.endsAt, later), 15);
  // While running, +15 extends the end time as before.
  const running = S.adjustRest(s, 15, 30_000);
  assert.equal(running.restTimer!.endsAt, 75_000);
  // -15 near the end stops at now (0 left), never in the past.
  const minus = S.adjustRest(s, -15, 50_000);
  assert.equal(minus.restTimer!.endsAt, 50_000);
  assert.equal(restRemainingSec(minus.restTimer!.endsAt, 50_000), 0);
});

test('previous performance: same exercise ID only, excludes warm-ups and incomplete sets', () => {
  let a = logAll(started('db_curl'), 12, 10);
  const e = a.exercises[0]!;
  a = S.updateSet(a, e.id, e.sets[0]!.id, { type: 'warmup' });
  a = S.finishSession(a, 'completed', undefined, new Date('2026-05-04T23:00:00Z'));
  const b = S.finishSession(logAll(started('hammer_curl'), 15, 8), 'completed', undefined, new Date('2026-05-05T23:00:00Z'));
  const prev = S.previousPerformance([a, b], 'db_curl');
  assert.equal(prev?.sessionId, a.id);
  assert.equal(prev?.sets.length, 2, 'warm-up excluded');
  assert.equal(S.previousPerformance([a, b], 'hammer_curl')?.sessionId, b.id, 'no cross-variant history');
  assert.equal(S.previousPerformance([a], 'goblet_squat'), undefined);
});

test('repeatAsDraft copies structure without completion state', () => {
  const a = S.finishSession(logAll(started('db_curl', 'goblet_squat'), 12, 10), 'completed');
  const d = S.repeatAsDraft(a, TZ);
  assert.equal(d.status, 'draft');
  assert.notEqual(d.id, a.id);
  assert.equal(d.exercises.length, 2);
  assert.ok(d.exercises.every((e) => e.sets.every((x) => !x.completed && x.reps === 10)));
});

test('moveExercise reorders without losing logged work', () => {
  let s = logAll(started('db_curl', 'goblet_squat'), 10, 10);
  s = S.moveExercise(s, s.exercises[1]!.id, -1);
  assert.equal(s.exercises[0]!.exerciseId, 'goblet_squat');
  assert.equal(S.countSets(s).completed, 6);
});

test('removeLastOpenSet never removes logged work and removes one per side', () => {
  let s = logAll(started('db_curl'), 10, 10);
  assert.equal(S.removeLastOpenSet(s, s.exercises[0]!.id).exercises[0]!.sets.length, 3, 'all completed: nothing removed');
  s = started('single_arm_db_row');
  s = S.removeLastOpenSet(s, s.exercises[0]!.id);
  assert.deepEqual(s.exercises[0]!.sets.map((x) => x.side), ['left', 'right', 'left', 'right']);
});
