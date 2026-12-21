import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, parseBackup, serializeBackup } from '../../src/domain/backup.ts';
import * as S from '../../src/domain/session.ts';
import { sampleData } from './fixtures.ts';
import { SCHEMA_VERSION } from '../../src/domain/types.ts';

function withSessions() {
  const d = sampleData();
  let a = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'db_curl'), 'UTC');
  const e = a.exercises[0]!;
  a = S.updateSet(a, e.id, e.sets[0]!.id, { load: { value: 12, unit: 'lb' }, reps: 10 });
  a = (S.completeSet(a, e.id, e.sets[0]!.id) as { ok: true; session: typeof a }).session;
  const done = S.finishSession(a, 'partial');
  let live = S.startSession(S.addExercise(S.createDraft({ timeZone: 'UTC' }), 'goblet_squat'), 'UTC');
  live = S.startRest(live, 90);
  d.sessions = [done, live];
  return d;
}

test('Q18: valid backup round-trips exactly, including an in-progress session and rest timer', () => {
  const d = withSessions();
  const text = serializeBackup(makeBackup(d, '0.1.0'));
  const r = parseBackup(text);
  assert.ok(r.ok, r.ok ? '' : r.errors.join('; '));
  if (!r.ok) return;
  assert.deepEqual(r.backup.data, d);
  assert.deepEqual(r.counts, { sessions: 2, sets: 1 + 2, equipmentProfiles: 1, inProgress: 1, measurements: 0 });
  assert.equal(r.backup.schemaVersion, SCHEMA_VERSION);
});

test('Q19: a v1 (Phase 1) backup still imports and is migrated to the current schema without changing raw values', () => {
  const d = withSessions();
  const v1 = { ...makeBackup(d, '0.1.0'), schemaVersion: 1 };
  for (const s of v1.data.sessions) delete (s as { source?: string }).source;
  const r = parseBackup(JSON.stringify(v1));
  assert.ok(r.ok, r.ok ? '' : r.errors.join('; '));
  if (!r.ok) return;
  assert.equal(r.backup.schemaVersion, SCHEMA_VERSION);
  assert.ok(r.backup.data.sessions.every((s) => s.source === 'manual'));
  assert.deepEqual(r.backup.data.sessions.map((s) => s.exercises), d.sessions.map((s) => s.exercises));
});

test('Phase 2 fields round-trip; invalid effort values are rejected', () => {
  const d = withSessions();
  d.profile.weeklyTarget = { min: 2, max: 3 };
  d.sessions[1] = { ...d.sessions[1]!, source: 'coach', mode: 'guided', readiness: { at: '2026-01-01T00:00:00Z', skipped: false, sleep: 'okay', energy: 'ready', soreness: 'mild', pain: false } };
  d.sessions[0]!.exercises[0]!.sets[0]!.rir = '2-3';
  const r = parseBackup(serializeBackup(makeBackup(d, '0.2.0')));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.backup.data, d);
  const bad = JSON.parse(serializeBackup(makeBackup(d, '0.2.0')));
  bad.data.sessions[0].exercises[0].sets[0].rir = 'easy';
  assert.equal(parseBackup(JSON.stringify(bad)).ok, false);
});

test('Q18: malformed inputs are rejected with reasons and never partially accepted', () => {
  const good = JSON.parse(serializeBackup(makeBackup(withSessions(), '0.1.0')));
  const cases: [string, string, RegExp][] = [
    ['not json', '{oops', /not valid JSON/],
    ['wrong format', JSON.stringify({ format: 'other' }), /Not a Repbound backup/],
    ['future schema', JSON.stringify({ ...good, schemaVersion: 99 }), /newer than this app/],
    ['bad status', JSON.stringify({ ...good, data: { ...good.data, sessions: [{ ...good.data.sessions[0], status: 'winning' }] } }), /status invalid/],
    ['bad reps', JSON.stringify({ ...good, data: { ...good.data, sessions: [{ ...good.data.sessions[0], exercises: [{ ...good.data.sessions[0].exercises[0], sets: [{ id: 'x', completed: true, reps: 'ten' }] }] }] } }), /non-numeric/],
    ['bad load unit', JSON.stringify({ ...good, data: { ...good.data, sessions: [{ ...good.data.sessions[0], exercises: [{ ...good.data.sessions[0].exercises[0], sets: [{ id: 'x', completed: true, load: { value: 5, unit: 'stone' } }] }] }] } }), /load invalid/],
    ['duplicate ids', JSON.stringify({ ...good, data: { ...good.data, sessions: [good.data.sessions[0], good.data.sessions[0]] } }), /Duplicate session id/],
    ['missing data', JSON.stringify({ ...good, data: undefined }), /Missing data/],
    ['two live sessions', JSON.stringify({ ...good, data: { ...good.data, sessions: [good.data.sessions[1], { ...good.data.sessions[1], id: 'other' }] } }), /More than one in-progress/],
  ];
  for (const [name, text, re] of cases) {
    const r = parseBackup(text);
    assert.equal(r.ok, false, name);
    if (!r.ok) assert.ok(r.errors.some((e) => re.test(e)), `${name}: ${r.errors.join('; ')}`);
  }
});

