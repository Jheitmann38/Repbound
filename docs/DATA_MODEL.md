# Data model (schema v1)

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

## Backup format
```json
{ "format": "repbound-backup", "schemaVersion": 1, "appVersion": "0.1.0", "libraryVersion": 1,
  "createdAt": "ISO", "data": { "profile": {}, "settings": {}, "equipment": [], "sessions": [] } }
```
Validation (`src/domain/backup.ts`): format, supported schema (≤ current), timestamps, statuses, numeric fields, units, duplicate IDs, at most one in-progress session. Import is **replace-only** in V1, previewed and confirmed, then applied in one transaction.

## Migration policy
Bump `SCHEMA_VERSION` and the IndexedDB version together. Add an upgrade step in `db.ts` and a backup migration in `parseBackup`. Never delete user stores. Test with an old-version fixture.
