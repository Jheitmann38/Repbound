// F-06 (relay 041): a cross-unit load matches the NEAREST listed weight within 1.5%, whatever the list order.
// Fictional data only. `load-match.reviewed.json` is product's reviewed 039 fixture file, unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assessReadiness, inEquipmentUnit, practiceAdvice, recommend } from '../../src/domain/coach/index.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import { convertLoad } from '../../src/domain/util.ts';
import type { EquipmentProfile, Session, SetRecord, Unit } from '../../src/domain/types.ts';

type Load = NonNullable<SetRecord['load']>;
interface Fixture { value: number; from: Unit; to: Unit; weights: number[]; expected: number; reason: string }
const fixtures = JSON.parse(readFileSync(new URL('./fixtures/load-match.reviewed.json', import.meta.url), 'utf8')) as Fixture[];
const orders = (w: number[]) => [w, [...w].reverse(), [...w.slice(1), w[0]!]];
const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: got ${a}, expected ${b}`);

test('F-06: every reviewed load fixture matches, in any list order', () => {
  assert.equal(fixtures.length, 6);
  for (const f of fixtures) for (const w of orders(f.weights)) near(inEquipmentUnit({ value: f.value, unit: f.from }, f.to, w), f.expected, `${f.value} ${f.from} on [${w}] ${f.to}`);
});

test('F-06: nearest listed weight wins in both directions, in any list order', () => {
  const cases: [Load, Unit, number[], number][] = [
    [{ value: 45.36, unit: 'kg' }, 'lb', [99, 100, 101], 100],
    [{ value: 100, unit: 'lb' }, 'kg', [44.5, 45, 45.5], 45.5],
    [{ value: 100, unit: 'lb' }, 'kg', [45, 45.4, 46], 45.4],
  ];
  for (const [load, unit, list, want] of cases) for (const w of orders(list)) assert.equal(inEquipmentUnit(load, unit, w), want, `[${w}]`);
});

test('F-06: tolerance is 1.5% of the listed weight on both sides; outside it the plain conversion is kept', () => {
  for (const [from, to] of [['kg', 'lb'], ['lb', 'kg']] as [Unit, Unit][]) {
    for (const [target, matches] of [[98.51, true], [101.49, true], [98.49, false], [101.51, false]] as [number, boolean][]) {
      const load: Load = { value: convertLoad(target, to, from), unit: from };
      near(inEquipmentUnit(load, to, [100]), matches ? 100 : target, `${target} ${to} from ${from}`);
    }
  }
  const load: Load = { value: convertLoad(30, 'lb', 'kg'), unit: 'kg' };
  near(inEquipmentUnit(load, 'lb', [29, 31]), 30, 'both neighbours out of band');
  near(inEquipmentUnit(load, 'lb', []), 30, 'no listed weights');
});

test('F-06: an exact tie takes the lighter weight, whatever the list order', () => {
  for (const [from, to] of [['kg', 'lb'], ['lb', 'kg']] as [Unit, Unit][]) {
    const load: Load = { value: convertLoad(100, to, from), unit: from };
    for (const w of orders([99.5, 100.5])) assert.equal(inEquipmentUnit(load, to, w), 99.5, `${to} [${w}]`);
  }
});

test('F-06: same-unit loads are never snapped, and the list and load are not mutated', () => {
  assert.equal(inEquipmentUnit({ value: 99.5, unit: 'lb' }, 'lb', [99, 100]), 99.5);
  const list = Object.freeze([101, 100, 99]) as unknown as number[];
  const load = Object.freeze({ value: 45.36, unit: 'kg' }) as Load;
  assert.equal(inEquipmentUnit(load, 'lb', list), 100);
});

test('045: a non-finite load never selects a dumbbell, whatever the list order (Grok 044)', () => {
  for (const w of orders([5, 10])) {
    assert.ok(Number.isNaN(inEquipmentUnit({ value: NaN, unit: 'kg' }, 'lb', w)), `NaN on [${w}]`);
    assert.equal(inEquipmentUnit({ value: Infinity, unit: 'kg' }, 'lb', w), Infinity);
  }
  assert.equal(inEquipmentUnit({ value: 45.36, unit: 'kg' }, 'lb', [NaN, 100, 101]), 100, 'a non-finite listed weight is skipped');
  for (const value of [NaN, Infinity]) {
    const load: Load = { value, unit: 'kg' };
    for (const rir of ['4+', '0'] as const) assert.deepEqual(practiceAdvice(rir, load, lbKit), { kind: 'keep' });
    for (const reps of [6, 12]) {
      const r = run([curls('2026-03-01', load, reps)], lbKit);
      assert.equal(r.action, 'hold');
      assert.ok(r.reasons.includes('INCOMPLETE_DATA'));
      assert.equal(r.load, undefined);
    }
  }
});

// ---------------------------------------------------------------- the real coach paths from Grok's 040

const kit = (unit: Unit, weights: number[]): EquipmentProfile => ({ id: 'k', name: 'Kit', location: 'home', active: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', items: [{ id: 'f', kind: 'dumbbell_fixed', unit, weights }] });
const CURL = getExercise('db_curl')!;
const go = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
type Form = 'clean' | 'breakdown' | 'unreported';
function curls(day: string, load: Load, reps: number, form: Form = 'clean', rir: SetRecord['rir'] = '2-3'): Session {
  const at = `${day}T12:00:00Z`;
  return {
    id: `s-${day}`, title: 'F', source: 'manual', status: 'completed', dateKey: day, timezone: 'UTC', createdAt: at, updatedAt: at, startedAt: at, endedAt: at,
    exercises: [{
      id: `i-${day}`, exerciseId: 'db_curl', targetSets: 3, restSec: 90, targetRepsMin: 8, targetRepsMax: 12, ...(form !== 'unreported' ? { form } : {}),
      sets: [0, 1, 2].map((j) => ({ id: `x-${day}-${j}`, type: 'working', convention: CURL.convention, completed: true, load: { ...load }, reps, ...(j === 2 ? { rir } : {}) }) as SetRecord),
    }],
  };
}
const run = (sessions: Session[], equipment: EquipmentProfile, returning = false) => recommend(CURL, { sessions, equipment, unit: equipment.items[0]!.kind === 'dumbbell_fixed' ? equipment.items[0]!.unit : 'lb', assessment: go, returning });
const KG: Load = { value: 45.36, unit: 'kg' };
const LB: Load = { value: 100, unit: 'lb' };
const lbKit = kit('lb', [99, 100, 101]);

test('F-06: 45.36 kg behaves exactly like 100 lb on lb dumbbells (increase, reductions, return)', () => {
  for (const load of [KG, LB]) {
    const up = run([curls('2026-03-01', load, 12)], lbKit);
    assert.equal(up.action, 'increase_load');
    assert.deepEqual(up.load, { value: 101, unit: 'lb' });

    const below = run([curls('2026-03-01', load, 6)], lbKit);
    assert.equal(below.action, 'reduce');
    assert.deepEqual(below.load, { value: 99, unit: 'lb' });

    const back = run([curls('2026-03-01', load, 12)], lbKit, true);
    assert.equal(back.action, 'reduce');
    assert.deepEqual(back.load, { value: 99, unit: 'lb' });

    const broke = run([curls('2026-03-01', load, 10, 'breakdown'), curls('2026-03-04', load, 10, 'breakdown')], lbKit);
    assert.equal(broke.action, 'reduce');
    assert.ok(broke.reasons.includes('REDUCE_REPEATED_BREAKDOWN'));
    assert.deepEqual(broke.load, { value: 99, unit: 'lb' });
  }
});

test('F-06: 100 lb on kg dumbbells: no "increase" to the same dumbbell, no skipped step down', () => {
  const kgKit = kit('kg', [44.5, 45, 45.5]);
  const top = run([curls('2026-03-01', LB, 12)], kgKit);
  assert.equal(top.action, 'add_reps', '45.5 kg is the dumbbell in hand and the heaviest listed');
  assert.ok(top.reasons.includes('AT_MAX_KNOWN_LOAD'));
  const below = run([curls('2026-03-01', LB, 6)], kgKit);
  assert.equal(below.action, 'reduce');
  assert.deepEqual(below.load, { value: 45, unit: 'kg' });
});

test('F-06: practice advice steps from the nearest dumbbell in both directions', () => {
  for (const load of [KG, LB]) {
    assert.deepEqual(practiceAdvice('4+', load, lbKit), { kind: 'try_next', load: { value: 101, unit: 'lb' } });
    assert.deepEqual(practiceAdvice('0', load, lbKit), { kind: 'lighter', load: { value: 99, unit: 'lb' } });
    assert.deepEqual(practiceAdvice('2-3', load, lbKit), { kind: 'keep' });
  }
  const kgKit = kit('kg', [44.5, 45, 45.5]);
  assert.deepEqual(practiceAdvice('4+', LB, kgKit), { kind: 'keep' }, 'already the heaviest listed');
  assert.deepEqual(practiceAdvice('0', LB, kgKit), { kind: 'lighter', load: { value: 45, unit: 'kg' } });
});

test('F-06: the Q04 form gate and the load-jump guard still apply to a matched cross-unit load', () => {
  const unreported = run([curls('2026-03-01', KG, 12, 'unreported')], lbKit);
  assert.equal(unreported.action, 'hold');
  assert.ok(unreported.reasons.includes('HOLD_FORM_UNCONFIRMED'));
  const once = run([curls('2026-03-01', KG, 12, 'breakdown')], lbKit);
  assert.equal(once.action, 'hold');
  assert.ok(once.reasons.includes('HOLD_FORM_BREAKDOWN'));
  const hard = run([curls('2026-03-01', KG, 12, 'clean', '0')], lbKit);
  assert.ok(hard.reasons.includes('HOLD_NEAR_FAILURE'));

  const gap = kit('lb', [99, 100, 110]); // +10 lb from the matched 100 lb: over the 5 lb guard
  const jump = run([curls('2026-03-01', KG, 12)], gap);
  assert.equal(jump.action, 'add_reps');
  assert.ok(jump.reasons.includes('LARGE_JUMP'));
  assert.deepEqual(jump.optionalLoad, { value: 110, unit: 'lb' });
  assert.deepEqual(practiceAdvice('4+', KG, gap), { kind: 'keep' });
});