test('backup contains no app credentials or remote identifiers', () => {
  const text = serializeBackup(makeBackup(withSessions(), '0.1.0'));
  assert.ok(!/token|password|apikey|secret/i.test(text));
});

// ---------------------------------------------------------------- F-01 (Grok independent review 034)

test('F-01: skeleton or corrupted profile/settings and invalid numbers are refused before anything is replaced', () => {
  const good = serializeBackup(makeBackup(withSessions(), '0.3.0'));
  assert.ok(parseBackup(good).ok);
  const variant = (mut: (j: any) => void) => {
    const j = JSON.parse(good);
    mut(j);
    return parseBackup(JSON.stringify(j));
  };
  const refused: [string, (j: any) => void][] = [
    ['skeleton profile', (j) => { j.data.profile = { id: 'profile' }; }],
    ['profile without restrictions', (j) => { delete j.data.profile.restrictions; }],
    ['profile priorityGroups not a list', (j) => { j.data.profile.priorityGroups = 'chest'; }],
    ['profile onboarding missing', (j) => { delete j.data.profile.onboarding; }],
    ['restriction without id', (j) => { j.data.profile.restrictions = [{ exerciseId: 'db_curl' }]; }],
    ['weekly target reversed', (j) => { j.data.profile.weeklyTarget = { min: 4, max: 2 }; }],
    ['skeleton settings', (j) => { j.data.settings = { id: 'settings' }; }],
    ['settings unit invalid', (j) => { j.data.settings.unit = 'stone'; }],
    ['settings theme invalid', (j) => { j.data.settings.theme = 'blue'; }],
    ['settings rest negative', (j) => { j.data.settings.defaultRestSec = -5; }],
    ['negative reps', (j) => { j.data.sessions[0].exercises[0].sets[0].reps = -10; }],
    ['negative seconds', (j) => { j.data.sessions[0].exercises[0].sets[0].seconds = -5; }],
    ['negative load', (j) => { j.data.sessions[0].exercises[0].sets[0].load.value = -50; }],
    ['unknown set type', (j) => { j.data.sessions[0].exercises[0].sets[0].type = 'max'; }],
    ['target sets missing', (j) => { delete j.data.sessions[0].exercises[0].targetSets; }],
    ['negative target reps', (j) => { j.data.sessions[0].exercises[0].targetRepsMin = -1; }],
    ['negative dumbbell', (j) => { j.data.equipment[0].items.push({ id: 'bad', kind: 'dumbbell_fixed', unit: 'lb', weights: [10, -5] }); }],
    ['dumbbell unit missing', (j) => { j.data.equipment[0].items.push({ id: 'bad', kind: 'dumbbell_fixed', weights: [10] }); }],
  ];
  for (const [label, mut] of refused) {
    const r = variant(mut);
    assert.equal(r.ok, false, label);
    assert.ok(!r.ok && r.errors.length > 0, label);
  }
  // Zero reps from older builds is kept (it never counts as work, see F-03), and older backups still restore.
  assert.ok(variant((j) => { j.data.sessions[0].exercises[0].sets[0].reps = 0; }).ok);
  assert.ok(variant((j) => { j.schemaVersion = 1; delete j.data.measurements; }).ok, 'v1-shaped backup');
});

test('F-01: parsing never mutates its input or anything stored; the caller replaces only after ok', () => {
  const d = withSessions();
  const before = structuredClone(d);
  const j = JSON.parse(serializeBackup(makeBackup(d, '0.3.0')));
  j.data.profile = { id: 'profile' };
  const text = JSON.stringify(j);
  const r = parseBackup(text);
  assert.equal(r.ok, false);
  assert.deepEqual(d, before);
  assert.equal(text, JSON.stringify(j));
});

// ---------------------------------------------------------------- Relay 045: import hardening (Grok 040)

/** A richer fictional v6 file: coach plan, advice, readiness, both sides, a timer. Every case changes ONE field. */
function v6File(): any {
  const j = JSON.parse(serializeBackup(makeBackup(withSessions(), '0.3.0')));
  const [done, live] = j.data.sessions;
  done.plan = { rulesVersion: 'coach-1.2.1', kind: 'standard', template: 'A', minutesAvailable: 25, estimateMin: 24, reasons: ['READY_NORMAL'], dropped: [] };
  done.readiness = { at: '2026-01-01T00:00:00.000Z', skipped: false, pain: true, painRegions: ['back'] };
  done.exercises[0].coach = { rulesVersion: 'coach-1.2.1', action: 'hold', reasons: ['ADD_REPS'], confidence: 'calibrating', recommendedLoad: { value: 12, unit: 'lb' } };
  live.restTimer = { endsAt: 1_790_000_000_000, durationSec: 90 };
  return j;
}
const parseWith = (mut: (j: any) => void) => {
  const j = v6File();
  mut(j);
  return parseBackup(JSON.stringify(j));
};
const set0 = (j: any) => j.data.sessions[0].exercises[0].sets[0];

