// Progress dashboard tests (Phase 3): exercise records, training consistency, optional body measurements.
// Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AppData, Measurement, Session, SetRecord, Side } from '../../src/domain/types.ts';
import { SCHEMA_VERSION } from '../../src/domain/types.ts';
import { defaultProfile, emptyAppData } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import { makeBackup, parseBackup, serializeBackup } from '../../src/domain/backup.ts';
import { computePRs, newPRs, planSession } from '../../src/domain/coach/index.ts';
import { buildLedger } from '../../src/domain/game/index.ts';
import { buildEffort } from '../../src/domain/game/effort.ts';
import { avatarFor } from '../../src/domain/game/avatar.ts';
import { consistency, entriesNewestFirst, exerciseRecords, measurementProblems, rangeStart, series, storedMeasurementProblems, displayValue } from '../../src/domain/progress/index.ts';
import { homeKit } from './fixtures.ts';

// ---------------------------------------------------------------- fixtures

interface SetSpec { reps?: number; seconds?: number; load?: number; unit?: 'lb' | 'kg'; type?: SetRecord['type']; pain?: boolean; incomplete?: boolean; side?: Side; rir?: SetRecord['rir']; completed?: boolean }
let n = 0;
function sess(day: string, exerciseId = 'db_bench_press', sets: SetSpec[] = [{ reps: 10, load: 15 }], opts: { status?: Session['status']; painStopped?: boolean; hour?: number } = {}): Session {
  const def = getExercise(exerciseId)!;
  n++;
  const h = String(opts.hour ?? 12).padStart(2, '0');
  return {
    id: `p${n}-${day}`, title: 'Fixture', source: 'manual', status: opts.status ?? 'completed', dateKey: day, timezone: 'America/New_York',
    createdAt: `${day}T${h}:00:00Z`, updatedAt: `${day}T${h}:50:00Z`, startedAt: `${day}T${h}:00:00Z`, endedAt: `${day}T${h}:45:00Z`,
    exercises: [{
      id: `pi${n}`, exerciseId, targetSets: sets.length, restSec: 90, ...(opts.painStopped ? { painStopped: true } : {}),
      sets: sets.map((s, k) => ({
        id: `px${n}-${k}`, type: s.type ?? 'working', convention: def.convention, completed: s.completed ?? true, completedAt: `${day}T${h}:30:00Z`,
        ...(s.load !== undefined ? { load: { value: s.load, unit: s.unit ?? 'lb' } } : {}),
        ...(s.reps !== undefined ? { reps: s.reps } : {}), ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
        ...(s.side ? { side: s.side } : {}), ...(s.rir ? { rir: s.rir } : {}),
        ...(s.pain ? { pain: true } : {}), ...(s.incomplete ? { incomplete: true } : {}),
      })),
    }],
  };
}
const day = (i: number) => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10); // 2026-01-05 is a Monday

function meas(kind: Measurement['kind'], value: number, unit: Measurement['unit'], dateKey: string, extra: Partial<Measurement> = {}): Measurement {
  n++;
  return { id: `m${n}`, kind, value, unit, dateKey, timezone: 'UTC', method: kind === 'body_weight' ? 'scale' : 'smart_scale_bia', source: 'manual', createdAt: `${dateKey}T07:00:00.000Z`, updatedAt: `${dateKey}T07:00:00.000Z`, ...extra };
}

function app(sessions: Session[], measurements: Measurement[] = []): AppData {
  return { ...emptyAppData(), equipment: [homeKit()], sessions, measurements };
}

// ---------------------------------------------------------------- records

