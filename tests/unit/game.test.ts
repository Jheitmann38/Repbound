// XP ledger and quest tests (Phase 3). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AppData, EquipmentProfile, Profile, Session, SetRecord } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import { makeBackup, parseBackup, serializeBackup } from '../../src/domain/backup.ts';
import { planSession, weekStatus } from '../../src/domain/coach/index.ts';
import { buildLedger, creditedDays, GAME_CONFIG, levelFor, QUESTS, rankFor, targetForWeek, withTargetHistory } from '../../src/domain/game/index.ts';
import { homeKit } from './fixtures.ts';

// ---------------------------------------------------------------- fixtures

interface SetSpec { reps?: number; seconds?: number; load?: number; rir?: SetRecord['rir']; type?: SetRecord['type']; pain?: boolean; incomplete?: boolean; form?: 'clean'; completed?: boolean }
let n = 0;
function sess(day: string, exerciseId = 'db_bench_press', sets: SetSpec[] = [{ reps: 10, load: 15 }], opts: { status?: Session['status']; painStopped?: boolean; targetSets?: number; hour?: number; id?: string } = {}): Session {
  const def = getExercise(exerciseId)!;
  n++;
  const h = String(opts.hour ?? 12).padStart(2, '0');
  return {
    id: opts.id ?? `g${n}-${day}`, title: 'Fixture', source: 'manual', status: opts.status ?? 'completed', dateKey: day, timezone: 'America/New_York',
    createdAt: `${day}T${h}:00:00Z`, updatedAt: `${day}T${h}:50:00Z`, startedAt: `${day}T${h}:00:00Z`, endedAt: `${day}T${h}:45:00Z`,
    exercises: [{
      id: `gi${n}`, exerciseId, targetSets: opts.targetSets ?? sets.filter((s) => (s.type ?? 'working') === 'working').length, restSec: 90,
      ...(opts.painStopped ? { painStopped: true } : {}),
      sets: sets.map((s, k) => ({
        id: `gx${n}-${k}`, type: s.type ?? 'working', convention: def.convention, completed: s.completed ?? true, completedAt: `${day}T${h}:30:00Z`,
        ...(s.load !== undefined ? { load: { value: s.load, unit: 'lb' as const } } : {}),
        ...(s.reps !== undefined ? { reps: s.reps } : {}), ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
        ...(s.rir ? { rir: s.rir } : {}), ...(s.pain ? { pain: true } : {}), ...(s.incomplete ? { incomplete: true } : {}), ...(s.form ? { form: s.form } : {}),
      })),
    }],
  };
}

function day(i: number): string {
  const d = new Date(Date.UTC(2026, 0, 5 + i)); // 2026-01-05 is a Monday
  return d.toISOString().slice(0, 10);
}

function data(sessions: Session[], profile: Partial<Profile> = {}, equipment: EquipmentProfile[] = [homeKit()]): Pick<AppData, 'profile' | 'sessions' | 'equipment'> {
  return { profile: { ...defaultProfile(), ...profile }, sessions, equipment };
}

/** A weekly target saved with a dated history entry (from before the fixtures), as the app now records it. */
const tgt = (min: number, max: number, from = '2026-01-01'): Partial<Profile> => ({ weeklyTarget: { min, max }, weeklyTargetHistory: [{ fromDateKey: from, target: { min, max } }] });
const quest = (l: ReturnType<typeof buildLedger>, id: string) => l.quests.find((q) => q.quest.id === id)!;
const evt = (l: ReturnType<typeof buildLedger>, id: string) => l.events.find((e) => e.id === id);

// ---------------------------------------------------------------- catalog

test('catalog: the nine approved quests are integrated, unique, within 50–150 XP, every type handled', () => {
  const reviewed = [
    ['q-learn-movement', 50], ['q-weekly-challenge', 50], ['q-clean-form-repeat', 75], ['q-pr-improvement', 100], ['q-recovery', 50],
    ['q-equipment-inventory', 50], ['q-sessions-milestone-10', 100], ['q-sessions-milestone-25', 125], ['q-sessions-milestone-50', 150],
  ];
  assert.deepEqual(QUESTS.map((q) => [q.id, q.xp]), reviewed);
  assert.equal(new Set(QUESTS.map((q) => q.id)).size, 9);
  for (const q of QUESTS) {
    assert.ok(q.xp >= 50 && q.xp <= 150, q.id);
    if (q.type === 'sessions-milestone') assert.match(q.criteria, new RegExp(`^Log ${q.threshold} credited sessions`));
    assert.doesNotMatch(q.criteria, /completed sessions/);
  }
  assert.doesNotThrow(() => buildLedger(data([])));
  const empty = buildLedger(data([]));
  assert.equal(empty.totalXp, 0);
  assert.equal(empty.level, 1);
  assert.equal(empty.rank, 'Recruit');
  assert.equal(empty.quests.filter((q) => q.done).length, 0);
});

// ---------------------------------------------------------------- workouts and eligibility

