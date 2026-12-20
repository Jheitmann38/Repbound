import type { MuscleGroup, Readiness } from '../types.ts';
import type { ReasonCode } from './rules.ts';

/**
 * Readiness tiers (spec §6.5). Simple rules, not a recovery score.
 * - normal:  ready, or mild soreness only
 * - limited: check skipped; the coach knows little, so it holds loads (never assumes "ready")
 * - reduced: poor sleep, low energy or general pain: hold loads, one set less
 * - recovery: very low energy: offer recovery or rest
 * - stop:    feeling unwell / worrying symptoms: no training plan
 */
export type ReadinessTier = 'normal' | 'limited' | 'reduced' | 'recovery' | 'stop';

export interface ReadinessAssessment {
  tier: ReadinessTier;
  /** Load increases are allowed only on a normal-tier day. */
  allowPromotion: boolean;
  /** Working sets removed per exercise (minimum one set remains). */
  setReduction: number;
  avoidRegions: MuscleGroup[];
  painRegions: MuscleGroup[];
  painExerciseIds: string[];
  reasons: ReasonCode[];
}

export function assessReadiness(r: Readiness | undefined): ReadinessAssessment {
  const base = { avoidRegions: [] as MuscleGroup[], painRegions: [] as MuscleGroup[], painExerciseIds: [] as string[] };
  if (!r || r.skipped) return { ...base, tier: 'limited', allowPromotion: false, setReduction: 0, reasons: ['READINESS_SKIPPED'] };
  if (r.unwell) return { ...base, tier: 'stop', allowPromotion: false, setReduction: 0, reasons: ['READINESS_STOP'] };

  const reasons: ReasonCode[] = [];
  const avoidRegions = r.soreness === 'strong' ? [...(r.sorenessRegions ?? [])] : [];
  const painRegions = r.pain ? [...(r.painRegions ?? [])] : [];
  const painExerciseIds = r.pain ? [...(r.painExerciseIds ?? [])] : [];
  if (avoidRegions.length) reasons.push('SORE_REGION_AVOIDED');

  if (r.energy === 'very_low') {
    return { tier: 'recovery', allowPromotion: false, setReduction: 1, avoidRegions, painRegions, painExerciseIds, reasons: ['READINESS_RECOVERY', ...reasons] };
  }
  // Pain with no specific movement or area named: be cautious across the board.
  const vaguePain = !!r.pain && painRegions.length === 0 && painExerciseIds.length === 0;
  // Strong soreness without a region also counts as a reduced day (we can't target the avoidance).
  const vagueSoreness = r.soreness === 'strong' && avoidRegions.length === 0;
  if (r.sleep === 'poor' || r.energy === 'low' || vaguePain || vagueSoreness) {
    return { tier: 'reduced', allowPromotion: false, setReduction: 1, avoidRegions, painRegions, painExerciseIds, reasons: ['READINESS_REDUCED', 'NO_PROMOTION_TODAY', ...reasons] };
  }
  return { tier: 'normal', allowPromotion: true, setReduction: 0, avoidRegions, painRegions, painExerciseIds, reasons: ['READY_NORMAL', ...reasons] };
}

/** A past session counts as a "poor day" (its results aren't treated as lost strength). */
export function wasPoorDay(r: Readiness | undefined): boolean {
  if (!r || r.skipped) return false;
  return r.sleep === 'poor' || r.energy === 'low' || r.energy === 'very_low' || !!r.unwell;
}
