// Self-reported form as a progression gate (relay 034, SPEC §6.3 and §9). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EquipmentProfile, Session, SetRecord } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import * as S from '../../src/domain/session.ts';
import { allClean, formOf } from '../../src/domain/form.ts';
import { assessReadiness, computePRs, newPRs, recommend, RULES_VERSION, type ReadinessAssessment } from '../../src/domain/coach/index.ts';
import { exerciseRecords, repBandRecords } from '../../src/domain/progress/index.ts';
import { buildLedger } from '../../src/domain/game/index.ts';
import { makeBackup, parseBackup, serializeBackup } from '../../src/domain/backup.ts';
import { SCHEMA_VERSION } from '../../src/domain/types.ts';
import { sampleData } from './fixtures.ts';

const kit = (weights: number[]): EquipmentProfile => ({
  id: 'eq-f', name: 'Form kit', location: 'home', active: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  items: [{ id: 'fx', kind: 'dumbbell_fixed', unit: 'lb', weights }, { id: 'b', kind: 'bench', adjustable: true, inclineAvailable: true }],
});
const ready: ReadinessAssessment = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
const ctx = (sessions: Session[], eq: EquipmentProfile | undefined = kit([15, 16, 20])) => ({ sessions, equipment: eq, unit: 'lb' as const, assessment: ready });

interface Spec { reps?: number; seconds?: number; load?: number; rir?: SetRecord['rir']; side?: 'left' | 'right'; clean?: boolean; pain?: boolean }
let n = 0;
function sess(day: string, exerciseId: string, sets: Spec[], o: { form?: 'clean' | 'breakdown'; targetSets?: number; painStopped?: boolean } = {}): Session {
  const def = getExercise(exerciseId)!;
  n++;
  const perSide = def.unilateral ? sets.length / 2 : sets.length;
  return {
    id: `f${n}-${day}`, title: 'Fixture', source: 'manual', status: 'completed', dateKey: day, timezone: 'UTC',
    createdAt: `${day}T12:00:00Z`, updatedAt: `${day}T13:00:00Z`, startedAt: `${day}T12:00:00Z`, endedAt: `${day}T13:00:00Z`,
    exercises: [{
      id: `fi${n}`, exerciseId, targetSets: o.targetSets ?? perSide, restSec: def.restSec,
      ...(def.metric === 'reps' ? { targetRepsMin: def.defaultReps![0], targetRepsMax: def.defaultReps![1] } : { targetSeconds: def.defaultSeconds }),
      ...(o.form ? { form: o.form } : {}),
      ...(o.painStopped ? { painStopped: true } : {}),
      sets: sets.map((s, k) => ({
        id: `fx${n}-${k}`, type: 'working' as const, convention: def.convention, completed: true, completedAt: `${day}T12:30:00Z`,
        ...(s.load !== undefined ? { load: { value: s.load, unit: 'lb' as const } } : {}),
        ...(s.reps !== undefined ? { reps: s.reps } : {}), ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
        ...(s.rir ? { rir: s.rir } : {}), ...(s.side ? { side: s.side } : {}), ...(s.clean ? { form: 'clean' as const } : {}), ...(s.pain ? { pain: true } : {}),
      })),
    }],
  };
}
const CURL = getExercise('db_curl')!;
const top = (rir: SetRecord['rir'] = '2-3', clean: boolean[] = [false, false, false]) =>
  [12, 12, 12].map((r, i) => ({ load: 15, reps: r, ...(i === 2 ? { rir } : {}), ...(clean[i] ? { clean: true } : {}) }));

test('form state: breakdown wins over any clean tick; clean needs explicit evidence; nothing is inferred', () => {
  assert.equal(formOf({}, {}), 'unreported');
  assert.equal(formOf({}, { form: 'clean' }), 'clean');
  assert.equal(formOf({ form: 'clean' }, {}), 'clean');
  assert.equal(formOf({ form: 'breakdown' }, { form: 'clean' }), 'breakdown');
  assert.equal(allClean({}, []), false, 'no sets is never clean');
  assert.equal(allClean({}, [{ form: 'clean' }, {}]), false);
  assert.equal(allClean({ form: 'clean' }, [{}, {}]), true);
  assert.ok(RULES_VERSION >= 'coach-1.1.0', 'form rules are part of coach-1.1.0 and later');
});

