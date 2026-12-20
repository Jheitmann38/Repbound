import type { EquipmentProfile, Unit } from './types.ts';
import type { ExerciseDefinition, Requirement } from './exercises.ts';

/** Capabilities an equipment profile provides. Wall/floor/stable household support is assumed; equipment is not. */
export function capabilities(profile: EquipmentProfile | undefined): Set<Requirement> {
  const caps = new Set<Requirement>();
  if (!profile) return caps;
  for (const item of profile.items) {
    switch (item.kind) {
      case 'dumbbell_fixed':
        if (item.weights.length > 0) caps.add('dumbbell');
        break;
      case 'dumbbell_adjustable':
        caps.add('dumbbell');
        break;
      case 'bench':
        caps.add('bench');
        if (item.inclineAvailable) caps.add('incline_bench');
        break;
      case 'band':
        caps.add('band');
        if (item.anchorAvailable) caps.add('band_anchor');
        break;
      case 'support':
        break;
    }
  }
  return caps;
}

export interface Availability {
  available: boolean;
  missing: Requirement[];
}

export function exerciseAvailability(ex: ExerciseDefinition, profile: EquipmentProfile | undefined): Availability {
  const caps = capabilities(profile);
  const missing = ex.requires.filter((r) => !caps.has(r));
  return { available: missing.length === 0, missing };
}

/**
 * Dumbbell loads the user has verified, per dumbbell, in the given unit.
 * Adjustable dumbbells marked 'unsure' contribute nothing: increments are never inferred.
 */
export function knownDumbbellLoads(profile: EquipmentProfile | undefined, unit: Unit): number[] {
  if (!profile) return [];
  const out = new Set<number>();
  for (const item of profile.items) {
    if (item.kind !== 'dumbbell_fixed' && item.kind !== 'dumbbell_adjustable') continue;
    if (item.unit !== unit) continue; // no silent cross-unit conversion of equipment
    const list = item.kind === 'dumbbell_fixed' ? item.weights : item.settings === 'unsure' ? [] : item.settings;
    for (const w of list) out.add(w);
  }
  return Array.from(out).sort((a, b) => a - b);
}

export function hasUnverifiedAdjustable(profile: EquipmentProfile | undefined): boolean {
  return !!profile?.items.some((i) => i.kind === 'dumbbell_adjustable' && i.settings === 'unsure');
}

export function isKnownLoad(profile: EquipmentProfile | undefined, value: number, unit: Unit): boolean {
  return knownDumbbellLoads(profile, unit).some((w) => Math.abs(w - value) < 1e-9);
}

export function bandLabels(profile: EquipmentProfile | undefined): string[] {
  return profile ? profile.items.flatMap((i) => (i.kind === 'band' ? [i.label] : [])) : [];
}

export const REQUIREMENT_LABEL: Record<Requirement, string> = {
  dumbbell: 'dumbbells',
  bench: 'a bench',
  incline_bench: 'an incline bench',
  band: 'a resistance band',
  band_anchor: 'a secure band anchor',
};
