// Coach engine tests (Phase 2). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EquipmentProfile, Profile, Readiness, Session, SetRecord } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import * as S from '../../src/domain/session.ts';
import {
  assessReadiness, daysBetween, estimateSeconds, isLargeJump, newPRs, computePRs, planSession, planToSession, practiceAdvice,
  recommend, RULES_VERSION, painFlagged, substitutes, weekStatus, nextTemplate, prefillReps, type ReadinessAssessment,
} from '../../src/domain/coach/index.ts';

// ---------------------------------------------------------------- fixtures

const kit = (weights: number[], extra: EquipmentProfile['items'] = []): EquipmentProfile => ({
  id: 'eq-test', name: 'Test kit', location: 'home', active: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  items: [{ id: 'fx', kind: 'dumbbell_fixed', unit: 'lb', weights }, { id: 'b', kind: 'bench', adjustable: true, inclineAvailable: true }, ...extra],
});

interface SetSpec { reps?: number; seconds?: number; load?: number; unit?: 'lb' | 'kg'; rir?: SetRecord['rir']; side?: 'left' | 'right'; type?: SetRecord['type']; incomplete?: boolean; band?: string; clean?: boolean }
let n = 0;
function done(day: string, exerciseId: string, sets: SetSpec[], opts: { targetSets?: number; min?: number; max?: number; seconds?: number; readiness?: Readiness; status?: Session['status']; painStopped?: boolean; note?: string; template?: 'A' | 'B'; form?: 'clean' | 'breakdown' } = {}): Session {
  const def = getExercise(exerciseId)!;
  n++;
  const working = sets.filter((s) => (s.type ?? 'working') === 'working');
  const perSide = def.unilateral ? working.length / 2 : working.length;
  return {
    id: `s${n}-${day}`, title: 'Fixture', source: opts.template ? 'coach' : 'manual', status: opts.status ?? 'completed', dateKey: day, timezone: 'America/New_York',
    createdAt: `${day}T12:00:00Z`, updatedAt: `${day}T13:00:00Z`, startedAt: `${day}T12:00:00Z`, endedAt: `${day}T13:00:00Z`,
    ...(opts.readiness ? { readiness: opts.readiness } : {}),
    ...(opts.template ? { plan: { rulesVersion: RULES_VERSION, kind: 'standard' as const, template: opts.template, minutesAvailable: 30, estimateMin: 25, reasons: [], dropped: [] } } : {}),
    exercises: [{
      id: `i${n}`, exerciseId, targetSets: opts.targetSets ?? perSide, restSec: def.restSec,
      ...(def.metric === 'reps' ? { targetRepsMin: opts.min ?? def.defaultReps![0], targetRepsMax: opts.max ?? def.defaultReps![1] } : { targetSeconds: opts.seconds ?? def.defaultSeconds }),
      ...(opts.painStopped ? { painStopped: true } : {}),
      ...(opts.form ? { form: opts.form } : {}),
      ...(opts.note ? { note: opts.note } : {}),
      sets: sets.map((s, k) => ({
        id: `x${n}-${k}`, type: s.type ?? 'working', convention: def.convention, completed: true, completedAt: `${day}T12:30:00Z`,
        ...(s.load !== undefined ? { load: { value: s.load, unit: s.unit ?? 'lb' } } : {}),
        ...(s.reps !== undefined ? { reps: s.reps } : {}), ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
        ...(s.rir ? { rir: s.rir } : {}), ...(s.side ? { side: s.side } : {}), ...(s.incomplete ? { incomplete: true } : {}), ...(s.band ? { bandLabel: s.band } : {}), ...(s.clean ? { form: 'clean' as const } : {}),
      })),
    }],
  };
}
const curl = (load: number, reps: number[], rir: SetRecord['rir'] = '2-3') => reps.map((r, i) => ({ load, reps: r, ...(i === reps.length - 1 ? { rir } : {}) }));
const ready: ReadinessAssessment = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
const ctx = (sessions: Session[], equipment: EquipmentProfile | undefined, a = ready) => ({ sessions, equipment, unit: 'lb' as const, assessment: a });
const profile = (p: Partial<Profile> = {}): Profile => ({ ...defaultProfile(), ...p });
const readyCheck: Readiness = { at: '2026-03-02T10:00:00Z', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false };
const CURL = getExercise('db_curl')!;