test('Q02 with form: unreported or partly clean holds with an explanation; movement-level or every-set clean increases', () => {
  const unreported = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top('4+'))]));
  assert.equal(unreported.action, 'hold');
  assert.deepEqual(unreported.load, { value: 15, unit: 'lb' });
  assert.ok(unreported.reasons.includes('HOLD_FORM_UNCONFIRMED'), 'reps 12/12/12 and 4+ left do not imply clean form');
  // Older builds only offered the tick on the last set: one clean set is not evidence for the others.
  const legacy = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top('2-3', [false, false, true]))]));
  assert.equal(legacy.action, 'hold');
  assert.ok(legacy.reasons.includes('HOLD_FORM_UNCONFIRMED'));
  const everySet = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top('2-3', [true, true, true]))]));
  assert.equal(everySet.action, 'increase_load');
  assert.deepEqual(everySet.load, { value: 16, unit: 'lb' });
  const movement = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top(), { form: 'clean' })]));
  assert.equal(movement.action, 'increase_load');
  assert.equal(movement.repsMin, 8);
});

test('Q03 with form: a large jump is only offered with clean evidence', () => {
  const eq = kit([15, 20]);
  const u = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top())], eq));
  assert.equal(u.action, 'hold');
  assert.equal(u.optionalLoad, undefined);
  assert.ok(u.reasons.includes('HOLD_FORM_UNCONFIRMED'));
  const c = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top(), { form: 'clean' })], eq));
  assert.equal(c.action, 'add_reps');
  assert.deepEqual(c.optionalLoad, { value: 20, unit: 'lb' });
});

test('Q04 with form: clean never overrides RIR 0, unknown effort, an unfinished set or pain', () => {
  const near = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top('0'), { form: 'clean' })]));
  assert.ok(near.action === 'hold' && near.reasons.includes('HOLD_NEAR_FAILURE'));
  const unknown = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', [{ load: 15, reps: 12 }, { load: 15, reps: 12 }, { load: 15, reps: 12 }], { form: 'clean' })]));
  assert.ok(unknown.action === 'hold' && unknown.reasons.includes('HOLD_TOP_EFFORT_UNKNOWN'));
  const pain = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top(), { form: 'clean', painStopped: true })]));
  assert.ok(pain.action === 'hold' && pain.reasons.includes('INCOMPLETE_DATA'));
});

test('Q05 with form: clean on a 2-of-3 session still gives no progression', () => {
  const r = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top().slice(0, 2).map((x, i) => (i === 1 ? { ...x, rir: '2-3' as const } : x)), { form: 'clean', targetSets: 3 })]));
  assert.equal(r.action, 'hold');
  assert.ok(r.reasons.includes('INCOMPLETE_DATA'));
});

test('breakdown: once holds (even at top of range, even with clean ticks); within range it also holds', () => {
  const r = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', top('4+', [true, true, true]), { form: 'breakdown' })]));
  assert.equal(r.action, 'hold');
  assert.deepEqual(r.load, { value: 15, unit: 'lb' });
  assert.ok(r.reasons.includes('HOLD_FORM_BREAKDOWN'));
  const within = recommend(CURL, ctx([sess('2026-03-01', 'db_curl', [{ load: 15, reps: 10 }, { load: 15, reps: 10 }, { load: 15, reps: 9, rir: '2-3' }], { form: 'breakdown' })]));
  assert.equal(within.action, 'hold');
  assert.equal(within.repTotalTarget, undefined, 'no extra reps asked after a breakdown');
});