test('045: one malformed field at a time is refused, with the field named', () => {
  assert.ok(parseWith(() => undefined).ok, 'unchanged control');
  const cases: [string, (j: any) => void, RegExp][] = [
    ['timer end is text', (j) => { j.data.sessions[1].restTimer.endsAt = 'soon'; }, /restTimer/],
    ['timer is text', (j) => { j.data.sessions[1].restTimer = 'x'; }, /restTimer/],
    ['timer is empty', (j) => { j.data.sessions[1].restTimer = {}; }, /restTimer/],
    ['timer end out of range', (j) => { j.data.sessions[1].restTimer.endsAt = 1e300; }, /restTimer/],
    ['timezone missing', (j) => { delete j.data.sessions[0].timezone; }, /timezone/],
    ['timezone malformed', (j) => { j.data.sessions[0].timezone = 'not a zone!'; }, /timezone/],
    ['endedAt not a date', (j) => { j.data.sessions[0].endedAt = 'not a date'; }, /endedAt/],
    ['updatedAt missing', (j) => { delete j.data.sessions[0].updatedAt; }, /updatedAt/],
    ['createdAt missing', (j) => { delete j.data.sessions[0].createdAt; }, /createdAt/],
    ['title missing', (j) => { delete j.data.sessions[0].title; }, /title/],
    ['impossible date', (j) => { j.data.sessions[0].dateKey = '2026-02-30'; }, /dateKey/],
    ['side "middle"', (j) => { set0(j).side = 'middle'; }, /side/],
    ['convention missing', (j) => { delete set0(j).convention; }, /convention/],
    ['convention unknown', (j) => { set0(j).convention = 'guess'; }, /convention/],
    ['huge reps', (j) => { set0(j).reps = 1e308; }, /reps/],
    ['huge load', (j) => { set0(j).load.value = 1e308; }, /load/],
    ['note is an object', (j) => { j.data.sessions[0].exercises[0].note = {}; }, /note/],
    ['pain regions not a list', (j) => { j.data.sessions[0].readiness.painRegions = 'back'; }, /readiness/],
    ['plan reasons missing', (j) => { delete j.data.sessions[0].plan.reasons; }, /plan/],
    ['coach reasons missing', (j) => { delete j.data.sessions[0].exercises[0].coach.reasons; }, /coach/],
    ['coach load malformed', (j) => { j.data.sessions[0].exercises[0].coach.recommendedLoad = { value: 'x' }; }, /coach/],
    ['equipment kind unknown', (j) => { j.data.equipment[0].items[0].kind = 'cable_tower'; }, /kind unknown/],
    ['band without a label field', (j) => { delete j.data.equipment[0].items[3].label; }, /invalid details/],
  ];
  for (const [name, mut, re] of cases) {
    const r = parseWith(mut);
    assert.equal(r.ok, false, name);
    if (!r.ok) assert.ok(r.errors.some((e) => re.test(e)), `${name}: ${r.errors.join('; ')}`);
  }
});

test('045: everything the app itself can save imports unchanged, including unknown historical exercises', () => {
  const kept: [string, (j: any) => void][] = [
    ['unknown exercise', (j) => { j.data.sessions[0].exercises[0].exerciseId = 'retired_movement'; }],
    ['time zone name this browser may not know', (j) => { j.data.sessions[0].timezone = 'Mars/Base'; }],
    ['blank band label (a new band starts blank)', (j) => { j.data.equipment[0].items[3].label = ''; }],
    ['max per dumbbell 0', (j) => { j.data.equipment[0].items[1].maxPerDumbbell = 0; }],
    ['default rest 0', (j) => { j.data.settings.defaultRestSec = 0; }],
    ['workout name cleared', (j) => { j.data.sessions[0].title = ''; }],
    ['fractional reps', (j) => { set0(j).reps = 2.5; }],
    ['no endedAt', (j) => { delete j.data.sessions[0].endedAt; }],
    ['left and right sides', (j) => { set0(j).side = 'left'; }],
  ];
  for (const [name, mut] of kept) {
    const j = v6File();
    mut(j);
    const r = parseBackup(JSON.stringify(j));
    assert.ok(r.ok, `${name}: ${r.ok ? '' : r.errors.join('; ')}`);
    if (r.ok) assert.deepEqual(JSON.parse(JSON.stringify(r.backup.data)), j.data, `${name}: nothing rewritten or guessed`);
  }
});

test('045: the same sessions import under every supported schema version', () => {
  for (let v = 1; v <= SCHEMA_VERSION; v++) {
    const j = v6File();
    j.schemaVersion = v;
    if (v < 2) for (const s of j.data.sessions) { delete s.source; delete s.plan; delete s.readiness; for (const e of s.exercises) delete e.coach; }
    if (v < 5) delete j.data.measurements;
    const r = parseBackup(JSON.stringify(j));
    assert.ok(r.ok, `v${v}: ${r.ok ? '' : r.errors.join('; ')}`);
  }
});