test('records: same eligibility as workout PRs: warm-ups, practice, unfinished, pain sets, pain-stopped movements and stopped sessions never count', () => {
  const sessions = [
    sess(day(0), 'db_bench_press', [{ reps: 10, load: 15 }, { reps: 3, load: 40, type: 'warmup' }, { reps: 5, load: 35, type: 'practice' }, { reps: 4, load: 30, incomplete: true }, { reps: 6, load: 25, pain: true }]),
    sess(day(1), 'db_bench_press', [{ reps: 8, load: 50 }], { painStopped: true }),
    sess(day(2), 'db_bench_press', [{ reps: 8, load: 45 }], { status: 'abandoned' }),
    sess(day(3), 'db_bench_press', [{ reps: 8, load: 45 }], { status: 'in_progress' }),
    sess(day(4), 'db_bench_press', [{ reps: 12, load: 20, completed: false }]),
  ];
  const [g] = exerciseRecords(sessions);
  assert.ok(g);
  assert.equal(g.maxLoad?.value, computePRs(sessions).get('db_bench_press|max_load||')?.value, 'same numbers as the workout PR rules');
  assert.equal(g.maxLoad?.set.load?.value, 15);
  assert.equal(g.maxLoad?.sessionId, sessions[0]!.id, 'source session');
  assert.equal(g.maxLoad?.dateKey, day(0), 'date');
  assert.equal(g.repsAtLoad.length, 1);
});

test('records: ended-early (partial) sessions count; records come with date, source session and raw units', () => {
  const a = sess(day(0), 'db_curl', [{ reps: 10, load: 15 }]);
  const b = sess(day(2), 'db_curl', [{ reps: 8, load: 9, unit: 'kg' }], { status: 'partial' });
  const [g] = exerciseRecords([a, b]);
  assert.equal(g?.maxLoad?.sessionId, b.id, '9 kg ≈ 19.8 lb beats 15 lb');
  assert.deepEqual(g?.maxLoad?.set.load, { value: 9, unit: 'kg' }, 'raw load kept as entered');
  assert.deepEqual(g?.repsAtLoad.map((r) => r.context), ['9kg', '6.8kg'], 'heaviest load first');
});

test('records: per side, never combined; bodyweight, band and timed records', () => {
  const s1 = sess(day(0), 'single_arm_db_row', [{ reps: 10, load: 20, side: 'left' }, { reps: 12, load: 20, side: 'right' }]);
  const s2 = sess(day(1), 'elevated_pushup', [{ reps: 14 }, { reps: 16 }]);
  const s3 = sess(day(2), 'incline_plank', [{ seconds: 30 }, { seconds: 45 }]);
  const recs = exerciseRecords([s1, s2, s3]);
  const row = recs.filter((g) => g.exerciseId === 'single_arm_db_row');
  assert.deepEqual(row.map((g) => g.side), ['left', 'right']);
  assert.deepEqual(row.map((g) => g.repsAtLoad[0]?.value), [10, 12]);
  assert.equal(recs.find((g) => g.exerciseId === 'elevated_pushup')?.maxReps[0]?.value, 16);
  assert.equal(recs.find((g) => g.exerciseId === 'incline_plank')?.maxSeconds[0]?.value, 45);
  assert.equal(recs.find((g) => g.exerciseId === 'incline_plank')?.maxLoad, undefined, 'no load invented for an unloaded hold');
});

test('records: separate exercise IDs keep separate records (curl vs hammer curl)', () => {
  const recs = exerciseRecords([sess(day(0), 'db_curl', [{ reps: 10, load: 15 }]), sess(day(1), 'hammer_curl', [{ reps: 10, load: 25 }])]);
  assert.deepEqual(recs.map((g) => [g.exerciseId, g.maxLoad?.set.load?.value]).sort(), [['db_curl', 15], ['hammer_curl', 25]]);
});

test('records recompute after edits and deletions; ties keep the earlier session', () => {
  const a = sess(day(0), 'db_bench_press', [{ reps: 10, load: 20 }]);
  const b = sess(day(3), 'db_bench_press', [{ reps: 10, load: 25 }]);
  const c = sess(day(5), 'db_bench_press', [{ reps: 10, load: 25 }]);
  assert.equal(exerciseRecords([a, b, c])[0]?.maxLoad?.sessionId, b.id, 'a tie does not move the record');
  // Delete the record session: the record falls back to the next qualifying source.
  assert.equal(exerciseRecords([a, c])[0]?.maxLoad?.sessionId, c.id);
  assert.equal(exerciseRecords([a])[0]?.maxLoad?.set.load?.value, 20);
  // Edit: the 25 lb sets are marked as pain sets afterwards → no longer eligible.
  const edited = [a, b, c].map((s) => (s === a ? s : { ...s, exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, pain: true })) })) }));
  assert.equal(exerciseRecords(edited)[0]?.maxLoad?.sessionId, a.id);
  // Order of storage never matters.
  assert.deepEqual(exerciseRecords([c, a, b]), exerciseRecords([a, b, c]));
  // The workout's "New records" list and the dashboard agree on the source session.
  assert.equal(newPRs(b, [a, b, c]).find((r) => r.kind === 'max_load')?.sessionId, b.id);
});