test('eligibility: completed 100, partial 40, stopped 0; one credited session per day; warm-up-only and pain-only sessions earn nothing', () => {
  const l = buildLedger(data([
    sess(day(0)),
    sess(day(1), 'db_bench_press', [{ reps: 8, load: 15 }], { status: 'partial' }),
    sess(day(2), 'db_bench_press', [{ reps: 8, load: 15 }], { status: 'abandoned' }),
    sess(day(3), 'db_bench_press', [{ reps: 10, load: 5, type: 'warmup' }]),
    sess(day(4), 'db_bench_press', [{ reps: 10, load: 15, pain: true }]),
    sess(day(5), 'db_bench_press', [{ reps: 10, load: 15 }], { painStopped: true }),
  ]));
  assert.equal(evt(l, `workout:${day(0)}`)?.xp, 100);
  assert.equal(evt(l, `workout:${day(1)}`)?.xp, 40);
  assert.equal(evt(l, `workout:${day(2)}`), undefined);
  for (const d of [3, 4, 5]) {
    assert.equal(evt(l, `workout:${day(d)}`), undefined, `day ${d}`);
    assert.ok(l.events.some((e) => e.dateKey === day(d) && e.reason === 'NO_ELIGIBLE_SETS' && e.xp === 0 && !e.eligible));
  }
  assert.equal(l.creditedDays, 2);
  assert.equal(l.totalXp, 140);
});

test('eligibility: a second session the same day is logged without duplicate completion XP; completed beats partial', () => {
  const a = sess(day(0), 'db_bench_press', [{ reps: 8, load: 15 }], { status: 'partial', hour: 8 });
  const b = sess(day(0), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 18 });
  const l = buildLedger(data([a, b]));
  const w = evt(l, `workout:${day(0)}`)!;
  assert.equal(w.sourceId, b.id);
  assert.equal(w.xp, 100);
  assert.equal(evt(l, `workout-extra:${a.id}`)?.xp, 0);
  assert.equal(l.totalXp, 100);
});

test('every event carries ID, source, timestamp, rule version, amount and eligibility; XP never comes from load or volume', () => {
  const light = buildLedger(data([sess(day(0), 'db_bench_press', [{ reps: 10, load: 5 }])]));
  const heavy = buildLedger(data([sess(day(0), 'db_bench_press', Array.from({ length: 8 }, () => ({ reps: 12, load: 40 })))]));
  assert.equal(light.totalXp, heavy.totalXp);
  for (const e of heavy.events) {
    assert.ok(e.id && e.sourceId && e.at && e.rulesVersion === 'game-1.1.0' && typeof e.xp === 'number' && typeof e.eligible === 'boolean');
  }
});

// ---------------------------------------------------------------- duplicate prevention (Q15)

test('Q15 duplicates: rebuilding, reordering input, restarting and editing never duplicates an award', () => {
  const sessions = Array.from({ length: 12 }, (_, i) => sess(day(i)));
  const d = data(sessions, { learned: { db_bench_press: '2026-01-02T10:00:00Z' }, equipmentConfirmation: { at: '2026-01-01T09:00:00Z', noEquipment: false } });
  const first = buildLedger(d);
  const again = buildLedger(structuredClone(d)); // simulated restart: data read back from storage
  const shuffled = buildLedger({ ...d, sessions: [...sessions].reverse() });
  assert.deepEqual(again, first);
  assert.deepEqual(shuffled, first);
  assert.equal(new Set(first.events.map((e) => e.id)).size, first.events.length);
  assert.equal(first.events.filter((e) => e.questId === 'q-sessions-milestone-10').length, 1);

  // Edit: a finished session gets an extra set and a fixed rep count → same events, same XP.
  const edited = structuredClone(sessions);
  edited[3]!.exercises[0]!.sets.push({ ...edited[3]!.exercises[0]!.sets[0]!, id: 'added', reps: 12 });
  edited[3]!.updatedAt = '2026-02-01T00:00:00Z';
  assert.equal(buildLedger({ ...d, sessions: edited }).totalXp, first.totalXp);
  // Marking the same exercise learned again (new timestamp) keeps one technique award.
  const relearn = buildLedger({ ...d, profile: { ...d.profile, learned: { db_bench_press: '2026-03-01T10:00:00Z' } } });
  assert.equal(relearn.events.filter((e) => e.rule === 'technique').length, 1);
  assert.equal(relearn.totalXp, first.totalXp);
});

test('Q15 duplicates: re-importing the same backup, or a copy with new session IDs, awards nothing twice', () => {
  const sessions = Array.from({ length: 10 }, (_, i) => sess(day(i)));
  const app: AppData = { ...structuredClone({ profile: defaultProfile(), settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 }, equipment: [homeKit()] }), sessions, measurements: [] } as AppData;
  const before = buildLedger(app);
  const parsed = parseBackup(serializeBackup(makeBackup(app, '0.3.0')));
  assert.ok(parsed.ok);
  const imported = buildLedger(parsed.backup.data);
  assert.equal(imported.totalXp, before.totalXp);
  assert.deepEqual(imported.events.map((e) => e.id), before.events.map((e) => e.id));
  // Same workouts under different IDs (e.g. exported and re-entered): days are the key, not record IDs.
  const renamed = sessions.map((s) => ({ ...s, id: `copy-${s.id}` }));
  const both = buildLedger({ ...app, sessions: [...sessions, ...renamed] });
  assert.equal(both.events.filter((e) => e.rule === 'workout' && e.eligible).length, 10);
  assert.equal(both.events.filter((e) => e.questId === 'q-sessions-milestone-10').length, 1);
  assert.equal(both.totalXp, before.totalXp);
});

