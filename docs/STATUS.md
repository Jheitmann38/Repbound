# Status

**Current version:** 0.3.0-alpha.1 (branch `phase3-xp-ledger`, not deployed) · **Phase:** 3 in progress (XP ledger + quests done) · **Updated:** 2026-12-20

## Resume here
- Phase 3, part 1 is built on branch `phase3-xp-ledger`: idempotent XP ledger, levels/ranks, the approved nine-quest catalog, quest inputs and the Character screen. **Not merged or deployed**: waiting for owner/product review.
- Product lead to decide the open conflicts below, then: achievements metadata, avatar cosmetic tiers (§8) and the Progress dashboard (§9). Read `TASKS.md` Phase 3.
- Live app (still 0.2.0): https://jheitmann38.github.io/Repbound/ (gh-pages branch).
- Live app: https://jheitmann38.github.io/Repbound/ (gh-pages branch). Installed phones get an "Update now" banner (hidden during a workout).
- Owner to check on a real iPhone: the Phase 2 beta steps in `TESTING.md` (check-in → plan → guided workout → effort → finish → Next time).

## Phase 3, part 1: XP ledger and quests (2026-12-20)
- `src/domain/game/` is pure: `buildLedger(data)` derives every event from raw records each time. XP is **never stored**, so restarts, edits, deletes and imports just recompute, and deterministic event IDs (`workout:<date>`, `weekly:<week>`, `technique:<exercise>`, `checkin:<date>`, `quest:<id>`) make duplicates impossible.
- XP (spec §8 proposal, rules `game-1.0.0`): completed workout 100, partial (ended early) 40, one credited session per local day (completed beats partial, then earliest); stopped sessions and sessions with no eligible sets earn 0; technique checklist 20 per exercise; weekly target reached 100 per week; recovery check-in 25 per day unless a workout is credited that day; quests 50–150 once per ID. Level = floor(XP/500)+1. No XP is ever taken for rest or missed days.
- Eligible set = logged, not a warm-up, not pain-flagged, and its movement wasn't pain-stopped. Load and volume never change XP.
- The coach never reads the game module, and quests never change plans (unit-tested).
- New raw inputs (schema v3, all optional): exercise **learning checklist** (3 ticks + "Mark as learned", undoable), **Confirm my equipment / I have no equipment** in Settings, **"Form felt clean"** chip on the effort row (last working set), **recovery check-in** recorded when the readiness check gives the recovery tier, **weekly-target history** so target changes apply forward only.

### Implementation conflicts for the product lead (catalog vs spec/app)
1. **"Completed sessions" (milestones, clean form, PR quest):** the app has completed / ended early (partial) / stopped. Built: completed **and** partial count when they have an eligible set; stopped doesn't. Rationale: spec gives partial credit for safe stops. Strict "completed only" is a one-line change.
2. **Weekly challenge vs weekly consistency:** "carrying progress across weeks" makes "At Your Pace" a count of credited days that reaches the weekly target's minimum (e.g. 2) at any pace, so it usually completes on the 2nd credited day. Spec's separate 100 XP/week consistency award is also built. Confirm this is intended or define the challenge differently.
3. **Flexible target threshold:** XP uses the target's **minimum** (2 of "2–3"). The Phase 2 Today card's "met" flag uses the **maximum**. Not changed (coach code); the two should agree.
4. **"Recovery day recommended by your plan":** the app has no scheduled recovery days. Built: a check-in counts when the readiness check gives the recovery tier (very low energy). "Recovery instead" chosen by the user and "unwell → rest" do not count (no reward for illness). Confirm.
5. **Pain-stopped movements:** sets logged before a pain report aren't individually flagged. Built: the whole movement is excluded (same as PRs). Conservative.
6. **PR quest "planned working set":** built as working sets within the movement's target set count (extras beyond it excluded), any session source, not only coach plans. "Reps in reserve" = 1, 2–3 or 4+. "Never load alone" = heavier-load-only records (max load) don't count; reps at the same load, bodyweight reps and hold time do.
7. **"Calibrated exercise variant":** built as: done in an earlier finished session, or a practice set of it in the same session. Not read from coach confidence (keeps quests independent of coaching).
8. **Form self-report** exists only on the last working set (where effort is asked). Clean-form and PR quests can only count that set. Adding it to every set is a UI change.
9. **Technique 20 XP vs "First Look" 50 XP:** both are awarded for the first learned movement (spec rule + quest). Confirm stacking.

## Owner decisions for Phase 2 (2026-12-20)
- Effort ("reps left") is asked **only on the last working set** of each movement, with a small **flag icon** to mark a set you couldn't finish. Practice sets get Easy / 2–3 left / Very hard feedback.
- Weekly target: the user chooses (onboarding step + Settings + Today card). ★ recommendation by experience: new/unsure/returning → 2–3 a week (flexible), some experience → 3 a week; 4 a week offered for experienced lifters.
- Recommended sessions open in **Guided** view; manual sessions keep the list view. The toggle works mid-workout.

