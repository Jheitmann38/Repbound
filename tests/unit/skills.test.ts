// Achievements and skill tree (Phase 3 Part 2A). Fictional data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AppData, Profile, Session } from '../../src/domain/types.ts';
import { defaultProfile } from '../../src/domain/defaults.ts';
import { getExercise } from '../../src/domain/exercises.ts';
import { ACHIEVEMENTS, buildLedger, buildSkillTree, QUESTS, QUEST_CATALOG_VERSION, SKILL_BRANCHES, SKILL_TREE_CATALOG_VERSION } from '../../src/domain/game/index.ts';
import { homeKit } from './fixtures.ts';

// Assignments from the product-reviewed package repbound-character.reviewed.json (catalog quests-2026-12-20-r2).
const REVIEWED = [
  ['q-learn-movement', 'technique', 'book'],
  ['q-clean-form-repeat', 'technique', 'repeat'],
  ['q-weekly-challenge', 'consistency', 'calendar'],
  ['q-sessions-milestone-10', 'consistency', 'medal'],
  ['q-sessions-milestone-25', 'consistency', 'shield'],
  ['q-sessions-milestone-50', 'consistency', 'trophy'],
  ['q-recovery', 'recovery', 'heart'],
  ['q-equipment-inventory', 'personal', 'toolbox'],
  ['q-pr-improvement', 'personal', 'star'],
];

function session(dateKey: string, id: string): Session {
  const def = getExercise('db_bench_press')!;
  return {
    id, title: 'Fixture', source: 'manual', status: 'completed', dateKey, timezone: 'America/New_York',
    createdAt: `${dateKey}T12:00:00Z`, updatedAt: `${dateKey}T12:50:00Z`, startedAt: `${dateKey}T12:00:00Z`, endedAt: `${dateKey}T12:45:00Z`,
    exercises: [{ id: `${id}-i`, exerciseId: 'db_bench_press', targetSets: 1, restSec: 90,
      sets: [{ id: `${id}-s`, type: 'working', convention: def.convention, completed: true, completedAt: `${dateKey}T12:30:00Z`, load: { value: 15, unit: 'lb' }, reps: 10 }] }],
  };
}

const data = (sessions: Session[] = [], profile: Partial<Profile> = {}): Pick<AppData, 'profile' | 'sessions' | 'equipment'> => ({ profile: { ...defaultProfile(), ...profile }, sessions, equipment: [homeKit()] });
const nodeOf = (tree: ReturnType<typeof buildSkillTree>, id: string) => tree.branches.flatMap((b) => b.nodes).find((n) => n.achievement.quest.id === id)!;

test('skill tree matches the reviewed package: four branches, nine quests each exactly once, reviewed icons', () => {
  assert.equal(SKILL_TREE_CATALOG_VERSION, 'quests-2026-12-20-r2');
  assert.equal(QUEST_CATALOG_VERSION, SKILL_TREE_CATALOG_VERSION);
  assert.deepEqual(SKILL_BRANCHES.map((b) => b.title), ['Technique', 'Consistency', 'Recovery', 'Personal Progress']);
  assert.deepEqual(ACHIEVEMENTS.map((a) => [a.quest.id, a.branch, a.icon]), REVIEWED);
  const tree = buildSkillTree(buildLedger(data()));
  const ids = tree.branches.flatMap((b) => b.nodes.map((n) => n.achievement.quest.id));
  assert.equal(ids.length, 9);
  assert.deepEqual([...ids].sort(), QUESTS.map((q) => q.id).sort());
  assert.equal(tree.total, 9);
});

test('achievement metadata: requirement, XP and safety text come unchanged from the approved catalog', () => {
  for (const a of ACHIEVEMENTS) {
    assert.equal(a.requirement, a.quest.criteria);
    assert.equal(a.xp, a.quest.xp);
    assert.equal(a.safetyCondition, a.quest.safetyCondition);
    assert.ok(a.requirement.length > 0);
  }
});

test('fresh profile: every achievement locked, 0 earned, 0 XP', () => {
  const ledger = buildLedger(data());
  const tree = buildSkillTree(ledger);
  assert.equal(ledger.totalXp, 0);
  assert.equal(tree.earned, 0);
  assert.ok(tree.branches.flatMap((b) => b.nodes).every((n) => n.state === 'locked' && !n.at));
  assert.equal(nodeOf(tree, 'q-sessions-milestone-10').current, 0);
  assert.equal(nodeOf(tree, 'q-sessions-milestone-10').target, 10);
});

test('a qualifying completion earns exactly that achievement; XP equals the ledger and rebuilding never duplicates it', () => {
  const profile: Partial<Profile> = { equipmentConfirmation: { at: '2026-01-05T10:00:00Z', noEquipment: false } };
  const ledger = buildLedger(data([], profile));
  const tree = buildSkillTree(ledger);
  const kit = nodeOf(tree, 'q-equipment-inventory');
  assert.equal(kit.state, 'earned');
  assert.equal(kit.at, '2026-01-05T10:00:00Z');
  assert.equal(tree.earned, 1);
  assert.equal(tree.branches.find((b) => b.id === 'personal')!.earned, 1);
  assert.equal(ledger.totalXp, 50);
  // Reload/restart = rebuild from the same raw records: same tree, same XP, one award event.
  const again = buildLedger(data([], profile));
  assert.deepEqual(buildSkillTree(again), tree);
  assert.equal(again.totalXp, 50);
  assert.equal(again.events.filter((e) => e.questId === 'q-equipment-inventory').length, 1);
});

test('skill tree reads the ledger only: building it changes no XP, level or rank', () => {
  const sessions = Array.from({ length: 10 }, (_, i) => session(`2026-01-${String(5 + i).padStart(2, '0')}`, `sk${i}`));
  const ledger = buildLedger(data(sessions));
  const before = JSON.stringify(ledger);
  const tree = buildSkillTree(ledger);
  assert.equal(JSON.stringify(ledger), before);
  assert.equal(nodeOf(tree, 'q-sessions-milestone-10').state, 'earned');
  assert.equal(nodeOf(tree, 'q-sessions-milestone-10').dateKey, '2026-01-14');
  assert.equal(nodeOf(tree, 'q-sessions-milestone-25').state, 'locked');
  assert.equal(nodeOf(tree, 'q-sessions-milestone-25').current, 10);
  assert.equal(ledger.totalXp, 10 * 100 + 100);
});