test('destructive edits recompute: deleting a session removes only what depended on it, and a later session re-earns the milestone once', () => {
  const sessions = Array.from({ length: 10 }, (_, i) => sess(day(i)));
  const full = buildLedger(data(sessions));
  assert.ok(quest(full, 'q-sessions-milestone-10').done);
  const deleted = buildLedger(data(sessions.slice(1)));
  assert.equal(quest(deleted, 'q-sessions-milestone-10').done, false);
  assert.equal(quest(deleted, 'q-sessions-milestone-10').current, 9);
  const later = buildLedger(data([...sessions.slice(1), sess(day(40))]));
  assert.ok(quest(later, 'q-sessions-milestone-10').done);
  assert.equal(later.events.filter((e) => e.questId === 'q-sessions-milestone-10').length, 1);
});

// ---------------------------------------------------------------- milestones

test('milestones: 10/25/50 credited days exactly at the threshold, no time limit, same-day and pain-only sessions skipped', () => {
  const at = (k: number) => Array.from({ length: k }, (_, i) => sess(day(i * 3))); // every third day, no time limit
  assert.equal(quest(buildLedger(data(at(9))), 'q-sessions-milestone-10').done, false);
  const ten = buildLedger(data(at(10)));
  assert.ok(quest(ten, 'q-sessions-milestone-10').done);
  assert.equal(evt(ten, 'quest:q-sessions-milestone-10')?.dateKey, day(27));
  assert.equal(quest(buildLedger(data(at(24))), 'q-sessions-milestone-25').done, false);
  assert.ok(quest(buildLedger(data(at(25))), 'q-sessions-milestone-25').done);
  assert.equal(quest(buildLedger(data(at(49))), 'q-sessions-milestone-50').done, false);
  const fifty = buildLedger(data(at(50)));
  assert.ok(['q-sessions-milestone-10', 'q-sessions-milestone-25', 'q-sessions-milestone-50'].every((id) => quest(fifty, id).done));
  assert.equal(quest(buildLedger(data(at(49))), 'q-sessions-milestone-50').current, 49);

  // 9 credited days + 3 extra sessions on one of them + a pain-only session = still 9.
  const nine = at(9);
  const extra = [sess(day(0), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 18 }), sess(day(0), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 20 }), sess(day(100), 'db_bench_press', [{ reps: 10, load: 15, pain: true }])];
  const l = buildLedger(data([...nine, ...extra]));
  assert.equal(l.creditedDays, 9);
  assert.equal(quest(l, 'q-sessions-milestone-10').done, false);
});

test('breaks preserve progress: a 3-month gap pauses milestones and the weekly challenge without resetting, and costs no XP', () => {
  const before = [sess(day(0)), sess(day(2)), sess(day(4)), sess(day(6)), sess(day(8))];
  const after = [sess(day(100)), sess(day(102)), sess(day(104)), sess(day(106)), sess(day(108))];
  const atBreak = buildLedger(data(before, tgt(3, 3)));
  const resumed = buildLedger(data([...before, ...after], tgt(3, 3)));
  assert.ok(resumed.totalXp >= atBreak.totalXp);
  for (const e of atBreak.events) assert.deepEqual(evt(resumed, e.id), e, `kept ${e.id}`);
  assert.ok(quest(resumed, 'q-sessions-milestone-10').done);
  assert.equal(evt(resumed, 'quest:q-sessions-milestone-10')?.dateKey, day(108));
});

// ---------------------------------------------------------------- weekly target and challenge

test('weekly: 100 XP once per week at the flexible minimum, using distinct days; target changes apply forward only', () => {
  // Week 1 (Jan 5): two days, one with two sessions. Week 2: one day.
  const s = [sess(day(0)), sess(day(0), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 19 }), sess(day(2)), sess(day(7))];
  const l = buildLedger(data(s, tgt(2, 3)));
  assert.equal(evt(l, 'weekly:2026-01-05')?.xp, GAME_CONFIG.weeklyConsistency);
  assert.equal(evt(l, 'weekly:2026-01-12'), undefined);
  assert.equal(l.events.filter((e) => e.rule === 'weekly').length, 1);
  // Raising the target later (from week 2) keeps week 1's award.
  const history = [{ fromDateKey: '2026-01-01', target: { min: 2, max: 3 } }, { fromDateKey: day(8), target: { min: 4, max: 4 } }];
  const p: Partial<Profile> = { weeklyTarget: { min: 4, max: 4 }, weeklyTargetHistory: history };
  assert.ok(evt(buildLedger(data(s, p)), 'weekly:2026-01-05'));
  // Changed on Tuesday of week 2: the old target holds for that week, the new one from week 3.
  assert.deepEqual(targetForWeek({ ...defaultProfile(), ...p }, '2026-01-12')?.target, { min: 2, max: 3 });
  assert.deepEqual(targetForWeek({ ...defaultProfile(), ...p }, '2026-01-19')?.target, { min: 4, max: 4 });
  assert.deepEqual(targetForWeek({ ...defaultProfile(), ...p }, '2026-01-05')?.target, { min: 2, max: 3 });
  // No target chosen: no weekly XP and the challenge asks for a target rather than inventing one.
  const none = buildLedger(data(s));
  assert.equal(none.events.filter((e) => e.rule === 'weekly').length, 0);
  assert.equal(quest(none, 'q-weekly-challenge').done, false);
  assert.match(quest(none, 'q-weekly-challenge').note ?? '', /weekly target/);
});

