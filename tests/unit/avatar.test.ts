// Avatar cosmetic tiers and muscle-group effort (Phase 3 Part 2B). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Session, SetRecord } from '../../src/domain/types.ts';
import { SCHEMA_VERSION } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { makeBackup, parseBackup, serializeBackup } from '../../src/domain/backup.ts';
import {
  avatarFor, AURAS, buildEffort, buildLedger, COSMETIC_TIERS, effortText, EFFORT_STAGES, hiddenTiers, levelFor, rankFor, setCosmeticShown, stageFor, tierFor,
} from '../../src/domain/game/index.ts';
import { homeKit, sampleData } from './fixtures.ts';

// The product-reviewed package, copied verbatim into the test so any drift in src is caught.
const REVIEWED = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/repbound-character.reviewed.json', import.meta.url)), 'utf8')) as {
  tiers: { level: number; name: string; detail: string }[];
  fixtures: { xp: number; level: number; rank: string; tier: number }[];
};

test('ten tiers with the reviewed levels, names and design details, in order', () => {
  assert.equal(COSMETIC_TIERS.length, 10);
  assert.deepEqual(COSMETIC_TIERS.map((c) => ({ level: c.level, name: c.name, detail: c.detail })), REVIEWED.tiers);
  assert.deepEqual(COSMETIC_TIERS.map((c) => c.tier), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(COSMETIC_TIERS.map((c) => c.slot)).size, 10, 'each tier has its own layer');
});

test('reviewed fixtures: XP → level, rank and tier at every boundary', () => {
  assert.equal(REVIEWED.fixtures.length, 24);
  for (const f of REVIEWED.fixtures) {
    const a = avatarFor(f.xp, undefined);
    assert.equal(levelFor(f.xp), f.level, `level @${f.xp}`);
    assert.equal(rankFor(f.level), f.rank, `rank @${f.xp}`);
    assert.equal(tierFor(f.level), f.tier, `tier @${f.xp}`);
    assert.deepEqual([a.level, a.rank, a.tier], [f.level, f.rank, f.tier]);
    assert.equal(a.cosmetics.filter((c) => c.unlocked).length, f.tier, `unlocked count @${f.xp}`);
  }
});

test('tier boundaries one XP either side of each unlock level', () => {
  for (const c of COSMETIC_TIERS) {
    const at = (c.level - 1) * 500;
    if (at > 0) {
      const before = avatarFor(at - 1, undefined).cosmetics.find((x) => x.tier === c.tier)!;
      assert.equal(before.unlocked, false, `${c.name} locked at ${at - 1}`);
      assert.equal(before.xpToUnlock, 1);
      assert.equal(before.equipped, false);
    }
    const on = avatarFor(at, undefined).cosmetics.find((x) => x.tier === c.tier)!;
    assert.equal(on.unlocked, true, `${c.name} unlocked at ${at}`);
    assert.equal(on.xpToUnlock, 0);
    assert.equal(on.equipped, true, 'shown by default once unlocked');
  }
});

test('rank aura follows rank; every rank has a distinct aura', () => {
  assert.equal(avatarFor(0, undefined).aura.id, 'ember');
  assert.equal(avatarFor(2000, undefined).aura.id, 'amber');
  assert.equal(avatarFor(4500, undefined).aura.id, 'steel');
  assert.equal(avatarFor(9500, undefined).aura.id, 'forge');
  assert.equal(avatarFor(17000, undefined).aura.id, 'violet');
  assert.equal(avatarFor(24500, undefined).aura.id, 'radiant');
  assert.equal(new Set(Object.values(AURAS).map((a) => a.id)).size, 6);
});

test('selection: hide and show unlocked pieces; locked pieces cannot be changed', () => {
  const lvl = levelFor(4000); // level 9: tiers 1–5
  let prefs = setCosmeticShown(undefined, 2, false, lvl);
  assert.deepEqual(prefs, { hidden: [2] });
  prefs = setCosmeticShown(prefs, 5, false, lvl);
  assert.deepEqual(prefs, { hidden: [2, 5] });
  assert.deepEqual(setCosmeticShown(prefs, 6, false, lvl), prefs, 'tier 6 is locked at level 9');
  assert.deepEqual(setCosmeticShown(prefs, 99, false, lvl), prefs, 'unknown tier ignored');
  const a = avatarFor(4000, prefs);
  assert.deepEqual(a.cosmetics.filter((c) => c.equipped).map((c) => c.tier), [1, 3, 4]);
  prefs = setCosmeticShown(prefs, 2, true, lvl);
  assert.deepEqual(prefs, { hidden: [5] });
  // Hiding twice is the same as once.
  assert.deepEqual(setCosmeticShown(prefs, 5, false, lvl), prefs);
});

