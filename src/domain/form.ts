import type { ExerciseInstance, SetRecord } from './types.ts';

// Self-reported form (spec §6.3, §9; relay 034). Logging stays optional and nothing is inferred from reps or RIR.
// Sources, strongest first:
//   - movement-level report `inst.form` (v6): 'breakdown' or 'clean', scoped to every working set of that
//     movement in that workout, both sides included;
//   - per-set `set.form === 'clean'` (v3, older builds: the "Form felt clean" tick on the last set).
// A reported breakdown always wins: a clean tick never overrides it. Anything else is unreported.

export type FormState = 'clean' | 'breakdown' | 'unreported';

export function formOf(inst: Pick<ExerciseInstance, 'form'>, set: Pick<SetRecord, 'form'>): FormState {
  if (inst.form === 'breakdown') return 'breakdown';
  if (inst.form === 'clean' || set.form === 'clean') return 'clean';
  return 'unreported';
}

export const isCleanSet = (inst: Pick<ExerciseInstance, 'form'>, set: Pick<SetRecord, 'form'>): boolean => formOf(inst, set) === 'clean';

export const hasBreakdown = (inst: Pick<ExerciseInstance, 'form'>): boolean => inst.form === 'breakdown';

/** True only when every given set has explicit clean evidence. An empty list is never "clean". */
export function allClean(inst: Pick<ExerciseInstance, 'form'>, sets: Pick<SetRecord, 'form'>[]): boolean {
  return sets.length > 0 && sets.every((x) => isCleanSet(inst, x));
}