test('weekly challenge: progress carries across weeks with one day per week and pain-flagged sessions never count', () => {
  const p = tgt(3, 3);
  const s = [sess(day(0)), sess(day(8), 'db_bench_press', [{ reps: 10, load: 15, pain: true }]), sess(day(15))];
  const two = buildLedger(data(s, p));
  assert.equal(quest(two, 'q-weekly-challenge').done, false);
  assert.equal(quest(two, 'q-weekly-challenge').current, 2);
  const three = buildLedger(data([...s, sess(day(30))], p));
  assert.ok(quest(three, 'q-weekly-challenge').done);
  assert.equal(evt(three, 'quest:q-weekly-challenge')?.dateKey, day(30));
  assert.equal(three.events.filter((e) => e.rule === 'weekly').length, 0); // never 3 in one week
});

// ---------------------------------------------------------------- recovery conflicts

test('recovery: a recommended check-in on a rest day earns 25 XP and the quest; a credited workout that day excludes both', () => {
  const ci = (id: string, dateKey: string, hour = 9) => ({ id, at: `${dateKey}T${String(hour).padStart(2, '0')}:00:00Z`, dateKey, timezone: 'America/New_York', recommended: 'recovery' as const });
  // Day 0: check-in, then later a full workout → workout wins, no recovery award.
  const clash = buildLedger(data([sess(day(0), 'db_bench_press', [{ reps: 10, load: 15 }], { hour: 18 })], { checkIns: [ci('c1', day(0))] }));
  assert.equal(evt(clash, `checkin:${day(0)}`)?.xp, 0);
  assert.equal(evt(clash, `checkin:${day(0)}`)?.reason, 'WORKOUT_SAME_DAY');
  assert.equal(quest(clash, 'q-recovery').done, false);
  assert.equal(clash.totalXp, 100);
  // A partial workout that day also excludes it.
  const partial = buildLedger(data([sess(day(0), 'db_bench_press', [{ reps: 6, load: 15 }], { status: 'partial' })], { checkIns: [ci('c1', day(0))] }));
  assert.equal(quest(partial, 'q-recovery').done, false);
  // A stopped session with only pain-flagged sets isn't a credited workout, so the rest day still counts.
  const painDay = buildLedger(data([sess(day(1), 'db_bench_press', [{ reps: 4, load: 15, pain: true }])], { checkIns: [ci('c2', day(1))] }));
  assert.equal(evt(painDay, `checkin:${day(1)}`)?.xp, 25);
  // Rest day: check-in only. Two check-ins on the same day award once.
  const rest = buildLedger(data([sess(day(0))], { checkIns: [ci('c1', day(0)), ci('c3', day(2), 8), ci('c4', day(2), 20)] }));
  assert.equal(evt(rest, `checkin:${day(2)}`)?.xp, 25);
  assert.equal(rest.events.filter((e) => e.rule === 'checkin' && e.eligible).length, 1);
  assert.ok(quest(rest, 'q-recovery').done);
  assert.equal(evt(rest, 'quest:q-recovery')?.dateKey, day(2));
  assert.equal(rest.totalXp, 100 + 25 + 50);
  // Editing history so that day gains a workout moves nothing twice: the recovery award goes away.
  const edited = buildLedger(data([sess(day(0)), sess(day(2), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 21 })], { checkIns: [ci('c1', day(0)), ci('c3', day(2), 8)] }));
  assert.equal(quest(edited, 'q-recovery').done, false);
  assert.equal(edited.events.filter((e) => e.rule === 'checkin' && e.eligible).length, 0);
});

// ---------------------------------------------------------------- learning, equipment