test('repeated breakdown: two sessions in a row step back (lighter load, shorter hold, same bodyweight setup); a clean session in between resets', () => {
  const two = [sess('2026-03-03', 'db_curl', top(), { form: 'breakdown' }), sess('2026-03-01', 'db_curl', top(), { form: 'breakdown' })];
  const r = recommend(CURL, ctx(two, kit([12, 15, 16])));
  assert.equal(r.action, 'reduce');
  assert.deepEqual(r.load, { value: 12, unit: 'lb' });
  assert.ok(r.reasons.includes('REDUCE_REPEATED_BREAKDOWN'));
  const lightest = recommend(CURL, ctx(two, kit([15, 16])));
  assert.equal(lightest.action, 'hold', 'no lighter known weight: hold, never invent one');
  assert.ok(lightest.reasons.includes('REDUCE_REPEATED_BREAKDOWN'));
  const reset = [sess('2026-03-05', 'db_curl', top(), { form: 'breakdown' }), sess('2026-03-03', 'db_curl', top(), { form: 'clean' }), sess('2026-03-01', 'db_curl', top(), { form: 'breakdown' })];
  assert.ok(recommend(CURL, ctx(reset)).reasons.includes('HOLD_FORM_BREAKDOWN'));
  const pu = getExercise('elevated_pushup')!;
  const bw = recommend(pu, ctx([sess('2026-03-03', 'elevated_pushup', [{ reps: 15 }, { reps: 15, rir: '2-3' }], { form: 'breakdown' }), sess('2026-03-01', 'elevated_pushup', [{ reps: 15 }, { reps: 15, rir: '2-3' }], { form: 'breakdown' })], undefined));
  assert.equal(bw.action, 'hold');
  assert.ok(bw.reasons.includes('REDUCE_REPEATED_BREAKDOWN'));
  const plank = getExercise('incline_plank')!;
  const target = plank.defaultSeconds! + 10;
  const timed = (d: string) => ({ ...sess(d, 'incline_plank', [{ seconds: target }, { seconds: target, rir: '2-3' }], { form: 'breakdown' }) });
  const t = recommend(plank, ctx([timed('2026-03-03'), timed('2026-03-01')].map((s) => ({ ...s, exercises: s.exercises.map((e) => ({ ...e, targetSeconds: target })) })), undefined));
  assert.equal(t.action, 'reduce');
  assert.equal(t.seconds, target - 5);
});

test('unilateral: clean evidence must cover both sides; a breakdown covers both sides', () => {
  const row = getExercise('single_arm_db_row')!;
  const sets = (cleanLeft: boolean, cleanRight: boolean): Spec[] => [
    { load: 20, reps: 12, side: 'left', clean: cleanLeft }, { load: 20, reps: 12, side: 'right', clean: cleanRight },
    { load: 20, reps: 12, side: 'left', clean: cleanLeft }, { load: 20, reps: 12, side: 'right', clean: cleanRight, rir: '2-3' },
  ];
  const eq = kit([20, 22]);
  assert.ok(recommend(row, ctx([sess('2026-03-01', 'single_arm_db_row', sets(true, false))], eq)).reasons.includes('HOLD_FORM_UNCONFIRMED'));
  assert.equal(recommend(row, ctx([sess('2026-03-01', 'single_arm_db_row', sets(true, true))], eq)).action, 'increase_load');
  assert.equal(recommend(row, ctx([sess('2026-03-01', 'single_arm_db_row', sets(false, false), { form: 'clean' })], eq)).action, 'increase_load');
  assert.ok(recommend(row, ctx([sess('2026-03-01', 'single_arm_db_row', sets(true, true), { form: 'breakdown' })], eq)).reasons.includes('HOLD_FORM_BREAKDOWN'));
});

