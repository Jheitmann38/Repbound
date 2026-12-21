// Approved quest catalog (product lead review, 2026-12-20). Copied verbatim from repbound-quests.reviewed.json.
// Text is product-owned: change it only with a new reviewed catalog. Engineering adds only `threshold`.

export type QuestType =
  | 'learn-movement'
  | 'weekly-challenge'
  | 'clean-form-repeat'
  | 'pr-improvement'
  | 'recovery'
  | 'equipment-inventory'
  | 'sessions-milestone';

export interface QuestDefinition {
  id: string;
  type: QuestType;
  title: string;
  description: string;
  criteria: string;
  xp: number;
  safetyCondition: string;
  /** Engineering field: credited sessions needed for a sessions milestone. */
  threshold?: number;
}

export const QUEST_CATALOG_VERSION = 'quests-2026-12-20-reviewed';

export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'q-learn-movement',
    type: 'learn-movement',
    title: 'First Look',
    description: 'Learn about a movement in your library.',
    criteria: 'Mark the learning checklist for one exercise variant complete yourself.',
    xp: 50,
    safetyCondition: 'Opening the page alone does not count.',
  },
  {
    id: 'q-weekly-challenge',
    type: 'weekly-challenge',
    title: 'At Your Pace',
    description: 'Complete a weekly challenge from your plan at your own pace.',
    criteria: 'Reach the flexible session target for one planned weekly challenge using distinct credited workout days, carrying progress across weeks.',
    xp: 50,
    safetyCondition: 'Rest and breaks pause progress without resetting it, and pain-flagged sets never count.',
  },
  {
    id: 'q-clean-form-repeat',
    type: 'clean-form-repeat',
    title: 'Finding Your Rhythm',
    description: 'Log how the same movement felt in two sessions.',
    criteria: 'Self-report clean form on an eligible set of the same calibrated exercise variant in two distinct completed sessions, any time apart.',
    xp: 75,
    safetyCondition: 'Pain-flagged sets never count toward either session.',
  },
  {
    id: 'q-pr-improvement',
    type: 'pr-improvement',
    title: 'On Equal Terms',
    description: 'See a personal record improve during your regular plan.',
    criteria: 'Improve an existing comparable PR in a later completed session on a planned working set with self-reported clean form and reps in reserve.',
    xp: 100,
    safetyCondition: 'Exclude pain-flagged, failed, warm-up, extra and noncomparable sets on both sides, and never count load alone.',
  },
  {
    id: 'q-recovery',
    type: 'recovery',
    title: 'Room for Rest',
    description: 'Check in on a recovery day recommended by your plan.',
    criteria: 'Complete the recommended recovery check-in without needing a workout.',
    xp: 50,
    safetyCondition: 'A full workout bonus for that scheduled day excludes the recovery award.',
  },
  {
    id: 'q-equipment-inventory',
    type: 'equipment-inventory',
    title: 'Pack Your Kit',
    description: 'Tell Repbound what equipment you have available.',
    criteria: 'Confirm your equipment list or explicitly select no equipment.',
    xp: 50,
    safetyCondition: 'An unconfirmed list does not count.',
  },
  {
    id: 'q-sessions-milestone-10',
    type: 'sessions-milestone',
    title: 'Ten in the Log',
    description: 'Reach 10 sessions at your own pace.',
    criteria: 'Log 10 completed sessions on distinct credited days with at least one eligible set each, with no time limit.',
    xp: 100,
    safetyCondition: 'Exclude pain-flagged sets and skip sessions with no eligible sets left.',
    threshold: 10,
  },
  {
    id: 'q-sessions-milestone-25',
    type: 'sessions-milestone',
    title: 'Quarter Century',
    description: 'Reach 25 sessions at your own pace.',
    criteria: 'Log 25 completed sessions on distinct credited days with at least one eligible set each, with no time limit.',
    xp: 125,
    safetyCondition: 'Exclude pain-flagged sets and skip sessions with no eligible sets left.',
    threshold: 25,
  },
  {
    id: 'q-sessions-milestone-50',
    type: 'sessions-milestone',
    title: 'Fifty and Counting',
    description: 'Reach 50 sessions at your own pace.',
    criteria: 'Log 50 completed sessions on distinct credited days with at least one eligible set each, with no time limit.',
    xp: 150,
    safetyCondition: 'Exclude pain-flagged sets and skip sessions with no eligible sets left.',
    threshold: 50,
  },
];
