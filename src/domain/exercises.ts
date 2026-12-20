import type { LoadConvention, MuscleGroup } from './types.ts';

// V1 core exercise library (handoff section 7). Original plain-text instructions written for Repbound.
// Content status: DRAFT — must pass the review checklist in docs/EXERCISE_REVIEW.md before release.
// No images or videos are shipped; none are implied to be verified.

export const LIBRARY_VERSION = 1;

export type Requirement = 'dumbbell' | 'bench' | 'incline_bench' | 'band' | 'band_anchor';
export type Pattern =
  | 'horizontal_push' | 'vertical_push' | 'horizontal_pull' | 'shoulder_abduction' | 'rear_delt'
  | 'elevation' | 'elbow_flexion' | 'elbow_extension' | 'knee_dominant' | 'hip_hinge' | 'calf' | 'core_stability' | 'carry';
export type Metric = 'reps' | 'time';

export interface ExerciseDefinition {
  id: string;
  version: number;
  name: string;
  difficulty: 1 | 2 | 3;
  pattern: Pattern;
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  requires: Requirement[];
  convention: LoadConvention;
  metric: Metric;
  unilateral: boolean;
  defaultReps?: [number, number];
  defaultSeconds?: number;
  restSec: number;
  compound: boolean;
  setup: string;
  cues: string[];
  breathing: string;
  mistakes: string[];
  warnings: string[];
  regressions: string[];
  progressions: string[];
  /** Exercise IDs with a matching pattern that can substitute, subject to equipment and restrictions. */
  alternatives: string[];
  provenance: { source: string; reviewed: boolean };
}

const P = { source: 'Original text written for Repbound (draft, pending review)', reviewed: false };
const STOP = 'Stop the movement if you feel pain (not just effort). Seek professional advice if pain persists.';

type Def = Omit<ExerciseDefinition, 'version' | 'provenance'>;
const d = (x: Def): ExerciseDefinition => ({ ...x, version: 1, provenance: P });