test('learn movement and equipment inventory: only explicit user actions count', () => {
  const none = buildLedger(data([], {}, []));
  assert.equal(quest(none, 'q-learn-movement').done, false);
  assert.equal(quest(none, 'q-equipment-inventory').done, false);
  const l = buildLedger(data([], { learned: { db_bench_press: '2026-01-02T10:00:00Z', goblet_squat: '2026-01-03T10:00:00Z', not_an_exercise: '2026-01-01T00:00:00Z' } }));
  assert.equal(l.events.filter((e) => e.rule === 'technique').length, 2);
  assert.equal(evt(l, 'quest:q-learn-movement')?.sourceId, 'db_bench_press');
  assert.equal(quest(l, 'q-equipment-inventory').done, false); // listed but never confirmed
  assert.equal(l.totalXp, 2 * GAME_CONFIG.technique + 50);
  const emptyConfirmed = buildLedger(data([], { equipmentConfirmation: { at: '2026-01-01T00:00:00Z', noEquipment: false } }, []));
  assert.equal(quest(emptyConfirmed, 'q-equipment-inventory').done, false);
  assert.ok(quest(buildLedger(data([], { equipmentConfirmation: { at: '2026-01-01T00:00:00Z', noEquipment: true } }, [])), 'q-equipment-inventory').done);
  assert.ok(quest(buildLedger(data([], { equipmentConfirmation: { at: '2026-01-01T00:00:00Z', noEquipment: false } })), 'q-equipment-inventory').done);
});

// ---------------------------------------------------------------- clean form and PRs

test('clean-form repeat: two distinct sessions of the same calibrated variant; pain-flagged sets and first exposures never count', () => {
  const clean = (d: string, extra: SetSpec = {}) => sess(d, 'db_bench_press', [{ reps: 10, load: 15, form: 'clean', ...extra }]);
  // First exposure isn't calibrated yet; sessions 2 and 3 count.
  assert.equal(quest(buildLedger(data([clean(day(0)), clean(day(2))])), 'q-clean-form-repeat').done, false);
  const ok = buildLedger(data([clean(day(0)), clean(day(2)), clean(day(30))]));
  assert.equal(evt(ok, 'quest:q-clean-form-repeat')?.dateKey, day(30));
  // Calibrated within the first session by a practice set.
  const practiced = buildLedger(data([sess(day(0), 'db_bench_press', [{ type: 'practice', reps: 8, load: 5 }, { reps: 10, load: 15, form: 'clean' }]), clean(day(2))]));
  assert.ok(quest(practiced, 'q-clean-form-repeat').done);
  // Pain-flagged clean sets, or a pain-stopped movement, never count.
  const pain = buildLedger(data([clean(day(0)), clean(day(2), { pain: true }), sess(day(4), 'db_bench_press', [{ reps: 10, load: 15, form: 'clean' }], { painStopped: true })]));
  assert.equal(quest(pain, 'q-clean-form-repeat').done, false);
  // Different variants don't combine.
  const mixed = buildLedger(data([clean(day(0)), sess(day(1), 'goblet_squat', [{ reps: 10, load: 20 }]), clean(day(2)), sess(day(3), 'goblet_squat', [{ reps: 10, load: 20, form: 'clean' }])]));
  assert.equal(quest(mixed, 'q-clean-form-repeat').done, false);
  assert.equal(quest(mixed, 'q-clean-form-repeat').current, 1);
});

test('PR quest: improves an existing comparable record on a planned, clean, in-reserve set; never load alone or excluded sets', () => {
  const good: SetSpec = { form: 'clean', rir: '2-3' };
  const base = sess(day(0), 'db_bench_press', [{ reps: 10, load: 15, ...good }]);
  const better = sess(day(3), 'db_bench_press', [{ reps: 12, load: 15, ...good }]);
  assert.ok(quest(buildLedger(data([base, better])), 'q-pr-improvement').done);
  assert.equal(quest(buildLedger(data([better])), 'q-pr-improvement').done, false); // first exposure is a baseline
  // Heavier load with fewer reps: a max-load record only → doesn't count.
  assert.equal(quest(buildLedger(data([base, sess(day(3), 'db_bench_press', [{ reps: 8, load: 20, ...good }])])), 'q-pr-improvement').done, false);
  // Excluded on the new side: no reserve, unknown effort, unclean, unfinished, pain, warm-up, extra set beyond the plan.
  const bad: SetSpec[] = [
    { reps: 12, load: 15, form: 'clean', rir: '0' }, { reps: 12, load: 15, form: 'clean' }, { reps: 12, load: 15, rir: '2-3' },
    { reps: 12, load: 15, ...good, incomplete: true }, { reps: 12, load: 15, ...good, pain: true }, { reps: 12, load: 15, ...good, type: 'warmup' },
  ];
  for (const b of bad) assert.equal(quest(buildLedger(data([base, sess(day(3), 'db_bench_press', [b])])), 'q-pr-improvement').done, false, JSON.stringify(b));
  const extra = sess(day(3), 'db_bench_press', [{ reps: 10, load: 15, ...good }, { reps: 12, load: 15, ...good }], { targetSets: 1 });
  assert.equal(quest(buildLedger(data([base, extra])), 'q-pr-improvement').done, false);
  // Excluded on the old side: a previous record set without clean form isn't a comparable baseline.
  const unverifiedBase = sess(day(0), 'db_bench_press', [{ reps: 10, load: 15, rir: '2-3' }]);
  assert.equal(quest(buildLedger(data([unverifiedBase, better])), 'q-pr-improvement').done, false);
  // Bodyweight reps record counts; a pain-stopped movement never does.
  const pu = (d: string, reps: number, o: { painStopped?: boolean } = {}) => sess(d, 'elevated_pushup', [{ reps, ...good }], o);
  assert.ok(quest(buildLedger(data([pu(day(0), 8), pu(day(2), 10)])), 'q-pr-improvement').done);
  assert.equal(quest(buildLedger(data([pu(day(0), 8), pu(day(2), 10, { painStopped: true })])), 'q-pr-improvement').done, false);
});