// ---------------------------------------------------------------- readiness tiers

test('readiness: skipped is limited (no promotion), never assumed ready', () => {
  const a = assessReadiness({ at: '', skipped: true });
  assert.equal(a.tier, 'limited');
  assert.equal(a.allowPromotion, false);
  assert.ok(a.reasons.includes('READINESS_SKIPPED'));
  assert.equal(assessReadiness(undefined).tier, 'limited');
});

test('readiness: poor sleep reduces; very low energy recovers; unwell stops', () => {
  assert.equal(assessReadiness({ ...readyCheck, sleep: 'poor' }).tier, 'reduced');
  assert.equal(assessReadiness({ ...readyCheck, energy: 'low' }).allowPromotion, false);
  assert.equal(assessReadiness({ ...readyCheck, energy: 'very_low' }).tier, 'recovery');
  assert.equal(assessReadiness({ ...readyCheck, unwell: true }).tier, 'stop');
  assert.equal(assessReadiness({ ...readyCheck, soreness: 'mild' }).tier, 'normal');
});

// ---------------------------------------------------------------- Q01 calibration, unknown stays unknown

test('Q01: no history → calibration from lightest known load; unsure adjustable adds no loads', () => {
  const eq = kit([5, 8, 12], [{ id: 'adj', kind: 'dumbbell_adjustable', unit: 'lb', settings: 'unsure', maxPerDumbbell: 50 }]);
  const r = recommend(CURL, ctx([], eq));
  assert.equal(r.action, 'calibrate');
  assert.equal(r.practiceSet, true);
  assert.deepEqual(r.load, { value: 5, unit: 'lb' });
  assert.equal(r.confidence, 'unverified');
  const onlyUnsure: EquipmentProfile = { ...eq, items: [{ id: 'adj', kind: 'dumbbell_adjustable', unit: 'lb', settings: 'unsure' }] };
  const r2 = recommend(CURL, ctx([], onlyUnsure));
  assert.equal(r2.load, undefined);
  assert.ok(r2.reasons.includes('LOADS_UNKNOWN'));
  // Every planned load is one the user listed.
  const plan = planSession({ profile: profile(), equipment: eq, sessions: [], unit: 'lb', readiness: readyCheck, minutes: 30, todayKey: '2026-03-02' });
  for (const p of plan.exercises) if (p.rec.load) assert.ok([5, 8, 12].includes(p.rec.load.value), `${p.def.id} load ${p.rec.load.value}`);
  assert.ok(plan.exercises.every((p) => p.rec.action === 'calibrate'));
});

test('calibration: practice feedback (easy → next known if small step; very hard → lighter)', () => {
  const eq = kit([10, 11, 15]);
  assert.deepEqual(practiceAdvice('4+', { value: 10, unit: 'lb' }, eq), { kind: 'try_next', load: { value: 11, unit: 'lb' } });
  assert.deepEqual(practiceAdvice('4+', { value: 11, unit: 'lb' }, eq), { kind: 'keep' }); // 11→15 is a large jump
  assert.deepEqual(practiceAdvice('0', { value: 11, unit: 'lb' }, eq), { kind: 'lighter', load: { value: 10, unit: 'lb' } });
  assert.deepEqual(practiceAdvice('2-3', { value: 11, unit: 'lb' }, eq), { kind: 'keep' });
});

// ---------------------------------------------------------------- Q02–Q04 double progression

test('Q02: 15 lb × 12/12/12 with reserve, next known 16 → 16 lb per dumbbell, back to low end', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12, 12]), { min: 8, max: 12, form: 'clean' })], kit([15, 16, 20])));
  assert.equal(r.action, 'increase_load');
  assert.deepEqual(r.load, { value: 16, unit: 'lb' });
  assert.equal(r.repsMin, 8);
  assert.ok(r.reasons.includes('INCREASE_LOAD'));
  const inst = planToSession({ ...planSession({ profile: profile(), equipment: kit([15, 16, 20]), sessions: [], unit: 'lb', minutes: 30, todayKey: '2026-03-02' }), exercises: [{ def: CURL, rec: r, sets: 3, restSec: 90, compound: false, slot: 'acc' }] }, { timeZone: 'UTC' }).exercises[0]!;
  assert.ok(inst.sets.every((x) => x.load?.value === 16 && x.convention === 'per_dumbbell' && x.reps === 8));
});

