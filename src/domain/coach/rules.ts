// Coach rule set. Every recommendation carries reason codes from this table plus RULES_VERSION,
// so history shows exactly which rules produced it. Thresholds are conservative design defaults
// from the product spec (§6), not medical or universal exercise-science limits.

export const RULES_VERSION = 'coach-1.2.2'; // 1.2.2 (relay 045): a non-finite load is missing data, never a match. 1.2.1 (relay 041): cross-unit loads match the nearest listed weight, ties to the lighter. 1.2.0 (relay 037): abandoned workouts never drive progression; zero sets aren't work; pain regions include secondary movers; cross-unit loads match listed weights; rep-ceiling hold; plateau only over complete comparable exposures. 1.1.0: form evidence (034)

export const CONFIG = {
  /** Load-jump guardrail: a step is "large" if it exceeds this fraction of the current load… */
  jumpMaxFraction: 0.1,
  /** …or this many pounds per dumbbell (converted for kg), whichever is stricter. */
  jumpMaxLb: 5,
  /** Days without training before a session is treated as a return after a break. */
  breakDays: 14,
  /** Comparable exposures without improvement before the plateau prompt. */
  plateauExposures: 3,
  /** Rep-range ceiling when progressing by reps at the heaviest known load. */
  maxRepCeiling: 20,
  /** Time-based progression step and ceiling (seconds). */
  timeStepSec: 5,
  timeCeilingSec: 60,
  /** Time estimate components. */
  secPerRep: 4,
  warmupMin: { short: 2, normal: 4 },
  transitionSec: 60,
  /** Rest after a light practice set (it isn't a hard set). */
  practiceRestSec: 60,
  /** Sessions completed before volume may grow past beginner defaults. */
  beginnerSessions: 6,
} as const;

export type ReasonCode =
  // calibration
  | 'CALIBRATE_NEW' | 'CALIBRATE_CONTINUE' | 'LIGHTEST_KNOWN_LOAD' | 'LOADS_UNKNOWN'
  // double progression
  | 'INCREASE_LOAD' | 'ADD_REPS' | 'HOLD_TOP_EFFORT_UNKNOWN' | 'HOLD_NEAR_FAILURE' | 'HOLD_UNFINISHED' | 'REDUCE_BELOW_RANGE'
  | 'LARGE_JUMP' | 'AT_MAX_KNOWN_LOAD' | 'PLATEAU' | 'INCOMPLETE_DATA' | 'MIXED_LOADS' | 'POOR_DAY_NOT_COUNTED'
  // self-reported form
  | 'HOLD_FORM_UNCONFIRMED' | 'REP_CEILING_REACHED' | 'HOLD_FORM_BREAKDOWN' | 'REDUCE_REPEATED_BREAKDOWN'
  // modalities
  | 'BW_ADD_REPS' | 'BW_VARIANT_READY' | 'BAND_ADD_REPS' | 'BAND_NEXT_READY' | 'TIME_ADD' | 'TIME_HOLD' | 'UNILATERAL_CONSERVATIVE'
  // readiness and schedule
  | 'READY_NORMAL' | 'READINESS_SKIPPED' | 'READINESS_REDUCED' | 'READINESS_RECOVERY' | 'READINESS_STOP'
  | 'SORE_REGION_AVOIDED' | 'PAIN_EXCLUDED' | 'RESTRICTED_EXCLUDED' | 'NO_PROMOTION_TODAY'
  | 'RETURN_AFTER_BREAK' | 'NO_MAKEUP' | 'TRAINED_YESTERDAY' | 'WEEKLY_TARGET_MET'
  | 'TEMPLATE_A' | 'TEMPLATE_B' | 'DROPPED_FOR_TIME' | 'SHORT_SESSION' | 'TIME_TOO_SHORT' | 'EQUIPMENT_FILTERED';