// ---------------------------------------------------------------- levels, independence

test('levels and ranks: level = floor(XP/500)+1 with the spec rank bands', () => {
  assert.deepEqual([0, 499, 500, 999, 1000, 4999].map(levelFor), [1, 1, 2, 2, 3, 10]);
  assert.deepEqual([1, 4, 5, 9, 10, 19, 20, 34, 35, 49, 50, 80].map(rankFor), ['Recruit', 'Recruit', 'Apprentice', 'Apprentice', 'Iron Adept', 'Iron Adept', 'Forge Knight', 'Forge Knight', 'Vanguard', 'Vanguard', 'Ascendant', 'Ascendant']);
  const l = buildLedger(data(Array.from({ length: 6 }, (_, i) => sess(day(i)))));
  assert.equal(l.totalXp, 600);
  assert.equal(l.level, 2);
  assert.equal(l.xpIntoLevel, 100);
});

test('independence: quests never feed the coach; coach source never imports the game module; plans are unchanged by quest state', () => {
  const coachDir = join(import.meta.dirname, '../../src/domain/coach');
  for (const f of readdirSync(coachDir)) assert.doesNotMatch(readFileSync(join(coachDir, f), 'utf8'), /game/, f);
  const sessions = [sess(day(0)), sess(day(2))];
  const plain = { ...defaultProfile(), weeklyTarget: { min: 2, max: 3 } };
  const gamey: Profile = { ...plain, learned: { db_bench_press: '2026-01-02T00:00:00Z' }, equipmentConfirmation: { at: '2026-01-01T00:00:00Z', noEquipment: false }, checkIns: [{ id: 'c', at: `${day(4)}T09:00:00Z`, dateKey: day(4), timezone: 'UTC', recommended: 'recovery' }] };
  const opts = { equipment: homeKit(), sessions, unit: 'lb' as const, readiness: { at: `${day(5)}T09:00:00Z`, skipped: false, sleep: 'good' as const, energy: 'ready' as const }, minutes: 30, todayKey: day(5) };
  assert.deepEqual(planSession({ ...opts, profile: gamey }), planSession({ ...opts, profile: plain }));
  // Pain still stops a movement regardless of any quest in progress.
  const pained = [...sessions, sess(day(4), 'db_bench_press', [{ reps: 5, load: 15 }], { painStopped: true })];
  const plan = planSession({ ...opts, sessions: pained, profile: gamey });
  assert.ok(!plan.exercises.some((e) => e.def.id === 'db_bench_press'));
});

test('creditedDays is deterministic regardless of input order', () => {
  const s = [sess(day(1), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 9, id: 'b' }), sess(day(1), 'goblet_squat', [{ reps: 10, load: 20 }], { hour: 9, id: 'a' })];
  assert.equal(creditedDays(s).days[0]!.session.id, 'a');
  assert.equal(creditedDays([...s].reverse()).days[0]!.session.id, 'a');
});

test('target history: the first change keeps the old target for past weeks; same-day changes collapse; no change records nothing', () => {
  const p0 = { ...defaultProfile(), weeklyTarget: { min: 2, max: 3 } };
  const p1 = withTargetHistory(p0, { ...p0, weeklyTarget: { min: 3, max: 3 } }, '2027-02-04');
  assert.deepEqual(p1.weeklyTargetHistory, [{ fromDateKey: '2026-12-20', target: { min: 2, max: 3 } }, { fromDateKey: '2027-02-04', target: { min: 3, max: 3 } }]);
  const p2 = withTargetHistory(p1, { ...p1, weeklyTarget: { min: 4, max: 4 } }, '2027-02-04');
  assert.equal(p2.weeklyTargetHistory!.length, 2);
  assert.deepEqual(p2.weeklyTargetHistory![1]!.target, { min: 4, max: 4 });
  assert.equal(withTargetHistory(p2, { ...p2, goals: ['strength'] }, '2027-02-05').weeklyTargetHistory, p2.weeklyTargetHistory);
  assert.equal(withTargetHistory(p2, { ...p2 }, '2027-02-05').weeklyTargetHistory!.length, 2);
  assert.deepEqual(targetForWeek(p2, '2027-01-25')?.target, { min: 2, max: 3 });
  assert.deepEqual(targetForWeek(p2, '2027-02-01')?.target, { min: 2, max: 3 }); // changed mid-week: waits
  assert.deepEqual(targetForWeek(p2, '2027-02-08')?.target, { min: 4, max: 4 });
  // First-ever target: recorded from today only.
  const fresh = withTargetHistory(defaultProfile(), { ...defaultProfile(), weeklyTarget: { min: 2, max: 2 } }, '2027-03-03');
  assert.deepEqual(fresh.weeklyTargetHistory, [{ fromDateKey: '2027-03-03', target: { min: 2, max: 2 } }]);
});

