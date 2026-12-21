# Data model (schema v3)

Source of truth: `src/domain/types.ts`. Everything is stored locally in IndexedDB `repbound`.

| Store | Records |
|---|---|
| `meta` | `Profile` (`id: 'profile'`), `Settings` (`id: 'settings'`) |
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

## Backup format
```json
{ "format": "repbound-backup", "schemaVersion": 3, "appVersion": "0.3.0", "libraryVersion": 1,
  "createdAt": "ISO", "data": { "profile": {}, "settings": {}, "equipment": [], "sessions": [] } }
```
Validation (`src/domain/backup.ts`): format, supported schema (≤ current), timestamps, statuses, numeric fields, units, duplicate IDs, at most one in-progress session. Import is **replace-only** in V1, previewed and confirmed, then applied in one transaction.

## Migration policy
Bump `SCHEMA_VERSION` for any record change, and the IndexedDB version only when stores or indexes change. Add an upgrade step in `db.ts` and a migration in `migrateData` (`backup.ts`). Never delete user stores. Test with an old-version fixture.
- v2 → v3: additive only; backup validation checks the new fields. XP is recomputed after import.
- v1 → v2: additive only. IndexedDB version stays 1 (no store changes). `loadAll` and `migrateData` default `source` to `manual`; nothing else is rewritten. Unit test: a v1 backup imports and migrates.