/** Plain-language rationale shown to the user. Short, specific, no diagnosis. */
export const REASON_TEXT: Record<ReasonCode, string> = {
  CALIBRATE_NEW: 'New movement: start light with a practice set and learn the technique. No max testing.',
  CALIBRATE_CONTINUE: 'Still calibrating: repeat a comfortable weight with clean reps before progressing.',
  LIGHTEST_KNOWN_LOAD: 'Starting from the lightest weight you listed.',
  LOADS_UNKNOWN: 'Your exact dumbbell settings are unknown, so pick a light weight you can control. Add your real settings in Settings → Equipment.',
  INCREASE_LOAD: 'You hit the top of the rep range on every set with reps to spare and reported clean form. Next known weight up, back to the low end of the range.',
  HOLD_FORM_UNCONFIRMED: 'Top of the range with reps to spare, but clean form wasn\'t reported for every set. Same weight; after your sets, mark Form → Clean if it was, and the next step can go up.',
  HOLD_FORM_BREAKDOWN: 'You reported that form broke down last time. Same setup; repeat until every set feels controlled.',
  REDUCE_REPEATED_BREAKDOWN: 'Form broke down two sessions in a row. Stepping back (lighter weight, shorter hold, or an easier version from How to) so every rep is clean.',
  ADD_REPS: 'Same weight. Aim for 1–2 more clean reps in total than last time.',
  HOLD_TOP_EFFORT_UNKNOWN: 'Top of the range, but effort on the last set wasn\'t recorded. Repeat the weight and note how hard it felt.',
  HOLD_NEAR_FAILURE: 'The last set was close to your limit. Same weight and reps until it feels more controlled.',
  HOLD_UNFINISHED: 'A set wasn\'t finished last time. Same setup; repeat until every set feels controlled.',
  REDUCE_BELOW_RANGE: 'Last time fell below the rep range. Using a lighter weight so every rep is clean.',
  LARGE_JUMP: 'The next weight you own is a big jump, so keep building reps at this weight. You can choose the heavier weight if it feels right.',
  AT_MAX_KNOWN_LOAD: 'This is the heaviest weight you listed. Progressing with reps instead.',
  PLATEAU: 'No change over the last few sessions. Check your rest, sleep, setup and form. The plan holds steady rather than pushing harder.',
  INCOMPLETE_DATA: 'Last time had missing sets or weights, so no progression from it. Repeat and log each set.',
  MIXED_LOADS: 'Last time used different weights across sets. Repeating the lighter one so the sets are comparable.',
  REP_CEILING_REACHED: 'You\'ve reached the top of a sensible rep range here. Keep this setup, try a slightly harder variation, or add heavier equipment in Settings when you have it.',
  POOR_DAY_NOT_COUNTED: 'Last session followed poor sleep or low energy, so it doesn\'t count as a loss of strength.',
  BW_ADD_REPS: 'Bodyweight progression: aim for 1–2 more clean reps with the same setup.',
  BW_VARIANT_READY: 'Top of the range with reps to spare. When you\'re comfortable, try a slightly harder stable setup and record it.',
  BAND_ADD_REPS: 'Band progression: same band, aim for 1–2 more clean reps.',
  BAND_NEXT_READY: 'Top of the range with reps to spare. You can try your next stronger band if you have one.',
  TIME_ADD: 'Hold or carry a few seconds longer than last time.',
  TIME_HOLD: 'Repeat the same time with good position before adding more.',
  UNILATERAL_CONSERVATIVE: 'Sides differed, so progression follows the weaker side.',
  READY_NORMAL: 'You reported feeling ready: normal plan.',
  READINESS_SKIPPED: 'Readiness check skipped, so the coach has limited information and holds weights steady today.',
  READINESS_REDUCED: 'Poor sleep or low energy: a lighter plan with no weight increases today.',
  READINESS_RECOVERY: 'Very low energy: a short recovery session or a rest day is the better choice today.',
  READINESS_STOP: 'You reported feeling unwell. Rest today, and seek appropriate medical advice if symptoms are worrying or persist.',
  SORE_REGION_AVOIDED: 'Skipping hard direct work for the area you said is very sore.',
  PAIN_EXCLUDED: 'Left out: you reported pain with this movement. Clear it in Settings → Movements to avoid once it\'s been reviewed.',
  RESTRICTED_EXCLUDED: 'Left out: you marked this movement to avoid.',
  NO_PROMOTION_TODAY: 'No weight increase today because of how you\'re feeling.',
  RETURN_AFTER_BREAK: 'Welcome back. After 2+ weeks off, this is a lighter, shorter session to ease back in.',
  NO_MAKEUP: 'Missed sessions aren\'t made up. Just pick up the next workout.',
  TRAINED_YESTERDAY: 'You trained yesterday. Resting today is fine; train only if you feel recovered.',
  WEEKLY_TARGET_MET: 'Weekly target already met. An extra session is optional.',
  TEMPLATE_A: 'Workout A: horizontal press, row, squat pattern, core and arms.',
  TEMPLATE_B: 'Workout B: overhead press, row, hip hinge, core and shoulders.',
  DROPPED_FOR_TIME: 'Some accessories were left out to fit your time without cutting rest.',
  SHORT_SESSION: 'Short session: fewer movements with full rest.',
  TIME_TOO_SHORT: 'Even the shortest useful plan runs a little over your time.',
  EQUIPMENT_FILTERED: 'Only movements your active equipment supports are included.',
};

export const reasonText = (code: string): string => (REASON_TEXT as Record<string, string>)[code] ?? code;
