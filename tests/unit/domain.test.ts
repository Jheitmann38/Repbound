import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, getExercise } from '../../src/domain/exercises.ts';
import { capabilities, exerciseAvailability, hasUnverifiedAdjustable, isKnownLoad, knownDumbbellLoads } from '../../src/domain/equipment.ts';
import { convertLoad, dateKey, formatLoad, parseNumberList, restRemainingSec, toKg, weekStartKey } from '../../src/domain/util.ts';
import { homeKit } from './fixtures.ts';
import type { EquipmentProfile } from '../../src/domain/types.ts';

test('exercise library: every entry is complete and consistent', () => {
  const ids = new Set<string>();
  for (const e of EXERCISES) {
    assert.ok(!ids.has(e.id), `duplicate id ${e.id}`);
    ids.add(e.id);
    assert.ok(e.name && e.setup.length > 20, `${e.id} setup`);
    assert.ok(e.cues.length >= 2, `${e.id} cues`);
    assert.ok(e.breathing && e.mistakes.length && e.warnings.length, `${e.id} safety content`);
    assert.ok(e.warnings.some((w) => /pain/i.test(w)), `${e.id} must include a pain stop warning`);
    assert.ok(e.primary.length > 0, `${e.id} primary muscles`);
    assert.ok(e.metric === 'reps' ? !!e.defaultReps : !!e.defaultSeconds, `${e.id} default target`);
    assert.equal(e.provenance.reviewed, false, 'content is draft until reviewed');
    for (const a of e.alternatives) assert.ok(getExercise(a), `${e.id} alternative ${a} exists`);
  }
  assert.equal(EXERCISES.length, 22, 'V1 core list from handoff section 7');
});

test('Q11: curl and hammer curl are separate exercises with separate IDs', () => {
  assert.notEqual(getExercise('db_curl')?.id, getExercise('hammer_curl')?.id);
  assert.ok(getExercise('db_curl')?.alternatives.includes('hammer_curl'));
});

test('Q01: unsure adjustable dumbbells contribute no invented loads', () => {
  const kit = homeKit();
  assert.deepEqual(knownDumbbellLoads(kit, 'lb'), [5, 8, 12]);
  assert.equal(hasUnverifiedAdjustable(kit), true);
  assert.equal(isKnownLoad(kit, 10, 'lb'), false);
  assert.equal(isKnownLoad(kit, 2.5, 'lb'), false);
});

test('verified adjustable settings are used exactly as entered', () => {
  const kit = homeKit();
  kit.items[1] = { id: 'i2', kind: 'dumbbell_adjustable', unit: 'lb', settings: [10, 15, 17.5] };
  assert.deepEqual(knownDumbbellLoads(kit, 'lb'), [5, 8, 10, 12, 15, 17.5]);
  assert.deepEqual(knownDumbbellLoads(kit, 'kg'), [], 'no silent cross-unit conversion of equipment');
});

test('Q10: exercises needing unavailable equipment are filtered', () => {
  const gym: EquipmentProfile = { ...homeKit(), id: 'gym', items: [] };
  const avail = EXERCISES.filter((e) => exerciseAvailability(e, gym).available).map((e) => e.id);
  for (const id of avail) assert.equal(getExercise(id)!.requires.length, 0, `${id} should need no equipment`);
  assert.ok(avail.includes('elevated_pushup'));
  assert.ok(!avail.includes('db_curl'));
  const kit = homeKit();
  assert.equal(exerciseAvailability(getExercise('band_row')!, kit).available, false, 'band without verified anchor');
  assert.deepEqual(exerciseAvailability(getExercise('band_row')!, kit).missing, ['band_anchor']);
  assert.ok(capabilities(kit).has('incline_bench'));
});

test('Q20: unit conversion preserves canonical load for comparison', () => {
  assert.equal(convertLoad(20, 'lb', 'lb'), 20);
  assert.ok(Math.abs(convertLoad(convertLoad(42.5, 'lb', 'kg'), 'kg', 'lb') - 42.5) < 1e-9);
  assert.ok(Math.abs(toKg(22.046226218, 'lb') - 10) < 1e-9);
  assert.equal(formatLoad(15, 'lb', 'lb'), '15 lb');
  assert.equal(formatLoad(10, 'kg', 'lb'), '22 lb');
});

test('Q23: local date keys respect time zone, midnight and DST', () => {
  // 03:30 UTC on 2026-03-08 is still the 7th in New York.
  assert.equal(dateKey(new Date('2026-03-08T03:30:00Z'), 'America/New_York'), '2026-03-07');
  // Across the US DST change (2026-03-08 07:00 UTC) the calendar date stays correct.
  assert.equal(dateKey(new Date('2026-03-08T12:00:00Z'), 'America/New_York'), '2026-03-08');
  assert.equal(dateKey(new Date('2026-11-01T05:30:00Z'), 'America/New_York'), '2026-11-01');
  assert.equal(dateKey(new Date('2026-06-15T23:30:00Z'), 'Asia/Tokyo'), '2026-06-16');
  assert.equal(weekStartKey('2026-03-08'), '2026-03-02');
  assert.equal(weekStartKey('2026-03-09'), '2026-03-09');
  assert.equal(weekStartKey('2026-11-01'), '2026-10-26');
});

test('Q17: rest remaining is computed from absolute end time', () => {
  const end = 1_000_000 + 90_000;
  assert.equal(restRemainingSec(end, 1_000_000), 90);
  assert.equal(restRemainingSec(end, 1_000_000 + 89_100), 1);
  assert.equal(restRemainingSec(end, 1_000_000 + 600_000), 0, 'app backgrounded past the end shows done, not negative');
});

test('parseNumberList accepts messy input and dedupes', () => {
  assert.deepEqual(parseNumberList('12, 6 8/10;8 -3 abc'), [6, 8, 10, 12]);
});