test('Q03: next known load 20 is a large jump → hold 15, build reps, 20 offered as an option', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12, 12]), { form: 'clean' })], kit([15, 20])));
  assert.equal(r.action, 'add_reps');
  assert.deepEqual(r.load, { value: 15, unit: 'lb' });
  assert.deepEqual(r.optionalLoad, { value: 20, unit: 'lb' });
  assert.ok(r.reasons.includes('LARGE_JUMP'));
  assert.ok(isLargeJump(15, 20, 'lb') && !isLargeJump(15, 16, 'lb') && !isLargeJump(50, 55, 'lb') && isLargeJump(50, 57.5, 'lb'));
});

test('Q04: top of range but RIR 0, unknown effort, or a set not finished → hold, no promotion', () => {
  const eq = kit([15, 16]);
  const r0 = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12, 12], '0'))], eq));
  assert.equal(r0.action, 'hold');
  assert.ok(r0.reasons.includes('HOLD_NEAR_FAILURE'));
  assert.equal(r0.load?.value, 15);
  const rU = recommend(CURL, ctx([done('2026-03-01', 'db_curl', [{ load: 15, reps: 12 }, { load: 15, reps: 12 }, { load: 15, reps: 12 }])], eq));
  assert.ok(rU.reasons.includes('HOLD_TOP_EFFORT_UNKNOWN'));
  const rI = recommend(CURL, ctx([done('2026-03-01', 'db_curl', [{ load: 15, reps: 12 }, { load: 15, reps: 12 }, { load: 15, reps: 12, rir: '2-3', incomplete: true }])], eq));
  assert.equal(rI.action, 'hold');
  assert.ok(rI.reasons.includes('HOLD_UNFINISHED'));
  // Within range but the last set had 0 left: hold, don't add reps.
  const rW = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [10, 9, 8], '0'))], eq));
  assert.equal(rW.action, 'hold');
  assert.ok(rW.reasons.includes('HOLD_NEAR_FAILURE'));
  // Readiness skipped: hold even when everything else qualifies.
  const rS = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12, 12]))], eq, assessReadiness({ at: '', skipped: true })));
  assert.ok(rS.reasons.includes('NO_PROMOTION_TODAY'));
});

test('within range → same load, +1–2 total reps; below range → lighter known load', () => {
  const eq = kit([12, 15, 16]);
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [10, 9, 8]))], eq));
  assert.equal(r.action, 'add_reps');
  assert.equal(r.load?.value, 15);
  assert.equal(r.repTotalTarget, 29);
  assert.deepEqual(prefillReps(r, 3), [10, 10, 9]);
  const low = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [8, 6, 5]))], eq));
  assert.equal(low.action, 'reduce');
  assert.equal(low.load?.value, 12);
});

test('poor-sleep session below range is not read as lost strength', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [8, 6, 5]), { readiness: { ...readyCheck, sleep: 'poor' } })], kit([12, 15])));
  assert.equal(r.action, 'hold');
  assert.ok(r.reasons.includes('POOR_DAY_NOT_COUNTED'));
  assert.equal(r.load?.value, 15);
});

test('max known load → progress by reps within a capped range; never a nonexistent weight', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(20, [12, 12]))], kit([10, 20])));
  assert.equal(r.load?.value, 20);
  assert.ok(r.reasons.includes('AT_MAX_KNOWN_LOAD'));
  assert.equal(r.repsMax, 14);
});

test('plateau over 3 comparable exposures → hold and review prompt', () => {
  const s = [done('2026-03-01', 'db_curl', curl(15, [10, 9])), done('2026-03-04', 'db_curl', curl(15, [10, 9])), done('2026-03-07', 'db_curl', curl(15, [9, 9]))];
  const r = recommend(CURL, ctx(s, kit([15, 20])));
  assert.equal(r.action, 'hold');
  assert.ok(r.reasons.includes('PLATEAU'));
});

test('mixed loads across sets → hold at the lighter load', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', [{ load: 12, reps: 12 }, { load: 15, reps: 10, rir: '2-3' }])], kit([12, 15])));
  assert.ok(r.reasons.includes('MIXED_LOADS'));
  assert.equal(r.load?.value, 12);
});