test('progress changes: a level drop locks higher pieces without losing choices; re-unlocking restores them', () => {
  const prefs = { hidden: [5] };
  const high = avatarFor(6000, prefs); // level 13
  assert.deepEqual(high.cosmetics.filter((c) => c.equipped).map((c) => c.tier), [1, 2, 3, 4, 6]);
  const low = avatarFor(1200, prefs); // a session deleted: level 3
  assert.deepEqual(low.cosmetics.filter((c) => c.unlocked).map((c) => c.tier), [1, 2, 3]);
  assert.deepEqual(low.cosmetics.filter((c) => c.equipped).map((c) => c.tier), [1, 2, 3]);
  assert.deepEqual(avatarFor(6000, prefs).cosmetics.filter((c) => c.equipped).map((c) => c.tier), [1, 2, 3, 4, 6], 'hidden choice kept');
});

test('stored prefs are sanitized: malformed, unknown and duplicate tiers are ignored', () => {
  assert.deepEqual(hiddenTiers(undefined), []);
  assert.deepEqual(hiddenTiers({ hidden: [3, 3, 42, 0, -1, 1.5] }), [3]);
  assert.deepEqual(hiddenTiers({ hidden: 'x' } as never), []);
  assert.equal(avatarFor(0, { hidden: [7] }).cosmetics[0]!.equipped, true);
});

test('cosmetics never change XP, level or quests', () => {
  const d = sampleData();
  const a = buildLedger(d);
  const b = buildLedger({ ...d, profile: { ...d.profile, avatar: { hidden: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] } } });
  assert.deepEqual(b, a);
});

test('backup v4: avatar choices round-trip; v3 backups without them import; malformed avatar is rejected', () => {
  assert.equal(SCHEMA_VERSION, 6); // v5 added measurements, v6 movement form; v4 data still round-trips
  const d = sampleData();
  d.profile = { ...d.profile, avatar: { hidden: [2, 4] } };
  const r = parseBackup(serializeBackup(makeBackup(d, '0.3.0')));
  assert.ok(r.ok, r.ok ? '' : r.errors.join('; '));
  if (r.ok) assert.deepEqual(r.backup.data.profile.avatar, { hidden: [2, 4] });

  const old = sampleData();
  const v3 = { ...makeBackup(old, '0.3.0-alpha.3'), schemaVersion: 3 };
  const r3 = parseBackup(JSON.stringify(v3));
  assert.ok(r3.ok, r3.ok ? '' : r3.errors.join('; '));
  if (r3.ok) {
    assert.equal(r3.backup.schemaVersion, SCHEMA_VERSION);
    assert.equal(r3.backup.data.profile.avatar, undefined);
    assert.equal(avatarFor(0, r3.backup.data.profile.avatar).cosmetics[0]!.equipped, true, 'defaults: unlocked pieces shown');
  }
  for (const bad of [{ hidden: 'all' }, { hidden: ['2'] }, null, { }]) {
    const b = sampleData();
    (b.profile as unknown as Record<string, unknown>).avatar = bad;
    const rb = parseBackup(serializeBackup(makeBackup(b, '0.3.0')));
    assert.equal(rb.ok, false, JSON.stringify(bad));
    if (!rb.ok) assert.ok(rb.errors.includes('profile.avatar invalid'));
  }
  // Unknown tier numbers from a future or edited backup pass the shape check and are ignored when shown.
  const f = sampleData();
  f.profile = { ...f.profile, avatar: { hidden: [11, 3] } };
  const rf = parseBackup(serializeBackup(makeBackup(f, '0.3.0')));
  assert.ok(rf.ok);
  if (rf.ok) assert.deepEqual(hiddenTiers(rf.backup.data.profile.avatar), [3]);
});

// ---- Muscle-group effort

let n = 0;
function set(over: Partial<SetRecord> = {}): SetRecord {
  n += 1;
  return { id: `s${n}`, type: 'working', convention: 'per_dumbbell', completed: true, completedAt: '2026-12-10T12:00:00Z', load: { value: 15, unit: 'lb' }, reps: 10, ...over };
}
function sess(dateKey: string, exercises: { exerciseId: string; sets: SetRecord[]; painStopped?: boolean }[], status: Session['status'] = 'completed'): Session {
  n += 1;
  return {
    id: `x${n}`, title: 'Fixture', source: 'manual', status, dateKey, timezone: 'UTC', createdAt: `${dateKey}T12:00:00Z`, updatedAt: `${dateKey}T13:00:00Z`, endedAt: `${dateKey}T13:00:00Z`,
    exercises: exercises.map((e, i) => ({ id: `i${n}-${i}`, exerciseId: e.exerciseId, targetSets: e.sets.length, restSec: 90, sets: e.sets, ...(e.painStopped ? { painStopped: true } : {}) })),
  };
}
const pts = (p: ReturnType<typeof buildEffort>, g: string) => p.groups.find((x) => x.group === g)!;