test('records, consistency and measurements survive a backup round-trip unchanged (restore)', () => {
  const sessions = [sess(day(0)), sess(day(2), 'db_curl', [{ reps: 8, load: 9, unit: 'kg' }], { status: 'partial' })];
  const ms = [meas('body_weight', 180.4, 'lb', day(1), { note: 'morning' }), meas('body_fat', 21.5, '%', day(1)), meas('lean_mass', 64, 'kg', day(2), { method: 'dexa' })];
  const d = app(sessions, ms);
  const r = parseBackup(serializeBackup(makeBackup(d, '0.3.0')));
  assert.ok(r.ok, r.ok ? '' : r.errors.join('; '));
  if (!r.ok) return;
  assert.equal(r.backup.schemaVersion, SCHEMA_VERSION);
  assert.equal(r.counts.measurements, 3);
  assert.deepEqual(r.backup.data.measurements, ms);
  assert.deepEqual(exerciseRecords(r.backup.data.sessions), exerciseRecords(sessions));
  assert.deepEqual(consistency(r.backup.data.sessions, r.backup.data.profile, day(6), 4), consistency(sessions, d.profile, day(6), 4));
});

// ---------------------------------------------------------------- consistency

test('consistency: training days per Monday week; several sessions on one day count once; stopped, draft and in-progress never count', () => {
  const sessions = [
    sess(day(0), 'db_bench_press', undefined, { hour: 8 }),
    sess(day(0), 'db_curl', undefined, { hour: 18 }),
    sess(day(2), 'db_bench_press', undefined, { status: 'partial' }),
    sess(day(3), 'db_bench_press', undefined, { status: 'abandoned' }),
    sess(day(4), 'db_bench_press', undefined, { status: 'draft' }),
    sess(day(5), 'db_bench_press', undefined, { status: 'in_progress' }),
    sess(day(9), 'db_bench_press'),
  ];
  const c = consistency(sessions, defaultProfile(), day(10), 4);
  assert.equal(c.weeks.length, 4);
  assert.equal(c.fromKey, rangeStart(day(10), 4));
  assert.equal(c.fromKey, '2025-12-22');
  const w1 = c.weeks.find((w) => w.weekKey === day(0))!;
  assert.deepEqual([w1.trainingDays, w1.completed, w1.endedEarly], [2, 2, 1]);
  assert.equal(c.weeks.find((w) => w.weekKey === day(7))?.trainingDays, 1);
  assert.deepEqual([c.totalDays, c.weeksWithTraining, c.averagePerWeek], [3, 2, 0.8]);
});

test('consistency: window lengths 4/12/26, nothing after today, rest weeks are just zero (no penalty fields)', () => {
  const sessions = [sess(day(0)), sess(day(200))];
  for (const w of [4, 12, 26]) {
    const c = consistency(sessions, defaultProfile(), day(20), w);
    assert.equal(c.weeks.length, w);
    assert.equal(c.weeks.at(-1)?.weekKey, '2026-01-19', 'last row is the current week');
    assert.equal(c.totalDays, 1, 'future-dated session ignored');
    assert.deepEqual(Object.keys(c.weeks[0]!).sort(), ['completed', 'endedEarly', 'trainingDays', 'weekKey']);
  }
});