// ---------------------------------------------------------------- Q05 partial data

test('Q05: 2 of 3 planned sets → no progression from the missing set; guided resumes at the open set', () => {
  const r = recommend(CURL, ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12]), { targetSets: 3, status: 'partial' })], kit([15, 16])));
  assert.equal(r.action, 'hold');
  assert.ok(r.reasons.includes('INCOMPLETE_DATA'));
  let s = S.addExercise(S.startSession(S.createDraft({ timeZone: 'UTC' }), 'UTC'), 'db_curl', 3);
  const inst = s.exercises[0]!;
  for (const x of inst.sets.slice(0, 2)) {
    s = S.updateSet(s, inst.id, x.id, { reps: 10 });
    const c = S.completeSet(s, inst.id, x.id);
    assert.ok(c.ok);
    if (c.ok) s = c.session;
  }
  const restored = structuredClone(s); // as if reloaded from storage
  assert.deepEqual(S.guidedPosition(restored), { index: 0, setId: inst.sets[2]!.id });
});

// ---------------------------------------------------------------- Q06 / Q25 pain and restrictions

test('Q06: a pain-stopped movement is excluded from plans until the user clears it', () => {
  const eq = kit([10, 15]);
  const painful = done('2026-03-01', 'db_bench_press', [{ load: 15, reps: 8 }], { painStopped: true, template: 'A' });
  const p1 = planSession({ profile: profile({ experience: 'some' }), equipment: eq, sessions: [painful], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(!p1.exercises.some((p) => p.def.id === 'db_bench_press'));
  // Template alternates to B after A, so check exclusion list on A explicitly by planning with no A history.
  const p2 = planSession({ profile: profile({ experience: 'some' }), equipment: eq, sessions: [{ ...painful, plan: undefined, source: 'manual' }], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  assert.equal(p2.template, 'A');
  assert.ok(!p2.exercises.some((p) => p.def.id === 'db_bench_press'));
  assert.ok(p2.excluded.some((e) => e.exerciseId === 'db_bench_press' && e.reason === 'PAIN_EXCLUDED'));
  const cleared = profile({ experience: 'some', painReviews: { db_bench_press: '2026-03-02T00:00:00Z' } });
  const p3 = planSession({ profile: cleared, equipment: eq, sessions: [{ ...painful, plan: undefined, source: 'manual' }], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(p3.exercises.some((p) => p.def.id === 'db_bench_press'));
  // Pain reported in today's readiness for a movement or area also excludes it.
  const p4 = planSession({ profile: profile(), equipment: eq, sessions: [], unit: 'lb', readiness: { ...readyCheck, pain: true, painRegions: ['biceps'] }, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(!p4.exercises.some((p) => p.def.primary.includes('biceps')));
});

test('Q25: restricted movements are never recommended or offered as substitutes', () => {
  const pr = profile({ restrictions: [{ id: 'r1', exerciseId: 'db_bench_press', createdAt: '2026-01-01' }, { id: 'r2', exerciseId: 'elevated_pushup', createdAt: '2026-01-01' }] });
  const plan = planSession({ profile: pr, equipment: kit([10, 15]), sessions: [], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(!plan.exercises.some((p) => p.def.id === 'db_bench_press' || p.def.id === 'elevated_pushup'));
  assert.ok(plan.exercises.some((p) => p.def.id === 'incline_db_press'), 'safe alternative used');
  const subs = substitutes('incline_db_press', { profile: pr, equipment: kit([10]), sessions: [] });
  assert.ok(!subs.some((d) => d.id === 'db_bench_press' || d.id === 'elevated_pushup'));
});

// ---------------------------------------------------------------- Q07 readiness-adjusted plans

test('Q07: very low energy → recovery session; strong soreness → no hard direct work for that area', () => {
  const eq = kit([10, 15]);
  const rec = planSession({ profile: profile(), equipment: eq, sessions: [], unit: 'lb', readiness: { ...readyCheck, energy: 'very_low' }, minutes: 30, todayKey: '2026-03-03' });
  assert.equal(rec.kind, 'recovery');
  assert.ok(rec.exercises.every((p) => p.sets === 1 && p.def.convention === 'bodyweight'));
  const sore = planSession({ profile: profile(), equipment: eq, sessions: [], unit: 'lb', readiness: { ...readyCheck, soreness: 'strong', sorenessRegions: ['chest', 'quads'] }, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(!sore.exercises.some((p) => p.def.primary.includes('chest') || p.def.primary.includes('quads')));
  assert.ok(sore.reasons.includes('SORE_REGION_AVOIDED'));
  const stop = planSession({ profile: profile(), equipment: eq, sessions: [], unit: 'lb', readiness: { ...readyCheck, unwell: true }, minutes: 30, todayKey: '2026-03-03' });
  assert.equal(stop.kind, 'rest');
  assert.equal(stop.exercises.length, 0);
  const poor = planSession({ profile: profile({ experience: 'some' }), equipment: eq, sessions: [], unit: 'lb', readiness: { ...readyCheck, sleep: 'poor' }, minutes: 45, todayKey: '2026-03-03' });
  const normal = planSession({ profile: profile({ experience: 'some' }), equipment: eq, sessions: [], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  assert.ok(poor.exercises.reduce((a, p) => a + p.sets, 0) < normal.exercises.reduce((a, p) => a + p.sets, 0));
});

// ---------------------------------------------------------------- Q08 missed days and breaks

test('Q08: missed days add no make-up volume; a 2-week break gives a lighter return session', () => {
  const eq = kit([12, 15, 16]);
  const hist = [done('2026-03-01', 'db_curl', curl(15, [10, 10]), { template: 'B' })];
  const soon = planSession({ profile: profile(), equipment: eq, sessions: hist, unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-03' });
  const missed = planSession({ profile: profile({ weeklyTarget: { min: 3, max: 3 } }), equipment: eq, sessions: hist, unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-06' });
  assert.equal(missed.exercises.reduce((a, p) => a + p.sets, 0), soon.exercises.reduce((a, p) => a + p.sets, 0));
  const back = planSession({ profile: profile(), equipment: eq, sessions: hist, unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-20' });
  assert.equal(back.kind, 'return');
  assert.ok(back.exercises.length <= 4);
  const c = back.exercises.find((p) => p.def.id === 'db_curl');
  if (c) assert.equal(c.rec.load?.value, 12);
  const r = recommend(CURL, { ...ctx(hist, eq), returning: true });
  assert.equal(r.load?.value, 12);
  assert.ok(r.reasons.includes('RETURN_AFTER_BREAK'));
});

// ---------------------------------------------------------------- Q09 time budget

test('Q09: 10 minutes → short plan with honest estimate and full rest periods', () => {
  const plan = planSession({ profile: profile(), equipment: kit([10, 15]), sessions: [], unit: 'lb', readiness: readyCheck, minutes: 10, todayKey: '2026-03-03' });
  assert.equal(plan.kind, 'short');
  assert.ok(plan.exercises.length >= 2 && plan.exercises.length <= 3);
  for (const p of plan.exercises) assert.equal(p.restSec, p.def.restSec, 'rest never compressed');
  assert.equal(plan.estimateMin, Math.ceil(estimateSeconds(plan.exercises, 10) / 60));
  assert.ok(plan.fits ? plan.estimateMin <= 10 : plan.reasons.includes('TIME_TOO_SHORT'));
  const long = planSession({ profile: profile(), equipment: kit([10, 15]), sessions: [], unit: 'lb', readiness: readyCheck, minutes: 30, todayKey: '2026-03-03' });
  assert.ok(long.estimateMin <= 30 && long.exercises.length >= 4 && long.exercises.length <= 5);
});

// ---------------------------------------------------------------- Q10 equipment filter

test('Q10: profile without bench or dumbbells never gets exercises that need them', () => {
  const bands: EquipmentProfile = { ...kit([]), items: [{ id: 'b1', kind: 'band', label: 'Red', anchorAvailable: true }] };
  for (const t of ['2026-03-03', '2026-03-05']) {
    const plan = planSession({ profile: profile(), equipment: bands, sessions: [], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: t });
    assert.ok(plan.exercises.length > 0);
    assert.ok(plan.exercises.every((p) => !p.def.requires.includes('dumbbell') && !p.def.requires.includes('bench')));
  }
});

// ---------------------------------------------------------------- Q11 variants stay separate

test('Q11: hammer curl history does not feed curl progression or PRs', () => {
  const s = [done('2026-03-01', 'hammer_curl', curl(20, [12, 12]))];
  assert.equal(recommend(CURL, ctx(s, kit([15, 20]))).action, 'calibrate');
  const later = done('2026-03-04', 'db_curl', curl(15, [12, 12]));
  assert.equal(newPRs(later, [...s, later]).length, 0, 'first curl exposure is a baseline, not a record');
});

// ---------------------------------------------------------------- Q12 bodyweight

test('Q12: 25 elevated push-ups at an unknown angle → setup kept, no max or automatic harder variant', () => {
  const pu = getExercise('elevated_pushup')!;
  const s = [done('2026-03-01', 'elevated_pushup', [{ reps: 25 }, { reps: 25, rir: '2-3' }], { note: 'Kitchen counter', form: 'clean' })];
  const r = recommend(pu, ctx(s, undefined));
  assert.equal(r.load, undefined);
  assert.equal(r.exerciseId, 'elevated_pushup');
  assert.equal(r.setupNote, 'Kitchen counter');
  assert.ok(r.reasons.includes('BW_VARIANT_READY'));
  assert.ok((r.repsMax ?? 0) <= 20);
});

// ---------------------------------------------------------------- Q13 unilateral

test('Q13: unilateral sides stay separate; progression follows the weaker side', () => {
  const row = getExercise('single_arm_db_row')!;
  const s = [done('2026-03-01', 'single_arm_db_row', [
    { load: 20, reps: 12, side: 'left' }, { load: 20, reps: 10, side: 'right' },
    { load: 20, reps: 12, side: 'left' }, { load: 20, reps: 10, side: 'right', rir: '2-3' },
  ])];
  const r = recommend(row, ctx(s, kit([20, 22])));
  assert.equal(r.action, 'add_reps');
  assert.equal(r.load?.value, 20);
  assert.ok(r.reasons.includes('UNILATERAL_CONSERVATIVE'));
  assert.deepEqual(r.lastValues, [10, 10]);
  const prs = computePRs(s);
  assert.ok([...prs.values()].some((p) => p.side === 'left' && p.kind === 'reps_at_load' && p.value === 12));
  assert.ok([...prs.values()].some((p) => p.side === 'right' && p.kind === 'reps_at_load' && p.value === 10));
  assert.ok(![...prs.values()].some((p) => p.value === 22 || p.value === 40), 'no combined sides or loads');
});

test('bands and timed holds: no invented band force; time progresses in small steps', () => {
  const band = getExercise('band_row')!;
  const r = recommend(band, ctx([done('2026-03-01', 'band_row', [{ reps: 15, band: 'Red' }, { reps: 15, band: 'Red', rir: '4+' }], { form: 'clean' })], undefined));
  assert.equal(r.load, undefined);
  assert.equal(r.bandLabel, 'Red');
  assert.ok(r.reasons.includes('BAND_NEXT_READY'));
  const plank = getExercise('incline_plank')!;
  const t = recommend(plank, ctx([done('2026-03-01', 'incline_plank', [{ seconds: 20 }, { seconds: 20, rir: '2-3' }], { seconds: 20 })], undefined));
  assert.equal(t.seconds, 25);
  const t2 = recommend(plank, ctx([done('2026-03-01', 'incline_plank', [{ seconds: 20 }, { seconds: 15, rir: '2-3' }], { seconds: 20 })], undefined));
  assert.equal(t2.seconds, 20);
});

// ---------------------------------------------------------------- Q14 body metrics never steer the coach

test('Q14: body-composition data (if present) does not change plans', () => {
  const base = { equipment: kit([10, 15]), sessions: [done('2026-03-01', 'db_curl', curl(15, [12, 12]))], unit: 'lb' as const, readiness: readyCheck, minutes: 30, todayKey: '2026-03-03' };
  const a = planSession({ ...base, profile: profile() });
  const withMetrics = { ...profile(), bodyFatEstimate: 18, leanMassEstimate: 60, scaleWeight: 170 } as Profile;
  const b = planSession({ ...base, profile: withMetrics });
  assert.deepEqual(b, a);
});

// ---------------------------------------------------------------- Q16 guided/list share state

test('Q16: switching guided/list keeps the same set IDs, completion and timer', () => {
  let s = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl', 2), 'UTC');
  const inst = s.exercises[0]!;
  s = S.updateSet(s, inst.id, inst.sets[0]!.id, { reps: 10, load: { value: 15, unit: 'lb' } });
  const c = S.completeSet(s, inst.id, inst.sets[0]!.id);
  assert.ok(c.ok);
  if (!c.ok) return;
  s = S.startRest(c.session, 90, inst.id, 1_000);
  const ids = s.exercises[0]!.sets.map((x) => `${x.id}:${x.completed}`);
  const g = S.setMode(s, 'list');
  const back = S.setMode(g, 'guided');
  assert.deepEqual(back.exercises[0]!.sets.map((x) => `${x.id}:${x.completed}`), ids);
  assert.deepEqual(back.restTimer, s.restTimer);
  assert.equal(back.mode, 'guided');
});

test('swap keeps logged work and inserts the substitute', () => {
  let s = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl', 2), 'UTC');
  const inst = s.exercises[0]!;
  s = S.updateSet(s, inst.id, inst.sets[0]!.id, { reps: 10 });
  const c = S.completeSet(s, inst.id, inst.sets[0]!.id);
  if (!c.ok) throw new Error('complete failed');
  const swapped = S.swapExercise(c.session, inst.id, 'hammer_curl');
  assert.equal(swapped.exercises.length, 2);
  assert.equal(swapped.exercises[0]!.sets.length, 1);
  assert.equal(swapped.exercises[1]!.exerciseId, 'hammer_curl');
  const fresh = S.swapExercise(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl'), S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl').exercises[0]!.id, 'hammer_curl');
  assert.ok(fresh.exercises.length === 1);
});

// ---------------------------------------------------------------- Q20 units

test('Q20: lb history with kg display → recommendation keeps canonical lb loads; guardrail works in kg', () => {
  const r = recommend(CURL, { ...ctx([done('2026-03-01', 'db_curl', curl(15, [12, 12]), { form: 'clean' })], kit([15, 16])), unit: 'kg' });
  assert.deepEqual(r.load, { value: 16, unit: 'lb' });
  assert.ok(isLargeJump(10, 12.5, 'kg'));
  assert.ok(!isLargeJump(20, 22, 'kg'));
});

// ---------------------------------------------------------------- Q23 dates

test('Q23: weeks count training days by local date key, across DST and midnight', () => {
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2); // US DST starts 2026-03-08
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2); // DST ends 2026-11-01
  const p = profile({ weeklyTarget: { min: 2, max: 3 } });
  const s = [done('2026-03-09', 'db_curl', curl(10, [10])), done('2026-03-09', 'hammer_curl', curl(10, [10])), done('2026-03-08', 'db_curl', curl(10, [10]))];
  const w = weekStatus(s, p, '2026-03-11');
  assert.equal(w.weekKey, '2026-03-09');
  assert.equal(w.done, 1, 'two sessions on Monday = one training day; Sunday belongs to last week');
  assert.equal(w.daysSinceLast, 2);
  assert.equal(weekStatus(s, p, '2026-03-10').trainedYesterday, true);
});

test('templates alternate A/B so key lifts repeat', () => {
  assert.equal(nextTemplate([]), 'A');
  assert.equal(nextTemplate([done('2026-03-01', 'db_curl', curl(10, [10]), { template: 'A' })]), 'B');
});

// ---------------------------------------------------------------- Q26 nothing entered

test('Q26: skipped onboarding, no equipment → bodyweight calibration plan, unknowns stay unknown', () => {
  const plan = planSession({ profile: profile({ onboarding: { status: 'skipped', step: 0 } }), equipment: undefined, sessions: [], unit: 'lb', minutes: 25, todayKey: '2026-03-03' });
  assert.ok(plan.exercises.length >= 3);
  assert.ok(plan.exercises.every((p) => p.def.requires.length === 0 && p.rec.load === undefined));
  assert.ok(plan.reasons.includes('READINESS_SKIPPED'));
  const s = planToSession(plan, { timeZone: 'UTC' });
  assert.equal(s.source, 'coach');
  assert.equal(s.mode, 'guided');
  assert.ok(s.exercises.every((e) => e.sets[0]!.type === 'practice'));
});

// ---------------------------------------------------------------- PRs

test('PRs: only comparable working sets; warm-ups, practice, unfinished and pain sets never count', () => {
  const a = done('2026-03-01', 'db_curl', curl(15, [10, 10]));
  const b = done('2026-03-04', 'db_curl', [{ load: 25, reps: 5, type: 'warmup' }, { load: 25, reps: 5, type: 'practice' }, { load: 20, reps: 6, incomplete: true }, { load: 15, reps: 12, rir: '2-3' }]);
  const prs = newPRs(b, [a, b]);
  assert.deepEqual(prs.map((p) => `${p.kind}:${p.value}`).sort(), ['reps_at_load:12']);
  assert.deepEqual(newPRs(b, [a, b]), prs, 'idempotent');
  const c = done('2026-03-07', 'db_curl', [{ load: 20, reps: 8 }], { painStopped: true });
  assert.equal(newPRs(c, [a, b, c]).length, 0);
});

test('repeat-last never carries stale coach advice into a manual draft', () => {
  const plan = planSession({ profile: profile(), equipment: kit([10]), sessions: [], unit: 'lb', readiness: readyCheck, minutes: 30, todayKey: '2026-03-03' });
  const s = { ...planToSession(plan, { timeZone: 'UTC' }), status: 'completed' as const };
  const copy = S.repeatAsDraft(s, 'UTC');
  assert.equal(copy.source, 'manual');
  assert.ok(copy.exercises.every((e) => e.coach === undefined));
});

// ---------------------------------------------------------------- F-02 (Grok independent review 034): abandoned workouts

test('F-02: an abandoned workout never changes progression; partial workouts and pain safeguards still apply', () => {
  const eq = kit([12, 15, 16]);
  const base = [done('2026-03-01', 'db_curl', curl(15, [12, 12, 12]), { form: 'clean' })];
  const before = recommend(CURL, ctx(base, eq));
  assert.equal(before.action, 'increase_load');
  // A later abandoned workout with one short set: same recommendation as without it.
  const short = done('2026-03-02', 'db_curl', curl(15, [6]), { status: 'abandoned', targetSets: 3 });
  assert.deepEqual(recommend(CURL, ctx([...base, short], eq)), before);
  // A later abandoned workout that looks like a breakdown-free top-of-range session can't promote either.
  const onlyAbandoned = [done('2026-03-01', 'db_curl', curl(15, [12, 12, 12]), { form: 'clean', status: 'abandoned' })];
  const fresh = recommend(CURL, ctx(onlyAbandoned, eq));
  assert.deepEqual(fresh, recommend(CURL, ctx([], eq)));
  assert.equal(fresh.action, 'calibrate');
  // Two below-range abandoned workouts don't reduce, and a repeated-breakdown pair needs real workouts.
  const low = [done('2026-03-02', 'db_curl', curl(15, [5, 5, 5]), { status: 'abandoned' }), done('2026-03-03', 'db_curl', curl(15, [5, 5, 5]), { status: 'abandoned' })];
  assert.deepEqual(recommend(CURL, ctx([...base, ...low], eq)), before);
  // A valid partial ("ended early, save what I did") still counts: 2 of 3 sets → no progression from the missing set.
  const partial = done('2026-03-02', 'db_curl', curl(15, [12, 12]), { status: 'partial', targetSets: 3, form: 'clean' });
  const p = recommend(CURL, ctx([...base, partial], eq));
  assert.equal(p.action, 'hold');
  assert.ok(p.reasons.includes('INCOMPLETE_DATA'));
  // Pain reported in an abandoned workout still excludes the movement from plans until reviewed.
  const pain = done('2026-03-02', 'db_curl', curl(15, [8]), { status: 'abandoned', painStopped: true });
  assert.equal(painFlagged([...base, pain], profile(), 'db_curl'), true);
  const plan = planSession({ profile: profile(), equipment: eq, sessions: [...base, pain], unit: 'lb', readiness: readyCheck, minutes: 45, todayKey: '2026-03-04' });
  assert.ok(!plan.exercises.some((e) => e.def.id === 'db_curl'));
  assert.equal(painFlagged([...base, pain], profile({ painReviews: { db_curl: '2026-03-03T00:00:00Z' } }), 'db_curl'), false);
});
