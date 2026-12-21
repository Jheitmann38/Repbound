import type { AvatarPrefs } from '../types.ts';
import { GAME_CONFIG, levelFor, rankFor } from './ledger.ts';

// Phase 3 Part 2B: symbolic avatar cosmetic tiers (spec §8).
// The ten tiers (levels, names, design details) come unchanged from the product-reviewed package
// `repbound-character.reviewed.json`. Cosmetics are art tiers only: they never change XP, ranks,
// quests or coaching, and nothing here is read by the coach.

export const AVATAR_TIER_SOURCE = 'repbound-character.reviewed.json';

/** Where a tier's art sits on the figure (layering is fixed in the UI). */
export type CosmeticSlot = 'mantle' | 'mask' | 'hood' | 'emblem' | 'shoulders' | 'wings' | 'gauntlets' | 'helm' | 'boots' | 'circlet';

export interface CosmeticTier {
  /** 1–10, in unlock order. */
  tier: number;
  /** Character level that unlocks it. */
  level: number;
  name: string;
  detail: string;
  slot: CosmeticSlot;
}

export const COSMETIC_TIERS: readonly CosmeticTier[] = [
  { tier: 1, level: 1, name: 'Ash Mantle', detail: 'Short angular cloak', slot: 'mantle' },
  { tier: 2, level: 2, name: 'Cinder Mask', detail: 'Half mask with a pointed chin', slot: 'mask' },
  { tier: 3, level: 3, name: 'Coal Veil', detail: 'Split hood with a high peak', slot: 'hood' },
  { tier: 4, level: 5, name: 'Forge Emblem', detail: 'Round clasp with an anvil cutout', slot: 'emblem' },
  { tier: 5, level: 8, name: 'Scale Armor', detail: 'Three stepped shoulder plates', slot: 'shoulders' },
  { tier: 6, level: 12, name: 'Steel Wings', detail: 'Paired wing-shaped back plates', slot: 'wings' },
  { tier: 7, level: 18, name: 'Iron Gauntlets', detail: 'Wide flared cuffs', slot: 'gauntlets' },
  { tier: 8, level: 25, name: 'Sunburst Helm', detail: 'Helmet with a fan of rays', slot: 'helm' },
  { tier: 9, level: 35, name: 'Anvil Boots', detail: 'Broad squared greaves', slot: 'boots' },
  { tier: 10, level: 50, name: 'Star Circlet', detail: 'Five-point crown above a forked cape', slot: 'circlet' },
];

/** Highest tier unlocked at a level (level 1 already unlocks tier 1). */
export function tierFor(level: number): number {
  let t = 0;
  for (const c of COSMETIC_TIERS) if (level >= c.level) t = c.tier;
  return t;
}

/** Rank aura: a symbolic glow per rank. Names are fictional, not physiological grades. */
export type AuraId = 'ember' | 'amber' | 'steel' | 'forge' | 'violet' | 'radiant';
export const AURAS: Readonly<Record<string, { id: AuraId; label: string }>> = {
  Recruit: { id: 'ember', label: 'Faint ember aura' },
  Apprentice: { id: 'amber', label: 'Amber aura' },
  'Iron Adept': { id: 'steel', label: 'Steel-blue aura' },
  'Forge Knight': { id: 'forge', label: 'Forge-fire aura' },
  Vanguard: { id: 'violet', label: 'Violet aura' },
  Ascendant: { id: 'radiant', label: 'Radiant gold aura' },
};

export interface CosmeticState extends CosmeticTier {
  unlocked: boolean;
  /** Shown on the avatar: unlocked and not hidden by the user. */
  equipped: boolean;
  /** XP still needed to reach the unlock level (0 when unlocked). */
  xpToUnlock: number;
}

export interface AvatarState {
  level: number;
  rank: string;
  aura: { id: AuraId; label: string };
  tier: number;
  cosmetics: CosmeticState[];
}

/**
 * Valid stored hidden tiers. Unknown, duplicate or malformed values (older or edited backups) are dropped,
 * never trusted. Absent prefs = nothing hidden, so every unlocked piece is shown by default.
 */
export function hiddenTiers(prefs: AvatarPrefs | undefined): number[] {
  const raw = prefs?.hidden;
  if (!Array.isArray(raw)) return [];
  const known = new Set(COSMETIC_TIERS.map((c) => c.tier));
  return [...new Set(raw.filter((t): t is number => typeof t === 'number' && known.has(t)))].sort((a, b) => a - b);
}

/**
 * Avatar from total XP and the user's choices. Pure.
 * - Unlocks follow the current level, so if progress drops (a session deleted, an older backup restored)
 *   a piece above the new level is locked and not shown; the user's choice is kept for when it unlocks again.
 * - Newly unlocked pieces are shown unless the user hid them.
 */
export function avatarFor(totalXp: number, prefs: AvatarPrefs | undefined): AvatarState {
  const level = levelFor(totalXp);
  const rank = rankFor(level);
  const hidden = new Set(hiddenTiers(prefs));
  const cosmetics = COSMETIC_TIERS.map((c) => {
    const unlocked = level >= c.level;
    return { ...c, unlocked, equipped: unlocked && !hidden.has(c.tier), xpToUnlock: unlocked ? 0 : Math.max(0, (c.level - 1) * GAME_CONFIG.xpPerLevel - Math.max(0, totalXp)) };
  });
  return { level, rank, aura: AURAS[rank] ?? AURAS.Recruit!, tier: tierFor(level), cosmetics };
}

/** New prefs after the user shows or hides one tier. Locked tiers can't be changed. */
export function setCosmeticShown(prefs: AvatarPrefs | undefined, tier: number, shown: boolean, level: number): AvatarPrefs {
  const c = COSMETIC_TIERS.find((x) => x.tier === tier);
  const hidden = new Set(hiddenTiers(prefs));
  if (!c || level < c.level) return { hidden: [...hidden].sort((a, b) => a - b) };
  if (shown) hidden.delete(tier);
  else hidden.add(tier);
  return { hidden: [...hidden].sort((a, b) => a - b) };
}
