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