test('backup v3: game fields round-trip, v2 backups still import, malformed game fields are rejected', () => {
  const app: AppData = {
    profile: { ...defaultProfile(), learned: { db_bench_press: '2026-01-02T10:00:00.000Z' }, equipmentConfirmation: { at: '2026-01-01T00:00:00.000Z', noEquipment: false }, checkIns: [{ id: 'c1', at: '2026-01-03T09:00:00.000Z', dateKey: '2026-01-03', timezone: 'UTC', recommended: 'recovery' }] },
    settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 },
    equipment: [homeKit()],
    sessions: [sess(day(0), 'db_bench_press', [{ reps: 10, load: 15, form: 'clean', rir: '2-3' }])],
    measurements: [],
  };
  const b = makeBackup(app, '0.3.0');
  assert.equal(b.schemaVersion, 6); // v4 avatar choices, v5 measurements, v6 movement form; game fields unchanged
  const r = parseBackup(serializeBackup(b));
  assert.ok(r.ok);
  assert.deepEqual(r.backup.data, app);
  assert.deepEqual(buildLedger(r.backup.data), buildLedger(app));
  const v2 = JSON.parse(serializeBackup(b));
  v2.schemaVersion = 2;
  delete v2.data.profile.learned; delete v2.data.profile.checkIns; delete v2.data.profile.equipmentConfirmation;
  assert.ok(parseBackup(JSON.stringify(v2)).ok);
  const bad = (mut: (d: any) => void) => { const x = JSON.parse(serializeBackup(b)); mut(x.data); return parseBackup(JSON.stringify(x)); };
  assert.equal(bad((d) => (d.sessions[0].exercises[0].sets[0].form = 'perfect')).ok, false);
  assert.equal(bad((d) => (d.profile.learned = { db_bench_press: 'yesterday' })).ok, false);
  assert.equal(bad((d) => (d.profile.checkIns = [{ id: 'x', at: 'z', dateKey: '2026-1-3', recommended: 'recovery' }])).ok, false);
  assert.equal(bad((d) => (d.profile.checkIns[0].recommended = 'workout')).ok, false);
  assert.equal(bad((d) => (d.profile.equipmentConfirmation = { at: 'x' })).ok, false);
  assert.equal(bad((d) => (d.profile.weeklyTargetHistory = [{ fromDateKey: '2026-01-01' }])).ok, false);
});

// ---------------------------------------------------------------- product decisions 2026-12-20 (regressions)

test('decision 3: the flexible target is met at its minimum in both the ledger and the Today/coach week status; no bonus for the max', () => {
  const s = [sess(day(0)), sess(day(2)), sess(day(4))];
  const p = { ...defaultProfile(), ...tgt(2, 3) };
  assert.equal(weekStatus(s.slice(0, 1), p, day(4)).met, false);
  assert.equal(weekStatus(s.slice(0, 2), p, day(4)).met, true);
  const two = buildLedger(data(s.slice(0, 2), p));
  const three = buildLedger(data(s, p));
  assert.equal(evt(two, 'weekly:2026-01-05')?.dateKey, day(2));
  assert.equal(three.events.filter((e) => e.rule === 'weekly').length, 1);
  assert.equal(three.totalXp - two.totalXp, GAME_CONFIG.workoutCompleted); // the 3rd session earns only its own workout XP
});

test('target changes never manufacture past awards: first target mid-week, lowering mid-week, and legacy targets', () => {
  // Two sessions Mon + Tue, then the first-ever target (2) is set on Wednesday: that week earns nothing.
  const s = [sess(day(0)), sess(day(1))];
  const firstMidWeek: Partial<Profile> = { weeklyTarget: { min: 2, max: 3 }, weeklyTargetHistory: [{ fromDateKey: day(2), target: { min: 2, max: 3 } }] };
  const a = buildLedger(data(s, firstMidWeek));
  assert.equal(a.events.filter((e) => e.rule === 'weekly').length, 0);
  assert.equal(quest(a, 'q-weekly-challenge').done, false);
  // ...but progress carried: the next credited day completes the one-time quest (dated today, not backdated).
  const a2 = buildLedger(data([...s, sess(day(3))], firstMidWeek));
  assert.equal(evt(a2, 'quest:q-weekly-challenge')?.dateKey, day(3));
  assert.equal(a2.events.filter((e) => e.rule === 'weekly').length, 0); // only 1 day counted since the target was set
  // Target 3 since January; 2 sessions this week; lowered to 2 on Wednesday → no award this week, normal from next week.
  const lowered: Partial<Profile> = { weeklyTarget: { min: 2, max: 2 }, weeklyTargetHistory: [{ fromDateKey: '2026-01-01', target: { min: 3, max: 3 } }, { fromDateKey: day(2), target: { min: 2, max: 2 } }] };
  const b = buildLedger(data([...s, sess(day(7)), sess(day(8))], lowered));
  assert.equal(evt(b, 'weekly:2026-01-05'), undefined);
  assert.ok(evt(b, 'weekly:2026-01-12'));
  // A target saved before history existed only applies from the Phase 2 release date, not to older training.
  const legacy = buildLedger(data(s, { weeklyTarget: { min: 2, max: 2 } }));
  assert.equal(legacy.events.filter((e) => e.rule === 'weekly').length, 0);
  const legacyNow = buildLedger(data([sess('2026-12-21'), sess('2026-12-22')], { weeklyTarget: { min: 2, max: 2 } }));
  assert.ok(evt(legacyNow, 'weekly:2026-12-21'));
});

