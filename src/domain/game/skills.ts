import { QUESTS, QUEST_CATALOG_VERSION, type QuestDefinition } from './catalog.ts';
import type { Ledger, QuestStatus } from './ledger.ts';

// Phase 3 Part 2A: achievements and skill-tree presentation (spec §8).
// Branch and icon assignments come from the product-reviewed package `repbound-character.reviewed.json`
// (catalog `quests-2026-12-20-r2`). Each of the nine quests appears exactly once.
// Presentation only: earned/locked state is read from the XP ledger, so it can never award or remove XP,
// and nothing here is read by the coach.

export type SkillBranchId = 'technique' | 'consistency' | 'recovery' | 'personal';
export type SkillIcon = 'book' | 'repeat' | 'calendar' | 'medal' | 'shield' | 'trophy' | 'heart' | 'toolbox' | 'star';

export const SKILL_TREE_CATALOG_VERSION = QUEST_CATALOG_VERSION;

export const SKILL_BRANCHES: readonly { id: SkillBranchId; title: string }[] = [
  { id: 'technique', title: 'Technique' },
  { id: 'consistency', title: 'Consistency' },
  { id: 'recovery', title: 'Recovery' },
  { id: 'personal', title: 'Personal Progress' },
];

/** Reviewed assignments, in the reviewed order. */
export const SKILL_ASSIGNMENTS: readonly { questId: string; branch: SkillBranchId; icon: SkillIcon }[] = [
  { questId: 'q-learn-movement', branch: 'technique', icon: 'book' },
  { questId: 'q-clean-form-repeat', branch: 'technique', icon: 'repeat' },
  { questId: 'q-weekly-challenge', branch: 'consistency', icon: 'calendar' },
  { questId: 'q-sessions-milestone-10', branch: 'consistency', icon: 'medal' },
  { questId: 'q-sessions-milestone-25', branch: 'consistency', icon: 'shield' },
  { questId: 'q-sessions-milestone-50', branch: 'consistency', icon: 'trophy' },
  { questId: 'q-recovery', branch: 'recovery', icon: 'heart' },
  { questId: 'q-equipment-inventory', branch: 'personal', icon: 'toolbox' },
  { questId: 'q-pr-improvement', branch: 'personal', icon: 'star' },
];

/** Achievement metadata: one per approved quest. Text is product-owned and comes from the quest catalog. */
export interface Achievement {
  id: string;
  quest: QuestDefinition;
  branch: SkillBranchId;
  icon: SkillIcon;
  xp: number;
  /** What unlocks it (the approved quest criteria). */
  requirement: string;
  safetyCondition: string;
}

export const ACHIEVEMENTS: readonly Achievement[] = SKILL_ASSIGNMENTS.map((a) => {
  const quest = QUESTS.find((q) => q.id === a.questId);
  if (!quest) throw new Error(`Skill tree references unknown quest ${a.questId}`);
  return { id: `ach:${quest.id}`, quest, branch: a.branch, icon: a.icon, xp: quest.xp, requirement: quest.criteria, safetyCondition: quest.safetyCondition };
});

export interface SkillNode {
  achievement: Achievement;
  state: 'earned' | 'locked';
  /** Earned date (local training date when known, else the award timestamp). */
  at?: string;
  dateKey?: string;
  current?: number;
  target?: number;
  note?: string;
}

export interface SkillBranch {
  id: SkillBranchId;
  title: string;
  nodes: SkillNode[];
  earned: number;
}

export interface SkillTree {
  catalogVersion: string;
  branches: SkillBranch[];
  earned: number;
  total: number;
}

function node(a: Achievement, s: QuestStatus | undefined): SkillNode {
  if (s?.done) return { achievement: a, state: 'earned', ...(s.at ? { at: s.at } : {}), ...(s.dateKey ? { dateKey: s.dateKey } : {}) };
  return {
    achievement: a,
    state: 'locked',
    ...(s?.current !== undefined ? { current: s.current } : {}),
    ...(s?.target !== undefined ? { target: s.target } : {}),
    ...(s?.note ? { note: s.note } : {}),
  };
}

/** Derives the tree from the ledger's quest statuses. Pure; same ledger → same tree. */
export function buildSkillTree(ledger: Pick<Ledger, 'quests'>): SkillTree {
  const status = new Map(ledger.quests.map((q) => [q.quest.id, q]));
  const branches = SKILL_BRANCHES.map((b) => {
    const nodes = ACHIEVEMENTS.filter((a) => a.branch === b.id).map((a) => node(a, status.get(a.quest.id)));
    return { id: b.id, title: b.title, nodes, earned: nodes.filter((n) => n.state === 'earned').length };
  });
  return {
    catalogVersion: SKILL_TREE_CATALOG_VERSION,
    branches,
    earned: branches.reduce((n, b) => n + b.earned, 0),
    total: ACHIEVEMENTS.length,
  };
}
