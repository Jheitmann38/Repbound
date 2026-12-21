// Core data model for Repbound. See docs/DATA_MODEL.md.
// Raw records only; derived data (PRs, calibration state, recommendations) is computed by src/domain/coach.

/** v2 (Phase 2), v3 (Phase 3), v4 (Phase 3 Part 2B), v5 (Progress dashboard) and v6 (movement form report) are additive, so older data and backups load unchanged. */
export const SCHEMA_VERSION = 6;

export type Unit = 'lb' | 'kg';

export type MuscleGroup =
  | 'chest' | 'shoulders' | 'biceps' | 'triceps' | 'traps' | 'back'
  | 'abs_core' | 'glutes' | 'quads' | 'hamstrings' | 'calves' | 'forearms_grip';

export type Experience = 'new' | 'some' | 'returning' | 'unknown';

export type GoalId = 'muscle' | 'strength' | 'balanced' | 'consistency' | 'composition_tracking';

export interface Restriction {
  id: string;
  /** Exercise to avoid. Neutral record, never a diagnosis. */
  exerciseId?: string;
  /** 'pain' when added automatically by a pain report during a workout. */
  source?: 'user' | 'pain';
  /** Optional free-text body region or movement description entered by the user. */
  note?: string;
  createdAt: string;
}

export interface Profile {
  id: 'profile';
  createdAt: string;
  updatedAt: string;
  onboarding: { status: 'not_started' | 'in_progress' | 'skipped' | 'complete'; step: number };
  experience: Experience;
  goals: GoalId[];
  priorityGroups: MuscleGroup[];
  /** Typical session length in minutes, if the user chose one. */
  sessionMinutes?: number;
  restrictions: Restriction[];
  /** Planned sessions per week the user chose, as a flexible range. Undefined until asked. */
  weeklyTarget?: { min: number; max: number };
  /** When the user last cleared a pain-flagged movement (exerciseId -> ISO time). Pain reports after this still exclude it. */
  painReviews?: Record<string, string>;
  // ---- v3 (Phase 3): raw records the game ledger reads. XP itself is never stored; it is derived.
  /** Exercises whose learning checklist the user marked complete themselves (exerciseId -> ISO time). */
  learned?: Record<string, string>;
  /** The user confirmed their equipment list, or explicitly chose "no equipment". */
  equipmentConfirmation?: { at: string; noEquipment: boolean };
  /** Recovery check-ins: recommended by the readiness check or chosen by the user ("Recovery instead"). */
  checkIns?: CheckIn[];
  /** When the weekly target changed, so past weeks keep the target that applied then (prospective changes). */
  weeklyTargetHistory?: { fromDateKey: string; target: { min: number; max: number } }[];
  // ---- v4 (Phase 3 Part 2B)
  /** Avatar cosmetic choices. Absent = every unlocked piece is shown. */
  avatar?: AvatarPrefs;
}

/** Cosmetic tiers (1–10) the user chose to hide. Unlocks come from XP and are never stored. */
export interface AvatarPrefs {
  hidden: number[];
}

export interface CheckIn {
  id: string;
  at: string;
  /** Local training date of the check-in. */
  dateKey: string;
  timezone: string;
  /** A recovery day. Unwell → rest is never recorded (no reward for illness). */
  recommended: 'recovery';
  /** 'readiness': the check-in gave the recovery tier. 'user': the user chose "Recovery instead". Absent = 'readiness'. */
  source?: 'readiness' | 'user';
}

export interface Settings {
  id: 'settings';
  unit: Unit;
  theme: 'dark' | 'light';
  reduceMotion: boolean;
  defaultRestSec: number;
  /** ISO time of the last export the user completed (download or share). */
  lastExportAt?: string;
  /** Result of navigator.storage.persist(), if requested. */
  storagePersisted?: boolean | null;
}

export type EquipmentItem =
  | { id: string; kind: 'dumbbell_fixed'; unit: Unit; weights: number[] }
  | {
      id: string;
      kind: 'dumbbell_adjustable';
      unit: Unit;
      /** Max per dumbbell if known. */
      maxPerDumbbell?: number;
      /** Exact settings the user verified, or 'unsure'. Never inferred. */
      settings: number[] | 'unsure';
    }
  | { id: string; kind: 'bench'; adjustable: boolean; inclineAvailable: boolean }
  | { id: string; kind: 'band'; label: string; anchorAvailable: boolean }
  | { id: string; kind: 'support'; label: string };

export interface EquipmentProfile {
  id: string;
  name: string;
  location: 'home' | 'gym' | 'other';
  active: boolean;
  items: EquipmentItem[];
  createdAt: string;
  updatedAt: string;
}

export type SessionStatus = 'draft' | 'in_progress' | 'partial' | 'completed' | 'abandoned';
export const SESSION_STATUSES: SessionStatus[] = ['draft', 'in_progress', 'partial', 'completed', 'abandoned'];

export type SetType = 'practice' | 'warmup' | 'working';
export type Side = 'left' | 'right' | 'both';
export type LoadConvention = 'per_dumbbell' | 'total' | 'bodyweight' | 'band' | 'none';
export type RirBand = '4+' | '2-3' | '1' | '0' | 'unknown';