test('decision 4: "Recovery instead" check-ins count like recommended ones; repeated selections and a workout that day never stack', () => {
  const ci = (id: string, d: string, source?: 'readiness' | 'user', hour = 9) => ({ id, at: `${d}T${String(hour).padStart(2, '0')}:00:00Z`, dateKey: d, timezone: 'UTC', recommended: 'recovery' as const, ...(source ? { source } : {}) });
  const user = buildLedger(data([], { checkIns: [ci('u1', day(0), 'user'), ci('u2', day(0), 'user', 12), ci('u3', day(0), 'readiness', 15)] }));
  assert.equal(user.events.filter((e) => e.rule === 'checkin').length, 1);
  assert.equal(user.totalXp, GAME_CONFIG.recoveryCheckIn + 50);
  assert.equal(evt(user, 'quest:q-recovery')?.sourceId, 'u1');
  const clash = buildLedger(data([sess(day(0), 'db_bench_press', [{ reps: 10, load: 15 }], { hour: 18 })], { checkIns: [ci('u1', day(0), 'user')] }));
  assert.equal(clash.totalXp, GAME_CONFIG.workoutCompleted);
  assert.equal(quest(clash, 'q-recovery').done, false);
  // Unknown sources (e.g. a hand-edited backup) are ignored, never rewarded; the backup check rejects them too.
  const odd = buildLedger(data([], { checkIns: [{ ...ci('x', day(1)), source: 'unwell' as never }] }));
  assert.equal(odd.totalXp, 0);
});

test('decision 7: a failed (unfinished) earlier exposure does not calibrate a variant for the clean-form quest', () => {
  const failedFirst = sess(day(0), 'db_bench_press', [{ reps: 4, load: 15, incomplete: true }]);
  const clean = (d: string) => sess(d, 'db_bench_press', [{ reps: 10, load: 15, form: 'clean' }]);
  // Session 2 isn't calibrated (only a failed exposure before it); sessions 3 and 4 are.
  assert.equal(quest(buildLedger(data([failedFirst, clean(day(2)), clean(day(4))])), 'q-clean-form-repeat').done, false);
  assert.ok(quest(buildLedger(data([failedFirst, clean(day(2)), clean(day(4)), clean(day(6))])), 'q-clean-form-repeat').done);
  // An unfinished practice set doesn't calibrate within the session either.
  const badPractice = sess(day(0), 'db_bench_press', [{ type: 'practice', reps: 3, load: 5, incomplete: true }, { reps: 10, load: 15, form: 'clean' }]);
  assert.equal(quest(buildLedger(data([badPractice, clean(day(2))])), 'q-clean-form-repeat').done, false);
});

test('decision 6: timed holds are excluded from the PR quest (no invented reps in reserve); reps PRs still count', () => {
  const hold = (d: string, seconds: number) => sess(d, 'incline_plank', [{ seconds, form: 'clean', rir: '2-3' }]);
  assert.equal(quest(buildLedger(data([hold(day(0), 30), hold(day(2), 40)])), 'q-pr-improvement').done, false);
  const good: SetSpec = { form: 'clean', rir: '1' };
  assert.ok(quest(buildLedger(data([sess(day(0), 'db_bench_press', [{ reps: 10, load: 15, ...good }]), sess(day(2), 'db_bench_press', [{ reps: 11, load: 15, ...good }])])), 'q-pr-improvement').done);
});

test('backup: check-in source round-trips; an invalid source is rejected', () => {
  const app: AppData = { profile: { ...defaultProfile(), checkIns: [{ id: 'c', at: '2026-01-03T09:00:00.000Z', dateKey: '2026-01-03', timezone: 'UTC', recommended: 'recovery', source: 'user' }] }, settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 }, equipment: [], sessions: [], measurements: [] };
  const r = parseBackup(serializeBackup(makeBackup(app, '0.3.0')));
  assert.ok(r.ok);
  assert.deepEqual(r.backup.data.profile.checkIns, app.profile.checkIns);
  const x = JSON.parse(serializeBackup(makeBackup(app, '0.3.0')));
  x.data.profile.checkIns[0].source = 'unwell';
  assert.equal(parseBackup(JSON.stringify(x)).ok, false);
});