export const EXERCISES: ExerciseDefinition[] = [
  d({
    id: 'elevated_pushup', name: 'Elevated push-up', difficulty: 1, pattern: 'horizontal_push',
    primary: ['chest', 'triceps'], secondary: ['shoulders', 'abs_core'], requires: [], convention: 'bodyweight',
    metric: 'reps', unilateral: false, defaultReps: [6, 12], restSec: 90, compound: true,
    setup: 'Place hands on a secure, immovable support (wall, counter, sturdy stair or fixed bench), roughly shoulder-width apart. Step back so your body forms a straight line from head to heels. Record the support you used and its height. Do not use a movable chair.',
    cues: ['Brace your stomach and squeeze your glutes to keep a straight body line.', 'Bend your elbows under control, about 30–45° from your sides.', 'Lower until your chest nears the support or as far as is comfortable.', 'Press the support away to return to the start.'],
    breathing: 'Inhale as you lower, exhale as you press up.',
    mistakes: ['Hips sagging or piking up.', 'Elbows flared straight out to the sides.', 'Forcing depth that causes discomfort.'],
    warnings: [STOP, 'Check the support cannot slide or tip before every set.'],
    regressions: ['Use a higher support (a wall is easiest).'], progressions: ['Use a slightly lower stable support.', 'Floor push-up when appropriate.'],
    alternatives: ['db_bench_press', 'incline_db_press'],
  }),
  d({
    id: 'db_bench_press', name: 'Dumbbell bench press', difficulty: 2, pattern: 'horizontal_push',
    primary: ['chest'], secondary: ['triceps', 'shoulders'], requires: ['dumbbell', 'bench'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Sit on the end of a flat bench with a light dumbbell on each thigh. Lie back with control, bringing the dumbbells to chest level, feet flat on the floor.',
    cues: ['Set your shoulder blades gently back and down.', 'Press the dumbbells up over your chest without locking hard.', 'Lower under control until the dumbbells are about level with your chest, elbows angled slightly in.', 'Keep wrists stacked over elbows.'],
    breathing: 'Inhale on the way down, exhale as you press.',
    mistakes: ['Dropping the dumbbells quickly at the bottom.', 'Bouncing or arching heavily off the bench.', 'Elbows flared at 90°.'],
    warnings: [STOP, 'Start light. When finished, bring the dumbbells to your chest and sit up with them on your thighs rather than dropping them.'],
    regressions: ['Elevated push-up.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['elevated_pushup', 'incline_db_press'],
  }),
  d({
    id: 'incline_db_press', name: 'Incline dumbbell press', difficulty: 2, pattern: 'horizontal_push',
    primary: ['chest'], secondary: ['shoulders', 'triceps'], requires: ['dumbbell', 'incline_bench'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Set an adjustable bench to a low incline you have confirmed is locked. Sit back with a light dumbbell at each shoulder, feet flat.',
    cues: ['Keep shoulder blades set against the bench.', 'Press up and slightly back so the dumbbells finish over your upper chest.', 'Lower under control to upper-chest level.'],
    breathing: 'Inhale down, exhale up.',
    mistakes: ['Using a very steep incline that turns it into a shoulder press.', 'Losing control at the bottom.'],
    warnings: [STOP, 'Confirm the bench angle pin or lock is secure before loading.'],
    regressions: ['Flat dumbbell bench press or elevated push-up.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['db_bench_press', 'elevated_pushup'],
  }),
  d({
    id: 'standing_db_shoulder_press', name: 'Standing dumbbell shoulder press', difficulty: 2, pattern: 'vertical_push',
    primary: ['shoulders'], secondary: ['triceps', 'abs_core'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Stand with feet about hip-width apart, a light dumbbell held at each shoulder, palms facing forward or slightly inward.',
    cues: ['Brace your stomach and squeeze your glutes so your lower back does not arch.', 'Press the dumbbells overhead until arms are nearly straight.', 'Lower with control back to shoulder height.'],
    breathing: 'Exhale as you press, inhale as you lower.',
    mistakes: ['Leaning back and arching the lower back.', 'Pushing the head forward.', 'Using leg drive to bounce the weight.'],
    warnings: [STOP, 'If overhead pressing is uncomfortable, use a pain-free alternative instead.'],
    regressions: ['Seated press with back support, or lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['db_lateral_raise'],
  }),
  d({
    id: 'db_lateral_raise', name: 'Dumbbell lateral raise', difficulty: 1, pattern: 'shoulder_abduction',
    primary: ['shoulders'], secondary: ['traps'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 90, compound: false,
    setup: 'Stand tall with a light dumbbell in each hand at your sides, elbows slightly bent.',
    cues: ['Raise the dumbbells out to the sides, leading with the elbows.', 'Stop around shoulder height.', 'Lower slowly.'],
    breathing: 'Exhale as you raise, inhale as you lower.',
    mistakes: ['Swinging the body.', 'Shrugging the shoulders up.', 'Going heavier than you can control.'],
    warnings: [STOP],
    regressions: ['Lighter weights or a smaller range.'], progressions: ['Add reps first; small load steps only.'],
    alternatives: ['standing_db_shoulder_press'],
  }),
  d({
    id: 'chest_supported_db_row', name: 'Chest-supported dumbbell row', difficulty: 1, pattern: 'horizontal_pull',
    primary: ['back'], secondary: ['biceps', 'shoulders'], requires: ['dumbbell', 'incline_bench'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Set an adjustable bench to a locked incline. Lie face-down with your chest on the pad, a dumbbell hanging in each hand, feet braced on the floor.',
    cues: ['Pull your elbows back toward your hips.', 'Squeeze your shoulder blades together at the top.', 'Lower until your arms are straight.'],
    breathing: 'Exhale as you pull, inhale as you lower.',
    mistakes: ['Lifting the chest off the pad to heave the weight.', 'Shrugging toward the ears.'],
    warnings: [STOP, 'Make sure the bench is stable and the incline locked.'],
    regressions: ['Lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['single_arm_db_row', 'band_row'],
  }),
  d({
    id: 'single_arm_db_row', name: 'Single-arm supported dumbbell row', difficulty: 1, pattern: 'horizontal_pull',
    primary: ['back'], secondary: ['biceps'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: true, defaultReps: [8, 12], restSec: 90, compound: true,
    setup: 'Place one hand (and optionally the same-side knee) on a bench or other stable, sturdy support. Hold a dumbbell in the other hand with the arm straight, back flat.',
    cues: ['Pull the dumbbell toward your hip, elbow close to your side.', 'Avoid twisting your torso.', 'Lower under control.', 'Log each side.'],
    breathing: 'Exhale as you pull, inhale as you lower.',
    mistakes: ['Rotating the torso to lift.', 'Rounding the back.', 'Jerking the weight.'],
    warnings: [STOP, 'Use only a support that cannot slide or tip.'],
    regressions: ['Lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['chest_supported_db_row', 'band_row'],
  }),
  d({
    id: 'band_row', name: 'Band row', difficulty: 1, pattern: 'horizontal_pull',
    primary: ['back'], secondary: ['biceps'], requires: ['band', 'band_anchor'], convention: 'band',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 90, compound: true,
    setup: 'Attach the band to a secure anchor at about chest height. Check the band for nicks or wear. Stand facing the anchor holding the ends, arms straight, with tension in the band.',
    cues: ['Pull the handles toward your lower ribs.', 'Squeeze the shoulder blades together.', 'Return slowly; don\'t let the band snap back.'],
    breathing: 'Exhale as you pull, inhale as you return.',
    mistakes: ['Leaning back to make it easier.', 'Shrugging.'],
    warnings: [STOP, 'Only use a verified secure anchor; never improvise one on a door or furniture that could release. Replace damaged bands.'],
    regressions: ['Step closer to the anchor for less tension.'], progressions: ['Step back or use a heavier band label.'],
    alternatives: ['chest_supported_db_row', 'single_arm_db_row'],
  }),
  d({
    id: 'reverse_fly', name: 'Reverse fly (supported if possible)', difficulty: 1, pattern: 'rear_delt',
    primary: ['shoulders', 'back'], secondary: ['traps'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 90, compound: false,
    setup: 'Preferably lie chest-down on an incline bench. Otherwise hinge forward with a flat back, knees soft. Hold light dumbbells with palms facing each other.',
    cues: ['With a slight bend in the elbows, raise the arms out to the sides.', 'Squeeze between the shoulder blades.', 'Lower slowly.'],
    breathing: 'Exhale as you raise, inhale as you lower.',
    mistakes: ['Using momentum.', 'Rounding the back when unsupported.', 'Forcing range.'],
    warnings: [STOP],
    regressions: ['Lighter weights; use chest support.'], progressions: ['Add reps first.'],
    alternatives: ['band_row', 'chest_supported_db_row'],
  }),
  d({
    id: 'db_shrug', name: 'Dumbbell shrug', difficulty: 1, pattern: 'elevation',
    primary: ['traps'], secondary: ['forearms_grip'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 90, compound: false,
    setup: 'Stand tall with a dumbbell in each hand at your sides.',
    cues: ['Lift your shoulders straight up toward your ears.', 'Pause briefly at the top.', 'Lower under control.'],
    breathing: 'Exhale as you lift, inhale as you lower.',
    mistakes: ['Rolling the shoulders.', 'Bending the elbows to help.'],
    warnings: [STOP],
    regressions: ['Lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['suitcase_carry'],
  }),
  d({
    id: 'db_curl', name: 'Standing supinated dumbbell curl', difficulty: 1, pattern: 'elbow_flexion',
    primary: ['biceps'], secondary: ['forearms_grip'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 90, compound: false,
    setup: 'Stand comfortably with a dumbbell in each hand, palms facing forward as comfortable, shoulders relaxed, upper arms near your ribs.',
    cues: ['Lift by bending the elbows while keeping your torso still.', 'Keep upper arms close to your sides.', 'Lower with control to nearly straight arms.'],
    breathing: 'Breathe naturally; exhale on the lift.',
    mistakes: ['Swinging or jerking the weight.', 'Leaning back or arching the lower back.', 'Letting elbows drift forward.'],
    warnings: [STOP, 'Form here is self-reported; the app does not verify technique with a camera.'],
    regressions: ['Lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['hammer_curl'],
  }),
  d({
    id: 'hammer_curl', name: 'Hammer curl', difficulty: 1, pattern: 'elbow_flexion',
    primary: ['biceps', 'forearms_grip'], secondary: [], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 90, compound: false,
    setup: 'Stand tall holding a dumbbell in each hand with palms facing your body (neutral grip).',
    cues: ['Bend the elbows to lift, keeping palms facing each other.', 'Keep the torso still.', 'Lower slowly.'],
    breathing: 'Exhale as you lift, inhale as you lower.',
    mistakes: ['Swinging.', 'Elbows drifting forward.'],
    warnings: [STOP],
    regressions: ['Lighter load.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['db_curl'],
  }),
  d({
    id: 'supported_triceps_kickback', name: 'Supported triceps kickback', difficulty: 1, pattern: 'elbow_extension',
    primary: ['triceps'], secondary: [], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: true, defaultReps: [10, 15], restSec: 90, compound: false,
    setup: 'Support one hand on a bench or stable surface, back flat. Hold a light dumbbell in the other hand with the upper arm along your side, elbow bent.',
    cues: ['Keep the upper arm still.', 'Straighten the elbow to move the dumbbell back.', 'Return slowly to the bent position.', 'Log each side.'],
    breathing: 'Exhale as you extend, inhale as you return.',
    mistakes: ['Swinging the upper arm.', 'Using too much load to keep the arm still.'],
    warnings: [STOP],
    regressions: ['Lighter load.'], progressions: ['Add reps first.'],
    alternatives: ['band_triceps_pressdown'],
  }),
  d({
    id: 'band_triceps_pressdown', name: 'Standing band triceps pressdown', difficulty: 1, pattern: 'elbow_extension',
    primary: ['triceps'], secondary: [], requires: ['band', 'band_anchor'], convention: 'band',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 90, compound: false,
    setup: 'Attach the band to a secure, high anchor. Stand facing it, holding the band with elbows bent and tucked at your sides.',
    cues: ['Keep elbows pinned to your sides.', 'Push down until arms are straight.', 'Return slowly.'],
    breathing: 'Exhale as you press down.',
    mistakes: ['Elbows drifting forward.', 'Leaning over the band.'],
    warnings: [STOP, 'Only use an appropriate secure anchor. Use the kickback if none is available.'],
    regressions: ['Lighter band or less stretch.'], progressions: ['Heavier band label.'],
    alternatives: ['supported_triceps_kickback'],
  }),
  d({
    id: 'sit_to_stand', name: 'Sit-to-stand / squat to stable support', difficulty: 1, pattern: 'knee_dominant',
    primary: ['quads', 'glutes'], secondary: ['abs_core'], requires: [], convention: 'bodyweight',
    metric: 'reps', unilateral: false, defaultReps: [8, 15], restSec: 90, compound: true,
    setup: 'Stand in front of a sturdy chair, box or bench of known height that will not move. Feet about shoulder-width apart. Record the support height.',
    cues: ['Sit back and down with control until you lightly touch the support.', 'Keep knees tracking in line with your toes.', 'Stand up by pushing through your whole foot.'],
    breathing: 'Inhale as you lower, exhale as you stand.',
    mistakes: ['Dropping onto the seat.', 'Knees collapsing inward.', 'Rising onto the toes.'],
    warnings: [STOP, 'The support must not slide or tip.'],
    regressions: ['Higher support.'], progressions: ['Lower support, then goblet squat.'],
    alternatives: ['goblet_squat', 'supported_split_squat'],
  }),
  d({
    id: 'goblet_squat', name: 'Goblet squat', difficulty: 2, pattern: 'knee_dominant',
    primary: ['quads', 'glutes'], secondary: ['abs_core'], requires: ['dumbbell'], convention: 'total',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Hold one dumbbell vertically against your chest with both hands. Feet about shoulder-width apart, toes slightly out. Log the single dumbbell\'s weight.',
    cues: ['Brace, then sit down between your hips, chest up.', 'Keep knees in line with your toes.', 'Go only as deep as you can with control, then stand.'],
    breathing: 'Inhale down, exhale up.',
    mistakes: ['Heels lifting.', 'Knees caving in.', 'Rounding the back at the bottom.'],
    warnings: [STOP],
    regressions: ['Sit-to-stand to a support.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['sit_to_stand', 'supported_split_squat'],
  }),
  d({
    id: 'supported_split_squat', name: 'Supported split squat', difficulty: 2, pattern: 'knee_dominant',
    primary: ['quads', 'glutes'], secondary: ['hamstrings'], requires: [], convention: 'bodyweight',
    metric: 'reps', unilateral: true, defaultReps: [6, 12], restSec: 90, compound: true,
    setup: 'Stand in a long split stance next to a wall or sturdy support for balance. Back heel lifted. Start with bodyweight only.',
    cues: ['Lower straight down by bending both knees.', 'Keep the front foot flat and the knee in line with the toes.', 'Push through the front foot to rise.', 'Log each side.'],
    breathing: 'Inhale down, exhale up.',
    mistakes: ['Stance too short.', 'Front heel lifting.', 'Pushing off the back foot.'],
    warnings: [STOP, 'Keep a hand on the support until balance is solid.'],
    regressions: ['Smaller range.'], progressions: ['Hold light dumbbells only after bodyweight sets are controlled.'],
    alternatives: ['sit_to_stand', 'goblet_squat'],
  }),
  d({
    id: 'db_romanian_deadlift', name: 'Dumbbell Romanian deadlift', difficulty: 2, pattern: 'hip_hinge',
    primary: ['hamstrings', 'glutes'], secondary: ['back', 'forearms_grip'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'reps', unilateral: false, defaultReps: [8, 12], restSec: 120, compound: true,
    setup: 'Stand with feet hip-width apart, a light dumbbell in each hand in front of your thighs, knees slightly bent.',
    cues: ['Push your hips back while keeping your back flat.', 'Let the dumbbells slide down close to your legs.', 'Stop when you feel a stretch in the back of your legs or your back would start to round.', 'Drive the hips forward to stand tall.'],
    breathing: 'Inhale as you hinge, exhale as you stand.',
    mistakes: ['Rounding the back.', 'Squatting down instead of hinging.', 'Letting the weights drift away from the legs.'],
    warnings: [STOP, 'Learn the hinge with very light weight first.'],
    regressions: ['Hip hinge with no weight, hands on hips.'], progressions: ['Add reps, then the next small verified load.'],
    alternatives: ['goblet_squat'],
  }),
  d({
    id: 'standing_calf_raise', name: 'Standing calf raise', difficulty: 1, pattern: 'calf',
    primary: ['calves'], secondary: [], requires: [], convention: 'bodyweight',
    metric: 'reps', unilateral: false, defaultReps: [10, 15], restSec: 60, compound: false,
    setup: 'Stand with a hand on a wall or stable support for balance, feet hip-width apart on flat ground or the edge of a stable step.',
    cues: ['Rise onto the balls of your feet as high as is comfortable.', 'Pause briefly.', 'Lower slowly.'],
    breathing: 'Breathe steadily.',
    mistakes: ['Bouncing.', 'Rushing the lowering phase.'],
    warnings: [STOP, 'On a step, keep a firm hand on a rail or wall.'],
    regressions: ['Smaller range on flat ground.'], progressions: ['Single-leg, or hold a dumbbell.'],
    alternatives: [],
  }),
  d({
    id: 'incline_plank', name: 'Incline plank', difficulty: 1, pattern: 'core_stability',
    primary: ['abs_core'], secondary: ['shoulders'], requires: [], convention: 'bodyweight',
    metric: 'time', unilateral: false, defaultSeconds: 20, restSec: 60, compound: false,
    setup: 'Place forearms or hands on a stable, higher support (counter, bench or sturdy step). Walk feet back until your body forms a straight line. Record the support used.',
    cues: ['Brace your stomach as if expecting a light poke.', 'Squeeze your glutes.', 'Hold a straight line; stop before your hips sag.'],
    breathing: 'Breathe slowly and steadily; don\'t hold your breath.',
    mistakes: ['Hips sagging.', 'Holding the breath.'],
    warnings: [STOP],
    regressions: ['Higher support or shorter hold.'], progressions: ['Lower support, then a slightly longer hold.'],
    alternatives: ['bird_dog'],
  }),
  d({
    id: 'bird_dog', name: 'Bird dog', difficulty: 1, pattern: 'core_stability',
    primary: ['abs_core'], secondary: ['glutes', 'back'], requires: [], convention: 'bodyweight',
    metric: 'reps', unilateral: true, defaultReps: [6, 10], restSec: 60, compound: false,
    setup: 'Kneel on all fours (only if kneeling is comfortable) with hands under shoulders and knees under hips. A mat or folded towel can help.',
    cues: ['Slowly reach one arm forward and the opposite leg back.', 'Keep the hips level and back flat.', 'Pause, return, then switch.', 'Log each side.'],
    breathing: 'Exhale as you reach, inhale as you return.',
    mistakes: ['Arching the lower back.', 'Rotating the hips.', 'Rushing.'],
    warnings: [STOP, 'Skip this if kneeling or floor pressure is uncomfortable; use the incline plank.'],
    regressions: ['Move only an arm or only a leg.'], progressions: ['Longer pause.'],
    alternatives: ['incline_plank'],
  }),
  d({
    id: 'suitcase_carry', name: 'Suitcase carry', difficulty: 1, pattern: 'carry',
    primary: ['abs_core', 'forearms_grip'], secondary: ['traps'], requires: ['dumbbell'], convention: 'per_dumbbell',
    metric: 'time', unilateral: true, defaultSeconds: 30, restSec: 60, compound: true,
    setup: 'Clear a walking path. Hold one light dumbbell at your side.',
    cues: ['Stand tall; don\'t lean toward or away from the weight.', 'Walk slowly with controlled steps.', 'Switch hands and repeat. Log each side.'],
    breathing: 'Breathe steadily while walking.',
    mistakes: ['Leaning sideways.', 'Shrugging the loaded shoulder.'],
    warnings: [STOP, 'Keep the path clear of trip hazards; set the weight down with control.'],
    regressions: ['Lighter weight or shorter duration.'], progressions: ['Longer duration, then the next small verified load.'],
    alternatives: ['db_shrug', 'incline_plank'],
  }),
];

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const getExercise = (id: string): ExerciseDefinition | undefined => BY_ID.get(id);

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: 'Chest', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', traps: 'Traps',
  back: 'Back / lats', abs_core: 'Abs / core', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings',
  calves: 'Calves', forearms_grip: 'Forearms / grip',
};

export const PATTERN_LABEL: Record<Pattern, string> = {
  horizontal_push: 'Horizontal push', vertical_push: 'Vertical push', horizontal_pull: 'Horizontal pull',
  shoulder_abduction: 'Shoulder raise', rear_delt: 'Rear delt', elevation: 'Shrug', elbow_flexion: 'Curl',
  elbow_extension: 'Triceps extension', knee_dominant: 'Squat / knee', hip_hinge: 'Hip hinge', calf: 'Calf',
  core_stability: 'Core stability', carry: 'Carry',
};