test('consistency: the target shown for each week is the one in effect then (changes apply forward only)', () => {
  const profile = { ...defaultProfile(), weeklyTarget: { min: 3, max: 3 }, weeklyTargetHistory: [{ fromDateKey: day(0), target: { min: 2, max: 3 } }, { fromDateKey: day(9), target: { min: 3, max: 3 } }] };
  const c = consistency([], profile, day(16), 4);
  assert.deepEqual(c.weeks.map((w) => w.target ?? null), [null, { min: 2, max: 3 }, { min: 2, max: 3 }, { min: 3, max: 3 }]);
});

test('consistency uses local date keys (late-night and DST sessions stay on their training day)', () => {
  // 2026-03-08 is the US DST change (a Sunday); 23:30 local on Sunday is still that week.
  const late = { ...sess('2026-03-08'), startedAt: '2026-03-09T03:30:00Z', endedAt: '2026-03-09T04:15:00Z' };
  const c = consistency([late], defaultProfile(), '2026-03-10', 4);
  assert.equal(c.weeks.find((w) => w.weekKey === '2026-03-02')?.trainingDays, 1);
  assert.equal(c.weeks.find((w) => w.weekKey === '2026-03-09')?.trainingDays, 0);
});

// ---------------------------------------------------------------- measurements

test('measurement validation: ranges per unit, units per kind, methods per kind, real past dates, note length', () => {
  const ok = { kind: 'body_weight' as const, value: 180, unit: 'lb' as const, dateKey: '2026-01-05', method: 'scale' as const };
  assert.deepEqual(measurementProblems(ok, '2026-01-05'), []);
  assert.deepEqual(measurementProblems({ ...ok, value: 82, unit: 'kg' }, '2026-01-05'), []);
  const bad = (patch: object) => measurementProblems({ ...ok, ...patch }, '2026-01-05');
  assert.ok(bad({ value: undefined }).includes('Enter a number.'));
  assert.ok(bad({ value: 1800 }).some((p) => p.startsWith('Enter a value between')), 'typo guard');
  assert.ok(bad({ value: 600, unit: 'kg' }).some((p) => p.startsWith('Enter a value between')), 'kg range applies to kg entries');
  assert.ok(bad({ unit: '%' }).some((p) => p.includes("can't be recorded in %")));
  assert.ok(bad({ dateKey: '2026-01-06' }).includes("The date can't be in the future."));
  assert.ok(bad({ dateKey: '2026-02-30' }).includes('Choose a valid date.'));
  assert.ok(bad({ dateKey: '' }).includes('Choose a valid date.'));
  assert.ok(bad({ method: 'calipers' }).includes('Choose how it was measured.'), 'calipers do not measure body weight');
  assert.ok(bad({ note: 'x'.repeat(201) }).some((p) => p.startsWith('Keep the note')));
  const bf = { kind: 'body_fat' as const, value: 22, unit: '%' as const, dateKey: '2026-01-05', method: 'smart_scale_bia' as const };
  assert.deepEqual(measurementProblems(bf, '2026-01-05'), []);
  assert.ok(measurementProblems({ ...bf, unit: 'lb' }, '2026-01-05').length > 0, 'body fat only in %');
  assert.ok(measurementProblems({ ...bf, value: 90 }, '2026-01-05').length > 0);
  const lean = { kind: 'lean_mass' as const, value: 140, unit: 'lb' as const, dateKey: '2026-01-05', method: 'dexa' as const };
  assert.deepEqual(measurementProblems(lean, '2026-01-05'), []);
  assert.ok(measurementProblems({ ...lean, unit: '%' }, '2026-01-05').length > 0, 'lean mass is a mass, not a %');
  assert.ok(measurementProblems({ ...lean, method: 'scale' }, '2026-01-05').length > 0, 'a plain scale cannot estimate lean mass');
});

