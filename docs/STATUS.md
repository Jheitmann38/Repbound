# Status

**Current version:** 0.2.0 · **Phase:** 2 complete (coaching engine & guided training) · **Updated:** 2026-12-20

## Resume here
- Next step: **Phase 3: character progression & progress dashboard** (spec §8–9, Prompt 3 in `SPEC.md` §12). Read `TASKS.md` Phase 3.
- Live app: https://jheitmann38.github.io/Repbound/ (gh-pages branch). Installed phones get an "Update now" banner (hidden during a workout).
- Owner to check on a real iPhone: the Phase 2 beta steps in `TESTING.md` (check-in → plan → guided workout → effort → finish → Next time).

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

## Test results (2026-12-20, build sandbox)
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
### 0.2.0 (2026-12-20)
- Phase 2: coach engine (readiness, planner, calibration, double progression with load-jump guardrail, bodyweight/band/time/unilateral rules, breaks, pain exclusions), guided mode sharing the session with list mode, last-set effort with "couldn't finish" flag, swap with safe substitutes, weekly target, records (PRs) and Next-time suggestions. Schema v2 (additive), v1 backups still import.
### 0.1.0 (2026-12-20)
- Phase 1 foundation: PWA shell, onboarding, equipment profiles, 22-exercise library, manual builder and set logging, rest timer, pain stop, history, backup/restore, settings, privacy audit, unit and e2e tests.
