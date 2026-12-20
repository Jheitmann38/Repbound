// Core data model for Repbound Phase 1. See docs/DATA_MODEL.md.
// Raw records only; derived data (PRs, XP) arrives in later phases.

export const SCHEMA_VERSION = 1;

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
  pain?: boolean;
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
  sets: SetRecord[];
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
  source: 'manual';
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
}

export interface AppData {
  profile: Profile;
  settings: Settings;
  equipment: EquipmentProfile[];
  sessions: Session[];
}