test('measurements: raw values kept; display converts; points are raw (no averaging, no fill-in); newest-first list', () => {
  const list = [meas('body_weight', 82, 'kg', day(2)), meas('body_weight', 180, 'lb', day(0)), meas('body_weight', 181, 'lb', day(0)), meas('body_fat', 21, '%', day(1))];
  const s = series(list, 'body_weight', 'lb');
  assert.equal(s.unit, 'lb');
  assert.deepEqual(s.points.map((p) => [p.dateKey, p.value]), [[day(0), 180], [day(0), 181], [day(2), 180.8]]);
  assert.deepEqual(series(list, 'body_weight', 'kg').points.map((p) => p.value), [81.6, 82.1, 82]);
  assert.equal(list[0]!.value, 82, 'stored value untouched');
  assert.deepEqual(displayValue({ value: 21, unit: '%' }, 'kg'), { value: 21, unit: '%' });
  assert.deepEqual(series(list, 'body_weight', 'lb', day(1)).points.length, 1, 'range filter');
  assert.deepEqual(entriesNewestFirst(list, 'body_weight').map((m) => m.dateKey), [day(2), day(0), day(0)]);
});

test('measurements: nothing is inferred: lean mass stays empty when only weight and body fat exist', () => {
  const list = [meas('body_weight', 180, 'lb', day(0)), meas('body_fat', 20, '%', day(0))];
  assert.deepEqual(series(list, 'lean_mass', 'lb').points, []);
  assert.deepEqual(series(list, 'body_fat', 'lb').points.map((p) => p.value), [20]);
  assert.equal(series(list, 'body_fat', 'lb').unit, '%');
});