test('records: a breakdown movement is not comparable (no record, no "new record"); clean and unreported still count; edits recompute', () => {
  const base = sess('2026-03-01', 'db_curl', [{ load: 15, reps: 10 }]);
  const heavy = sess('2026-03-03', 'db_curl', [{ load: 20, reps: 10 }], { form: 'breakdown' });
  const prs = computePRs([base, heavy]);
  assert.ok(![...prs.values()].some((p) => p.value > 15 / 2.2046 + 0.01 && p.kind === 'max_load'), 'the breakdown 20 lb set is not a record');
  assert.deepEqual(newPRs(heavy, [base, heavy]), []);
  const recs = exerciseRecords([base, heavy]);
  assert.ok(![...repBandRecords([base, heavy]).values()].some((r) => r.sessionId === heavy.id), 'rep-band records skip it too');
  assert.ok(JSON.stringify(recs).includes(base.id) && !JSON.stringify(recs).includes(heavy.id));
  // Edit: change the report to clean (or clear it) and the record appears; back to breakdown and it goes again.
  const cleared = S.setMovementForm(heavy, heavy.exercises[0]!.id, undefined);
  assert.equal(cleared.exercises[0]!.form, undefined);
  assert.equal(newPRs(cleared, [base, cleared]).length > 0, true);
  const again = S.setMovementForm(cleared, heavy.exercises[0]!.id, 'breakdown');
  assert.deepEqual(newPRs(again, [base, again]), []);
});

test('XP: unknowns change nothing; explicit clean ticks keep their awards; a breakdown never earns a clean award', () => {
  const profile = { ...defaultProfile() };
  const d = (i: number) => `2026-02-${String(2 + i).padStart(2, '0')}`;
  const legacyClean = (day: string) => sess(day, 'db_bench_press', [{ reps: 10, load: 15, clean: true }]);
  const legacy = [legacyClean(d(0)), legacyClean(d(2)), legacyClean(d(4))];
  const before = buildLedger({ profile, sessions: legacy, equipment: [] });
  // Same data seen through the v6 rules (no movement report = unreported): identical ledger, no retroactive change.
  const resaved = legacy.map((s) => S.setMovementForm(s, s.exercises[0]!.id, undefined));
  const after = buildLedger({ profile, sessions: resaved.map((s, i) => ({ ...s, updatedAt: legacy[i]!.updatedAt })), equipment: [] });
  assert.equal(after.totalXp, before.totalXp);
  assert.deepEqual(after.events.map((e) => e.id), before.events.map((e) => e.id));
  assert.ok(before.events.some((e) => e.id === 'quest:q-clean-form-repeat'), 'explicit clean ticks still count');
  // A reported breakdown voids the clean ticks of that movement for clean awards.
  const broken = legacy.map((s) => S.setMovementForm(s, s.exercises[0]!.id, 'breakdown'));
  const l = buildLedger({ profile, sessions: broken, equipment: [] });
  assert.ok(!l.events.some((e) => e.id === 'quest:q-clean-form-repeat'));
});

test('backup v6: movement form round-trips; v5 backups import as unreported; invalid values reject the file', () => {
  assert.equal(SCHEMA_VERSION, 6);
  const s = S.setMovementForm(sess('2026-03-01', 'db_curl', top()), `fi${n}`, 'breakdown');
  const dataSet = { ...sampleData(), sessions: [s] };
  const r = parseBackup(serializeBackup(makeBackup(dataSet, 'test')));
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.backup.data.sessions[0]!.exercises[0]!.form, 'breakdown');
  const v5 = JSON.parse(serializeBackup(makeBackup({ ...dataSet, sessions: [sess('2026-03-01', 'db_curl', top())] }, 'old')));
  v5.schemaVersion = 5;
  const r5 = parseBackup(JSON.stringify(v5));
  assert.ok(r5.ok);
  if (r5.ok) {
    assert.equal(r5.backup.schemaVersion, 6);
    assert.equal(r5.backup.data.sessions[0]!.exercises[0]!.form, undefined);
  }
  const bad = JSON.parse(serializeBackup(makeBackup(dataSet, 'test')));
  bad.data.sessions[0].exercises[0].form = 'sloppy';
  const rb = parseBackup(JSON.stringify(bad));
  assert.equal(rb.ok, false);
});
