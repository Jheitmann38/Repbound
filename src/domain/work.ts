import type { Session, SetRecord } from './types.ts';

// What counts as logged work (F-03). A set counts only when it is marked done AND records a positive amount:
// reps > 0 or seconds > 0. Zero (or missing) is not work: it can't be completed in the app, and a completed
// zero saved by an older build is kept as history but earns no XP, consistency, records or coaching.

export const hasAmount = (x: Pick<SetRecord, 'reps' | 'seconds'>): boolean => (x.reps ?? 0) > 0 || (x.seconds ?? 0) > 0;

export const isLoggedWork = (x: Pick<SetRecord, 'completed' | 'reps' | 'seconds'>): boolean => x.completed && hasAmount(x);

/** A finished workout earns a training day only if at least one set holds logged work. */
export const hasLoggedWork = (s: Session): boolean => s.exercises.some((e) => e.sets.some(isLoggedWork));