test('measurements are independent of XP, quests, avatar, muscle-group effort and the coach', () => {
  const sessions = [sess(day(0)), sess(day(2)), sess(day(4), 'db_curl')];
  const plain = app(sessions);
  const many = app(sessions, Array.from({ length: 60 }, (_, i) => [meas('body_weight', 200 - i / 2, 'lb', day(i)), meas('body_fat', 30 - i / 10, '%', day(i)), meas('lean_mass', 140 + i / 5, 'lb', day(i))]).flat());
  const a = buildLedger(plain);
  const b = buildLedger(many);
  assert.deepEqual(b, a, 'XP ledger and quests unchanged');
  assert.deepEqual(avatarFor(b.totalXp, many.profile.avatar), avatarFor(a.totalXp, plain.profile.avatar));
  assert.deepEqual(buildEffort(many.sessions, day(10)), buildEffort(plain.sessions, day(10)));
  const input = { profile: plain.profile, equipment: homeKit(), sessions, unit: 'lb' as const, minutes: 30, todayKey: day(10) };
  assert.deepEqual(planSession(input), planSession({ ...input, profile: many.profile, sessions: many.sessions }));
  // Structural: coach and game source never import the progress module.
  for (const dir of ['coach', 'game']) {
    const p = join(import.meta.dirname, '../../src/domain', dir);
    for (const f of readdirSync(p)) assert.doesNotMatch(readFileSync(join(p, f), 'utf8'), /from '\.\.\/progress\/|\bMeasurement\b|\.measurements\b/, `${dir}/${f}`);
  }
});

test('backup v5: measurements validated; older backups (v1–v4) import with an empty list; malformed entries reject the whole file', () => {
  const base = app([sess(day(0))], [meas('body_weight', 180, 'lb', day(0))]);
  for (const v of [1, 2, 3, 4]) {
    const old = JSON.parse(serializeBackup(makeBackup(base, '0.3.0')));
    old.schemaVersion = v;
    delete old.data.measurements;
    const r = parseBackup(JSON.stringify(old));
    assert.ok(r.ok, `v${v}: ${r.ok ? '' : r.errors.join('; ')}`);
    if (r.ok) {
      assert.deepEqual(r.backup.data.measurements, []);
      assert.equal(r.backup.schemaVersion, SCHEMA_VERSION);
    }
  }
  const missing = JSON.parse(serializeBackup(makeBackup(base, '0.3.0')));
  delete missing.data.measurements;
  assert.equal(parseBackup(JSON.stringify(missing)).ok, false, 'a v5 backup must carry its list');
  const cases: [string, (m: Record<string, unknown>) => void][] = [
    ['kind', (m) => (m.kind = 'muscle_mass')],
    ['unit', (m) => (m.unit = '%')],
    ['value', (m) => (m.value = '180')],
    ['range', (m) => (m.value = 5000)],
    ['date', (m) => (m.dateKey = '2026-13-01')],
    ['method', (m) => (m.method = 'guess')],
    ['source', (m) => (m.source = 'device')],
    ['id', (m) => delete m.id],
    ['createdAt', (m) => (m.createdAt = 'yesterday')],
    ['note', (m) => (m.note = 42)],
  ];
  for (const [label, mutate] of cases) {
    const b = JSON.parse(serializeBackup(makeBackup(base, '0.3.0')));
    mutate(b.data.measurements[0]);
    const r = parseBackup(JSON.stringify(b));
    assert.equal(r.ok, false, label);
    if (!r.ok) assert.ok(r.errors.some((e) => e.startsWith('measurements[0]')), `${label}: ${r.errors.join('; ')}`);
  }
  const dup = JSON.parse(serializeBackup(makeBackup(base, '0.3.0')));
  dup.data.measurements.push({ ...dup.data.measurements[0] });
  const rd = parseBackup(JSON.stringify(dup));
  assert.equal(rd.ok, false);
  const notList = JSON.parse(serializeBackup(makeBackup(base, '0.3.0')));
  notList.data.measurements = {};
  assert.equal(parseBackup(JSON.stringify(notList)).ok, false);
  assert.deepEqual(storedMeasurementProblems(base.measurements[0]), []);
});

// ---------------------------------------------------------------- records by rep band (relay 029)

import { repBandOf, repBandsFor, repBandRecords, repBandLabel } from '../../src/domain/progress/index.ts';

const bandRows = (g: ReturnType<typeof exerciseRecords>[number] | undefined) => (g?.loadByRepBand ?? []).map((r) => [repBandLabel(r.band), r.set.load?.value, r.set.reps, r.dateKey]);

test('rep bands: 25×5, 20×10, 20×15 curls keep the 10-rep set (QA repro); overall and reps-at-load records unchanged', () => {
  const s = sess(day(0), 'db_curl', [{ reps: 5, load: 25 }, { reps: 10, load: 20 }, { reps: 15, load: 20 }]);
  const [g] = exerciseRecords([s]);
  assert.deepEqual(bandRows(g), [
    ['1–7 reps (below exercise range)', 25, 5, day(0)],
    ['8–12 reps (exercise range)', 20, 10, day(0)],
    ['13+ reps (above exercise range)', 20, 15, day(0)],
  ]);
  assert.equal(g?.loadByRepBand[1]?.sessionId, s.id, 'source session');
  assert.equal(g?.loadByRepBand[1]?.set.load?.unit, 'lb', 'unit kept');
  assert.equal(g?.maxLoad?.set.load?.value, 25);
  assert.deepEqual(g?.repsAtLoad.map((r) => r.value), [5, 15]);
});

test('rep bands: every rep count falls in exactly one band; boundaries; descriptive bands when no range is defined', () => {
  for (const id of ['db_curl', 'db_bench_press', 'no_such_exercise']) {
    const bands = repBandsFor(id);
    for (let reps = 1; reps <= 60; reps++) assert.equal(bands.filter((b) => reps >= b.min && (b.max === undefined || reps <= b.max)).length, 1, `${id} ${reps}`);
  }
  assert.deepEqual([7, 8, 12, 13].map((r) => repBandOf('db_curl', r)?.position), ['below', 'in', 'in', 'above']);
  assert.deepEqual(repBandsFor('no_such_exercise').map(repBandLabel), ['1–5 reps (no set range)', '6–12 reps (no set range)', '13+ reps (no set range)']);
  const s = sess(day(0), 'db_curl', [{ reps: 7, load: 30 }, { reps: 8, load: 22 }, { reps: 12, load: 24 }, { reps: 13, load: 18 }]);
  assert.deepEqual(bandRows(exerciseRecords([s])[0]).map((r) => [r[1], r[2]]), [[30, 7], [24, 12], [18, 13]]);
});

test('rep bands: ties keep the earliest set; heavier later set replaces it; kg and lb compared by weight', () => {
  const a = sess(day(0), 'db_curl', [{ reps: 10, load: 20 }]);
  const b = sess(day(2), 'db_curl', [{ reps: 12, load: 20 }]);
  const c = sess(day(4), 'db_curl', [{ reps: 9, load: 10, unit: 'kg' }]);
  assert.equal(exerciseRecords([b, a])[0]?.loadByRepBand[0]?.sessionId, a.id, 'tie keeps the earlier session');
  const r = exerciseRecords([a, b, c])[0]?.loadByRepBand[0];
  assert.equal(r?.sessionId, c.id, '10 kg ≈ 22 lb beats 20 lb');
  assert.deepEqual(r?.set.load, { value: 10, unit: 'kg' });
});

test('rep bands: same exclusions as workout PRs; sides separate; no bands for bodyweight, band or timed sets', () => {
  const sessions = [
    sess(day(0), 'db_curl', [{ reps: 10, load: 15 }, { reps: 10, load: 40, type: 'warmup' }, { reps: 10, load: 35, type: 'practice' }, { reps: 10, load: 30, incomplete: true }, { reps: 10, load: 25, pain: true }, { reps: 10, load: 50, completed: false }]),
    sess(day(1), 'db_curl', [{ reps: 10, load: 50 }], { painStopped: true }),
    sess(day(2), 'db_curl', [{ reps: 10, load: 45 }], { status: 'abandoned' }),
    sess(day(3), 'db_curl', [{ reps: 10, load: 45 }], { status: 'in_progress' }),
    sess(day(4), 'db_curl', [{ reps: 10, load: 45 }], { status: 'draft' }),
    sess(day(5), 'single_arm_db_row', [{ reps: 10, load: 20, side: 'left' }, { reps: 10, load: 25, side: 'right' }]),
    sess(day(6), 'elevated_pushup', [{ reps: 14 }]),
    sess(day(7), 'incline_plank', [{ seconds: 30 }]),
  ];
  const recs = exerciseRecords(sessions);
  assert.deepEqual(bandRows(recs.find((g) => g.exerciseId === 'db_curl')).map((r) => r[1]), [15]);
  assert.deepEqual(recs.filter((g) => g.exerciseId === 'single_arm_db_row').map((g) => [g.side, g.loadByRepBand[0]?.set.load?.value]), [['left', 20], ['right', 25]]);
  assert.deepEqual(recs.find((g) => g.exerciseId === 'elevated_pushup')?.loadByRepBand, []);
  assert.deepEqual(recs.find((g) => g.exerciseId === 'incline_plank')?.loadByRepBand, []);
  assert.equal([...repBandRecords(sessions).values()].every((r) => r.kind === 'max_load'), true);
});

test('rep bands: deletion, edits and backup restore just recompute; storage order never matters; coach PRs untouched', () => {
  const a = sess(day(0), 'db_curl', [{ reps: 10, load: 15 }]);
  const b = sess(day(2), 'db_curl', [{ reps: 10, load: 20 }, { reps: 15, load: 15 }]);
  assert.equal(exerciseRecords([a, b])[0]?.loadByRepBand[0]?.sessionId, b.id);
  assert.equal(exerciseRecords([a])[0]?.loadByRepBand[0]?.sessionId, a.id, 'deleting the record session falls back');
  assert.equal(exerciseRecords([a])[0]?.loadByRepBand.length, 1);
  const edited = { ...b, exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, pain: true })) })) };
  assert.equal(exerciseRecords([a, edited])[0]?.loadByRepBand[0]?.sessionId, a.id, 'marked as pain → not eligible');
  assert.deepEqual(exerciseRecords([b, a]), exerciseRecords([a, b]));
  const d = app([a, b]);
  const r = parseBackup(serializeBackup(makeBackup(d, '0.3.0')));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(exerciseRecords(r.backup.data.sessions), exerciseRecords([a, b]));
  assert.equal([...computePRs([a, b]).values()].some((p) => p.context?.startsWith('reps:')), false, 'workout PRs (coach, XP, quests) are unchanged');
});
