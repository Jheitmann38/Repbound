// Grok independent review 034: F-04, F-08, F-11 (pain and equipment safeguards). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EquipmentProfile, Readiness, Session } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { EXERCISES, getExercise } from '../../src/domain/exercises.ts';
import * as S from '../../src/domain/session.ts';
import { painFlagged, pickerGroups, planSession } from '../../src/domain/coach/index.ts';
import { homeKit } from './fixtures.ts';

const bodyweightOnly: EquipmentProfile = { id: 'bw', name: 'Travel', location: 'other', active: true, items: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const ready: Readiness = { at: '2026-03-02T10:00:00Z', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false };

function painStop(day: string, exerciseId: string): Session {
  let s = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC', now: new Date(`${day}T12:00:00Z`) }), exerciseId, 2), 'UTC', new Date(`${day}T12:00:00Z`));
  const e = s.exercises[0]!;
  s = S.updateSet(s, e.id, e.sets[0]!.id, { load: { value: 10, unit: 'lb' }, reps: 8 });
  s = (S.completeSet(s, e.id, e.sets[0]!.id) as { ok: true; session: Session }).session;
  s = S.reportPain(s, e.id);
  return S.finishSession(s, 'partial', undefined, new Date(`${day}T12:30:00Z`));
}

test('F-04/Q10: a restricted movement the equipment can\'t support stays unavailable, never "add anyway"', () => {
  const g = pickerGroups(EXERCISES, bodyweightOnly, new Set(['db_bench_press']));
  assert.ok(g.unavailable.some((e) => e.id === 'db_bench_press'));
  assert.ok(!g.restricted.some((e) => e.id === 'db_bench_press'));
  assert.ok(!g.available.some((e) => e.id === 'db_bench_press'));
  // With the equipment present, the restriction applies (Q25 warning path).
  const h = pickerGroups(EXERCISES, homeKit(), new Set(['db_bench_press']));
  assert.ok(h.restricted.some((e) => e.id === 'db_bench_press'));
  assert.ok(!h.available.some((e) => e.id === 'db_bench_press'));
});

test('F-04/Q25: a pain stop flags the movement even without a restriction entry, until it is reviewed', () => {
  const sessions = [painStop('2026-03-01', 'db_curl')];
  const noEntry = { ...defaultProfile(), restrictions: [] };
  assert.equal(painFlagged(sessions, noEntry, 'db_curl'), true);
  const flagged = new Set(EXERCISES.filter((e) => painFlagged(sessions, noEntry, e.id)).map((e) => e.id));
  const g = pickerGroups(EXERCISES, homeKit(), flagged);
  assert.ok(g.restricted.some((e) => e.id === 'db_curl'), 'shown under the warning group, not as a plain choice');
  assert.equal(painFlagged(sessions, { ...noEntry, painReviews: { db_curl: '2026-03-02T00:00:00Z' } }, 'db_curl'), false);
});

test('F-08: reported pain in a region leaves out movements that use it as a primary OR secondary mover', () => {
  const plan = planSession({ profile: defaultProfile(), equipment: homeKit(), sessions: [], unit: 'lb', readiness: { ...ready, pain: true, painRegions: ['shoulders'] }, minutes: 45, todayKey: '2026-03-03' });
  for (const p of plan.exercises) {
    const d = p.def;
    assert.ok(![...d.primary, ...d.secondary].includes('shoulders'), `${d.id} uses the painful region`);
  }
  const bench = getExercise('db_bench_press')!;
  assert.ok(bench.secondary.includes('shoulders') && !bench.primary.includes('shoulders'), 'fixture premise');
  // Soreness stays primary-only: a very sore region limits direct work, it isn't a stop.
  const sore = planSession({ profile: defaultProfile(), equipment: homeKit(), sessions: [], unit: 'lb', readiness: { ...ready, soreness: 'strong', sorenessRegions: ['shoulders'] }, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(sore.exercises.every((p) => !p.def.primary.includes('shoulders')));
});

test('F-11: after a pain stop, logged sets can\'t be edited, removed or undone', () => {
  let s = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl', 2), 'UTC');
  const e = s.exercises[0]!;
  const id = e.sets[0]!.id;
  s = S.updateSet(s, e.id, id, { load: { value: 10, unit: 'lb' }, reps: 8 });
  s = (S.completeSet(s, e.id, id) as { ok: true; session: Session }).session;
  s = S.reportPain(s, e.id);
  const before = structuredClone(s.exercises[0]);
  assert.deepEqual(S.updateSet(s, e.id, id, { reps: 20 }).exercises[0], before);
  assert.deepEqual(S.uncompleteSet(s, e.id, id).exercises[0], before);
  assert.deepEqual(S.removeSet(s, e.id, id).exercises[0], before);
  assert.deepEqual(S.completeSet(s, e.id, id), { ok: false, reason: 'pain_stopped' });
});

// ---------------------------------------------------------------- F-06, F-09, F-10 (coach details), plus the same cross-unit issue in recommend()

import { assessReadiness, inEquipmentUnit, practiceAdvice, recommend } from '../../src/domain/coach/index.ts';
import type { SetRecord } from '../../src/domain/types.ts';

const lbKit: EquipmentProfile = { id: 'lbk', name: 'Kit', location: 'home', active: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', items: [{ id: 'f', kind: 'dumbbell_fixed', unit: 'lb', weights: [10, 15, 16, 20] }] };
const go = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
let k = 0;
function ex(day: string, exerciseId: string, sets: Partial<SetRecord>[], o: { targetSets?: number; painStopped?: boolean; min?: number; max?: number } = {}): Session {
  const def = getExercise(exerciseId)!;
  k++;
  return {
    id: `r${k}-${day}`, title: 'F', source: 'manual', status: 'completed', dateKey: day, timezone: 'UTC',
    createdAt: `${day}T12:00:00Z`, updatedAt: `${day}T13:00:00Z`, startedAt: `${day}T12:00:00Z`, endedAt: `${day}T13:00:00Z`,
    exercises: [{
      id: `ri${k}`, exerciseId, targetSets: o.targetSets ?? sets.length, restSec: 90, form: 'clean',
      ...(def.metric === 'reps' ? { targetRepsMin: o.min ?? def.defaultReps![0], targetRepsMax: o.max ?? def.defaultReps![1] } : {}),
      ...(o.painStopped ? { painStopped: true } : {}),
      sets: sets.map((x, j) => ({ id: `rx${k}-${j}`, type: 'working', convention: def.convention, completed: true, ...x }) as SetRecord),
    }],
  };
}
const CURL = getExercise('db_curl')!;
const at = (load: number, unit: 'lb' | 'kg', reps: number[], rir: SetRecord['rir'] = '2-3') => reps.map((r, j) => ({ load: { value: load, unit }, reps: r, ...(j === reps.length - 1 ? { rir } : {}) }));

test('F-06/Q20: practice advice works when the set and the equipment use different units', () => {
  assert.deepEqual(practiceAdvice('4+', { value: 6.8, unit: 'kg' }, lbKit), { kind: 'try_next', load: { value: 16, unit: 'lb' } });
  assert.deepEqual(practiceAdvice('4+', { value: 15, unit: 'lb' }, lbKit), { kind: 'try_next', load: { value: 16, unit: 'lb' } });
  assert.deepEqual(practiceAdvice('0', { value: 6.8, unit: 'kg' }, lbKit), { kind: 'lighter', load: { value: 10, unit: 'lb' } });
  assert.equal(inEquipmentUnit({ value: 6.8, unit: 'kg' }, 'lb', [15, 16]), 15, 'matches the listed dumbbell');
  assert.ok(Math.abs(inEquipmentUnit({ value: 7.5, unit: 'kg' }, 'lb', [15, 16]) - 16.53) < 0.01, 'no listed match: plain conversion');
});

test('Q20: a kg history on lb equipment steps to the next real dumbbell, never the same one', () => {
  const r = recommend(CURL, { sessions: [ex('2026-03-01', 'db_curl', at(6.8, 'kg', [12, 12]))], equipment: lbKit, unit: 'kg', assessment: go });
  assert.equal(r.action, 'increase_load');
  assert.deepEqual(r.load, { value: 16, unit: 'lb' });
});

test('F-09: at the rep ceiling with the heaviest weight, the coach holds and says why (no "add 0 reps")', () => {
  const heavy = { ...lbKit, items: [{ id: 'f', kind: 'dumbbell_fixed' as const, unit: 'lb' as const, weights: [10, 20] }] };
  const r = recommend(CURL, { sessions: [ex('2026-03-01', 'db_curl', at(20, 'lb', [20, 20, 20]), { min: 18, max: 20 })], equipment: heavy, unit: 'lb', assessment: go });
  assert.equal(r.action, 'hold');
  assert.equal(r.reasons[0], 'REP_CEILING_REACHED');
  assert.ok(r.reasons.includes('AT_MAX_KNOWN_LOAD'));
  // Below the ceiling it still adds reps.
  const below = recommend(CURL, { sessions: [ex('2026-03-01', 'db_curl', at(20, 'lb', [12, 12]))], equipment: heavy, unit: 'lb', assessment: go });
  assert.equal(below.action, 'add_reps');
  assert.ok((below.repTotalTarget ?? 0) > 24);
});

test('F-10: plateau needs complete comparable exposures; lb and kg of the same dumbbell compare equal', () => {
  const kit = { ...lbKit, items: [{ id: 'f', kind: 'dumbbell_fixed' as const, unit: 'lb' as const, weights: [15, 20] }] };
  const rec = (s: Session[]) => recommend(CURL, { sessions: s, equipment: kit, unit: 'lb', assessment: go });
  // Same 15 lb dumbbell logged as lb, kg, lb with no gain → plateau.
  const mixedUnits = [ex('2026-03-01', 'db_curl', at(15, 'lb', [10, 9])), ex('2026-03-04', 'db_curl', at(6.8, 'kg', [10, 9])), ex('2026-03-07', 'db_curl', at(15, 'lb', [9, 9]))];
  assert.ok(rec(mixedUnits).reasons.includes('PLATEAU'));
  // An exposure in the window that was stopped for pain or missed a set doesn't form a plateau.
  const withPain = [ex('2026-03-01', 'db_curl', at(15, 'lb', [10, 9])), ex('2026-03-04', 'db_curl', at(15, 'lb', [10]), { targetSets: 2, painStopped: true }), ex('2026-03-07', 'db_curl', at(15, 'lb', [9, 9]))];
  assert.ok(!rec(withPain).reasons.includes('PLATEAU'));
  const withMissing = [ex('2026-03-01', 'db_curl', at(15, 'lb', [10, 9])), ex('2026-03-04', 'db_curl', at(15, 'lb', [10]), { targetSets: 2 }), ex('2026-03-07', 'db_curl', at(15, 'lb', [9, 9]))];
  assert.ok(!rec(withMissing).reasons.includes('PLATEAU'));
});