export interface SetRecord {
  id: string;
  type: SetType;
  side?: Side;
  /** Load exactly as entered. Canonical comparisons convert units; the raw value is never rewritten. */
  load?: { value: number; unit: Unit };
  convention: LoadConvention;
  bandLabel?: string;
  reps?: number;
  seconds?: number;
  completed: boolean;
  completedAt?: string;
  rir?: RirBand;
  /** The user couldn't finish this set as planned (ran out of reps or had to stop early). */
  incomplete?: boolean;
  pain?: boolean;
  /** v3: the user's own report that form felt clean on this set. Self-reported, never proof of technique. */
  form?: 'clean';
  note?: string;
}

export interface ExerciseInstance {
  id: string;
  exerciseId: string;
  targetSets: number;
  targetRepsMin?: number;
  targetRepsMax?: number;
  targetSeconds?: number;
  restSec: number;
  note?: string;
  /** Set when the user reports pain on this movement: no more sets are logged for it this session. */
  painStopped?: boolean;
  /**
   * v6: the user's own form report for every working set of this movement in this workout (both sides).
   * 'breakdown' blocks progression and records; 'clean' is explicit clean evidence. Absent = not reported.
   */
  form?: 'clean' | 'breakdown';
  sets: SetRecord[];
  /** Coach recommendation this instance was built from (absent for manually added exercises). */
  coach?: InstanceAdvice;
}

/** Stored snapshot of the coach's advice so history shows what was recommended and why. */
export interface InstanceAdvice {
  rulesVersion: string;
  action: string;
  reasons: string[];
  confidence: 'unverified' | 'calibrating' | 'established';
  recommendedLoad?: { value: number; unit: Unit };
  /** A larger available load the user may choose instead (labelled; never automatic). */
  optionalLoad?: { value: number; unit: Unit };
}

export type SleepLevel = 'good' | 'okay' | 'poor';
export type EnergyLevel = 'ready' | 'low' | 'very_low';
export type SorenessLevel = 'none' | 'mild' | 'strong';

/** Self-reported check before a session. Simple tiers only: no recovery score, no diagnosis. */
export interface Readiness {
  at: string;
  skipped: boolean;
  sleep?: SleepLevel;
  energy?: EnergyLevel;
  soreness?: SorenessLevel;
  sorenessRegions?: MuscleGroup[];
  pain?: boolean;
  painRegions?: MuscleGroup[];
  painExerciseIds?: string[];
  /** User reported feeling unwell or worrying symptoms. The coach recommends stopping, never training. */
  unwell?: boolean;
}

export interface RestTimer {
  /** Absolute epoch ms. Remaining time is always computed from the clock, never counted in the background. */
  endsAt: number;
  durationSec: number;
  exerciseInstanceId?: string;
}

export interface Session {
  id: string;
  title: string;
  source: 'manual' | 'coach';
  status: SessionStatus;
  /** Local training date (YYYY-MM-DD) in `timezone` when the session started (or was created). */
  dateKey: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  endedAt?: string;
  endReason?: string;
  equipmentProfileId?: string;
  exercises: ExerciseInstance[];
  restTimer?: RestTimer | null;
  notes?: string;
  /** Workout view the user last used. Both views edit the same session record. */
  mode?: 'guided' | 'list';
  readiness?: Readiness;
  /** Plan metadata when the coach generated the session. */
  plan?: SessionPlanMeta;
}

export interface SessionPlanMeta {
  rulesVersion: string;
  kind: 'standard' | 'short' | 'recovery' | 'return';
  template: 'A' | 'B' | 'R';
  minutesAvailable: number;
  estimateMin: number;
  reasons: string[];
  /** Exercises dropped to fit the time budget (rest periods are never compressed). */
  dropped: string[];
}

// ---- v5 (Phase 3 Progress dashboard): optional body measurements, entered by the user only.

export type MeasurementKind = 'body_weight' | 'body_fat' | 'lean_mass';
/** How the value was obtained. Body fat and lean mass are always estimates, whatever the method. */
export type MeasurementMethod = 'scale' | 'smart_scale_bia' | 'handheld_bia' | 'calipers' | 'dexa' | 'other';
export type MeasurementUnit = 'lb' | 'kg' | '%';

/**
 * One raw measurement exactly as the user entered it. Never inferred or derived from other entries
 * (e.g. lean mass is never computed from weight and body fat). Read only by the Progress screen:
 * the coach, XP ledger, quests and avatar never see these.
 */
export interface Measurement {
  id: string;
  kind: MeasurementKind;
  value: number;
  /** lb/kg for body weight and lean mass, % for body fat. Stored as entered; display converts. */
  unit: MeasurementUnit;
  /** Local calendar date the measurement was taken (YYYY-MM-DD), chosen by the user. */
  dateKey: string;
  timezone: string;
  method: MeasurementMethod;
  /** Where the record came from. Only manual entry exists: the app has no device integrations. */
  source: 'manual';
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppData {
  profile: Profile;
  settings: Settings;
  equipment: EquipmentProfile[];
  sessions: Session[];
  /** v5: optional body measurements (empty unless the user adds some). */
  measurements: Measurement[];
}