test('effort: empty profile has every group at stage 0', () => {
  const p = buildEffort([], '2026-12-21');
  assert.equal(p.empty, true);
  assert.equal(p.groups.length, 12);
  assert.ok(p.groups.every((g) => g.points === 0 && g.stage === 0 && g.stageName === 'Unlit'));
  assert.match(effortText(p.groups[0]!), /^Chest: Unlit \(stage 0 of 5\), 0 effort points, 0\.5 to Spark; 0 in the last 28 days$/);
});

test('effort: primary 1, secondary 0.5 per counted set; load and reps ignored', () => {
  // db_bench_press: primary chest; secondary triceps, shoulders.
  const p = buildEffort([sess('2026-12-20', [{ exerciseId: 'db_bench_press', sets: [set(), set({ load: { value: 50, unit: 'lb' }, reps: 3 })] }])], '2026-12-21');
  assert.equal(pts(p, 'chest').points, 2);
  assert.equal(pts(p, 'triceps').points, 1);
  assert.equal(pts(p, 'shoulders').points, 1);
  assert.equal(pts(p, 'quads').points, 0);
  assert.equal(p.countedSets, 2);
});

test('effort: warm-ups, practice, unfinished-not-logged, pain sets, pain-stopped movements, stopped and in-progress sessions never count', () => {
  const p = buildEffort([
    sess('2026-12-20', [
      { exerciseId: 'db_bench_press', sets: [set({ type: 'warmup' }), set({ type: 'practice' }), set({ completed: false }), set({ pain: true })] },
      { exerciseId: 'goblet_squat', sets: [set()], painStopped: true },
    ]),
    sess('2026-12-19', [{ exerciseId: 'db_curl', sets: [set()] }], 'abandoned'),
    sess('2026-12-21', [{ exerciseId: 'db_curl', sets: [set()] }], 'in_progress'),
    sess('2026-12-18', [{ exerciseId: 'not_an_exercise', sets: [set()] }]),
  ], '2026-12-21');
  assert.equal(p.empty, true);
  assert.equal(p.countedSets, 0);
});

test('effort: partial sessions count; one-side sets count half (left + right = one set)', () => {
  const p = buildEffort([sess('2026-12-20', [{ exerciseId: 'db_curl', sets: [set({ side: 'left' }), set({ side: 'right' })] }], 'partial')], '2026-12-21');
  assert.equal(pts(p, 'biceps').points, 1);
  assert.equal(p.countedSets, 1);
});

test('effort: stage boundaries and the 28-day window', () => {
  for (const s of EFFORT_STAGES) assert.equal(stageFor(s.minPoints).stage, s.stage);
  assert.equal(stageFor(9.5).stage, 1);
  assert.equal(stageFor(10).name, 'Ember');
  assert.equal(stageFor(149.5).stage, 4);
  assert.equal(stageFor(150).nextAt, undefined);
  assert.equal(stageFor(1000).stage, 5);
  // 160 chest sets long ago + 3 recent.
  const old = Array.from({ length: 16 }, (_, i) => sess(`2026-0${(i % 9) + 1}-10`, [{ exerciseId: 'db_bench_press', sets: Array.from({ length: 10 }, () => set()) }]));
  const recent = sess('2026-11-24', [{ exerciseId: 'db_bench_press', sets: [set(), set(), set()] }]); // 27 days before
  const tooOld = sess('2026-11-23', [{ exerciseId: 'db_bench_press', sets: [set()] }]); // 28 days before: outside
  const p = buildEffort([...old, recent, tooOld], '2026-12-21');
  const chest = pts(p, 'chest');
  assert.equal(chest.points, 164);
  assert.equal(chest.recentPoints, 3);
  assert.equal(chest.stage, 5);
  assert.equal(chest.stageName, 'Forged');
  assert.match(effortText(chest), /top stage/);
});

test('effort is pure and independent: same input → same output; it does not change the ledger', () => {
  const sessions = [sess('2026-12-20', [{ exerciseId: 'db_bench_press', sets: [set()] }])];
  assert.deepEqual(buildEffort(sessions, '2026-12-21'), buildEffort(structuredClone(sessions), '2026-12-21'));
  const d = { profile: defaultProfile(), equipment: [homeKit()], sessions };
  const before = JSON.stringify(buildLedger(d));
  buildEffort(d.sessions, '2026-12-21');
  assert.equal(JSON.stringify(buildLedger(d)), before);
});