## Coach rules implemented (rules `coach-1.0.0`)
- Readiness tiers: normal / limited (skipped → hold loads) / reduced (poor sleep, low energy, general pain → hold loads, one set less) / recovery (very low energy) / stop (unwell → rest advice, no plan). Strong soreness or pain in an area excludes movements whose primary muscles are there.
- Planner: alternating full-body Workout A/B (press, row, squat or hinge, core, then accessories), priority muscle groups move matching accessories forward, beginners get easier variations first, familiar exercises repeat. Equipment, restrictions and pain flags filter candidates.
- Time: honest estimate (warm-up, setup, work, every rest). Fitting drops accessories, then sets; never rest. 10/15-minute short sessions; "doesn't quite fit" is stated, not hidden.
- Calibration: unknown movements start with a light practice set at the lightest **listed** weight (or "pick a light weight" when settings are unsure). Practice feedback can suggest the next listed weight only if it's a small step.
- Double progression (§6.3): increase load only when every set hit the top of the range with 2+ reps left on a normal-readiness day; large jumps (> 10% or > 5 lb per dumbbell, stricter wins) → keep building reps and offer the heavier weight as a labelled choice; max listed load → reps; below range → next lighter listed weight; near-failure, unfinished or unknown effort → hold; incomplete data or mixed loads → no progression; poor-sleep sessions aren't counted as lost strength; 3-exposure plateau → hold and review prompt.
- Bodyweight / bands / time (§6.4): reps or seconds only, setup note carried forward, "try a harder setup when comfortable" (never automatic), bands never get a force value, holds +5 s steps; unilateral uses the weaker side.
- Schedule (§6.5): training days counted by local date; no make-up volume; "trained yesterday" note; 14+ days off → lighter, shorter return session.
- Pain: a pain report stops the movement, adds a "pain reported" entry to Movements to avoid, and the coach leaves it out until the user clears it in Settings.
- PRs from comparable working sets only (no warm-ups, practice, unfinished or pain sets; first exposure is a baseline; per side). Shown on the finished workout with "Next time" suggestions.

## Deviations from the spec (with reasons)
- Plateau: the coach holds and prompts a review; it doesn't reduce volume automatically (spec says "consider"; a silent cut would be a new prescription).
- Readiness pain takes body areas, not a movement list, to keep the sheet compact. Movement-level pain is handled by **Report pain** during the workout.
- The calibration "exploratory set" is a suggestion to use the next listed weight for the working sets, not an extra set, to keep sessions short.
- Upper/lower splits are not offered yet (the spec defers them until consistency supports it).
- A 10-minute calibration session estimates ~11 minutes; it's labelled as slightly over rather than cutting rest.
- Q14: there are no body metrics yet (Phase 3). The coach takes no body-composition input at all; a test proves extra profile fields don't change plans.
- PRs appear on the workout summary; the Progress dashboard with PR lists and charts is Phase 3.

## Test results, Phase 3 part 1 (2026-12-20, build sandbox)
- Typecheck: pass (strict) · Unit: 77/77 (57 earlier + 20 game) · Build: pass · Privacy audit: pass
- E2E (headless Chromium, phone viewport, not iOS Safari): 12/12, including Character: learning checklist, equipment confirm, XP unchanged after reload; recovery check-in on a workout day not awarded.
- One e2e run in the sandbox timed out across the board and passed unchanged on the next 4 runs (sandbox load); watch for it.
- Not yet checked on a real iPhone.

## Test results, Phase 2 (2026-12-20, build sandbox)
- Typecheck: pass (strict)
- Unit: 57/57 pass (23 Phase 1 + 34 Phase 2: coach Q01–Q14, Q16, Q20, Q23, Q25, Q26, PRs, migration)
- Build: pass (JS ~327 KB min, CSS ~17 KB)
- Privacy audit: pass
- E2E (headless Chromium, phone viewport, **not iOS Safari**): 11/11 pass, including check-in → plan → guided practice set + effort + flag → list switch (same sets) → reload resume → finish with Next time; 10-minute short/recovery/unwell paths
- Real iPhone: Phase 1 checks passed (owner, 2026-12-20). **Phase 2 not yet checked on device.**

## Known gaps / limitations
- No lockfile and no ESLint yet (no npm registry access in the build sandbox; see ADR-8). `npm run check` has no lint step.
- Exercise instructions are unreviewed drafts; no images or videos.
- Coach thresholds are conservative design defaults, not validated personal prescriptions.
- Guided view doesn't remember an "effort" question after an app restart; the answer can still be given in list view.
- Service-worker update flow (0.1.0 → 0.2.0) is the first real two-version update; verify the "Update now" banner on the iPhone.
- The rest timer can't alert in the background on iOS; it shows "Rest done" when you return.
- Import is replace-only (no merge) by design for V1.

## Changelog
### 0.3.0-alpha.1 (2026-12-20, branch only)
- Phase 3 part 1: idempotent XP ledger, levels and ranks, approved nine-quest catalog, Character screen, learning checklist, equipment confirmation, "Form felt clean", recovery check-ins. Schema v3 (additive); v1/v2 backups still import.
### 0.2.0 (2026-12-20)
- Phase 2: coach engine (readiness, planner, calibration, double progression with load-jump guardrail, bodyweight/band/time/unilateral rules, breaks, pain exclusions), guided mode sharing the session with list mode, last-set effort with "couldn't finish" flag, swap with safe substitutes, weekly target, records (PRs) and Next-time suggestions. Schema v2 (additive), v1 backups still import.
### 0.1.0 (2026-12-20)
- Phase 1 foundation: PWA shell, onboarding, equipment profiles, 22-exercise library, manual builder and set logging, rest timer, pain stop, history, backup/restore, settings, privacy audit, unit and e2e tests.
