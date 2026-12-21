# Data model (schema v6)

Source of truth: `src/domain/types.ts`. Everything is stored locally in IndexedDB `repbound`.

| Store | Records |
|---|---|
| `meta` | `Profile` (`id: 'profile'`), `Settings` (`id: 'settings'`), measurements (`id: 'measurements'`, v5) |
| `equipment` | `EquipmentProfile` (one is `active`) |
| `sessions` | `Session` (draft / in_progress / partial / completed / abandoned) |

Key rules:
- **Profile**: onboarding status/step, experience, goals, priority groups, typical minutes, restrictions (neutral "movement to avoid" notes; never diagnoses). No names, DOB or health history.
- **EquipmentProfile.items**: fixed dumbbell weights; adjustable dumbbells with exact verified `settings` or `'unsure'` (never inferred); bench (adjustable / verified incline); bands (label + secure-anchor flag, no force conversion); supports.
- **Session**: `dateKey` = local calendar date in the stored IANA `timezone` at start; `restTimer.endsAt` is an absolute epoch ms; `exercises[]` → `ExerciseInstance` → `sets[]`.
- **SetRecord**: `type` practice/warmup/working, optional `side` (left/right/both), `load {value, unit}` as entered, `convention` per_dumbbell/total/bodyweight/band, reps **or** seconds, `completed`/`completedAt`, optional `rir`, `pain`.
- Finishing a session drops uncompleted sets; status records whether the plan was finished. A pain-stopped exercise is kept with `painStopped: true`.
- Only one `in_progress` session at a time.

### Added in schema v2 (Phase 2, all optional, so v1 data is valid as-is)
- **Profile**: `weeklyTarget {min,max}` (user's choice), `painReviews {exerciseId: ISO}` (when a pain-flagged movement was cleared). `Restriction.source` = `user` | `pain`.
- **Session**: `source` `manual` | `coach`; `mode` `guided` | `list` (same record either way); `readiness` (sleep/energy/soreness/pain/unwell or `skipped`); `plan` (rules version, kind, template A/B/R, minutes available, estimate, reason codes, exercises dropped for time).
- **ExerciseInstance.coach**: snapshot of the recommendation (action, reason codes, confidence, recommended/optional load, rules version), so history shows what was advised and why.
- **SetRecord.incomplete**: the user couldn't finish the set. `rir` is asked on the last working set and as practice-set feedback.
- **Derived, not stored**: calibration confidence, PRs, next-time recommendations, weekly status. All recomputed from raw sets by `src/domain/coach`.

### Added in schema v3 (Phase 3, all optional)
- **Profile**: `learned {exerciseId: ISO}` (user ticked the learning checklist), `equipmentConfirmation {at, noEquipment}`, `checkIns[] {id, at, dateKey, timezone, recommended: 'recovery', source?: 'readiness' | 'user'}` (one saved per day; unwell → rest is never recorded), `weeklyTargetHistory[] {fromDateKey, target}` (a target saved before history existed is recorded from `2026-12-20`).
- **SetRecord.form**: `'clean'` when the user reports clean form. Self-reported, never proof.
- **Derived, not stored**: the XP ledger, level, rank and quest status (`src/domain/game`). IndexedDB version unchanged.

### Added in schema v4 (Phase 3 Part 2B, optional)
- **Profile.avatar** `{ hidden: number[] }`: cosmetic tiers (1–10) the user chose to hide. Absent = every unlocked piece shown. Unlocks are derived from XP, never stored. Validation checks the shape; unknown tier numbers are ignored when shown.
- **Derived, not stored**: avatar tier, aura, and muscle-group training effort (`src/domain/game/avatar.ts`, `effort.ts`).

### Added in schema v5 (Progress dashboard, optional)
- **AppData.measurements** `Measurement[]`, stored as one `meta` record `{ id: 'measurements', entries }` (IndexedDB version unchanged, so older builds can still open the database). Each: `id`, `kind` (`body_weight` | `body_fat` | `lean_mass`), `value`, `unit` (lb/kg for weight and lean mass, % for body fat; as entered), `dateKey` (date measured, not in the future), `timezone`, `method` (`scale` | `smart_scale_bia` | `handheld_bia` | `calipers` | `dexa` | `other`, allowed per kind), `source: 'manual'`, optional `note` (≤200), `createdAt`, `updatedAt`. Never inferred or derived; read only by the Progress screen.
- **Derived, not stored**: weekly consistency and exercise records (`src/domain/progress`).

### Added in schema v6 (relay 034, optional)
- **ExerciseInstance.form**: `'clean' | 'breakdown'`, the user's own report for every working set of that movement in that workout (both sides). Absent = not reported. Breakdown wins over per-set clean ticks; it blocks progression and excludes the movement from records and clean awards. See `src/domain/form.ts`.

## Backup format
```json
{ "format": "repbound-backup", "schemaVersion": 6, "appVersion": "0.3.0", "libraryVersion": 1,
  "createdAt": "ISO", "data": { "profile": {}, "settings": {}, "equipment": [], "sessions": [], "measurements": [] } }
```
Validation (`src/domain/backup.ts`): format, supported schema (≤ current), timestamps, statuses, numeric fields, units, duplicate IDs, at most one in-progress session. Import is **replace-only** in V1, previewed and confirmed, then applied in one transaction.

## Migration policy
- v5 → v6: additive only (`ExerciseInstance.form`); older backups import as not reported. A v6 backup is refused by older app versions.
- v4 → v5: additive only (`measurements`); older backups import with an empty list. A v5 backup is refused by older app versions.

Bump `SCHEMA_VERSION` for any record change, and the IndexedDB version only when stores or indexes change. Add an upgrade step in `db.ts` and a migration in `migrateData` (`backup.ts`). Never delete user stores. Test with an old-version fixture.
- v3 → v4: additive only (`profile.avatar`); older backups import with defaults. A v4 backup is refused by older app versions (newer schema).
- v2 → v3: additive only; backup validation checks the new fields. XP is recomputed after import.
- v1 → v2: additive only. IndexedDB version stays 1 (no store changes). `loadAll` and `migrateData` default `source` to `manual`; nothing else is rewritten. Unit test: a v1 backup imports and migrates.
