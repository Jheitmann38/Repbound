# Task checklist

## Phase 1: Foundation ✅ (v0.1.0)
- [x] PWA shell: manifest, icons, versioned service worker, offline shell, hash routing, base-path safe
- [x] Original visual system: dark charcoal + warm gold, light mode, reduce motion, 44px+ targets, safe areas, focus states
- [x] 5-tab navigation (Today, Train, Progress, Character placeholder, Settings)
- [x] Onboarding: optional, skippable, resumable, autosaved per answer; privacy notice
- [x] Equipment profiles: fixed/adjustable dumbbells (exact settings or "unsure"), bench/incline, bands (label + anchor), supports; multiple profiles, active switch
- [x] Exercise library: 22 V1 exercises with full plain-text content (draft, review pending)
- [x] Manual workout builder (add/reorder/remove, sets, rep/time targets, rest) and draft persistence
- [x] Set logging: prefilled copy-forward, warm-up/working/practice, per-side, reps or seconds, known-load warning, complete/undo
- [x] Rest timer from absolute end time; ±15s/skip
- [x] Pain stop per movement; restricted-movement warnings with safe alternatives
- [x] Finish as complete / ended early / stopped; history by week; session detail; delete
- [x] Backup export (share sheet / download), validated import with preview, atomic replace, delete all, persistent storage request
- [x] Tests: unit + e2e + privacy audit

## Phase 2: Coaching engine & guided training ✅ (v0.2.0)
- [x] Versioned, pure, explainable coach (reason codes, rule version, inputs) per spec §6
- [x] Readiness sheet (sleep/energy/soreness/pain/unwell) at session start; one-tap "All good"; skipped = conservative
- [x] Beginner calibration (practice set feedback, confidence states)
- [x] Session planner: A/B full-body patterns, priority groups, time budget with honest estimates, drop accessories not rest
- [x] Double progression table (§6.3) incl. load-jump guardrail, max-load and plateau rules
- [x] Bodyweight/unilateral/band/time progression (§6.4); rescheduling/missed days/breaks (§6.5)
- [x] Guided mode sharing the same session state as list mode (Q16)
- [x] Effort capture on the last set + "couldn't finish" flag; PR computation (comparable sets only)
- [x] Weekly target chosen by the user with experience-based recommendation
- [x] Tests: Q01–Q14, Q16–Q17, Q20, Q23, Q25–Q26

## Hotfix 0.3.0-alpha.3: updates (deployed 2026-12-21)
- [x] Root cause: load-only checks, lost one-shot announcement, banner hidden by open workout, HTTP-cached precache
- [x] Update store from registration state; checks on launch / foreground / online; cache: 'reload' precache
- [x] Safe apply: SKIP_WAITING, controllerchange timeout, one reload, loop guard, result message after reload
- [x] Force update incl. re-register path (shell caches only); restart; blocked during active workout
- [x] Hidden developer menu (5 taps / 3 s), diagnostics copy without personal data
- [x] Recovery procedure for 0.2.0 / 0.3.0-alpha.2 installs (`DEPLOY.md`)
- [x] Tests: 8 e2e between two real builds; old published builds → new verified with `scripts/verify-legacy-upgrade.mjs`
- [x] Product QA (conditional pass) and fixes: Windows paths, app-only privacy test, legacy save wait
- [x] Owner: iPhone check after deploy (installed build matches server, history intact; 2026-12-21)

## Phase 3: Character & progress (approved for 0.3.0-alpha.4)
- [x] Idempotent XP ledger (§8): derived from raw records, deterministic event IDs (ID, source, timestamp, rule version `game-1.1.0`, amount, eligibility); workout 100 / partial 40 capped at one credited session per day; technique checklist 20 per variant; weekly target 100 per week; recovery check-in 25 per day (excluded by a credited workout that day)
- [x] Levels (floor(XP/500)+1) and ranks Recruit → Ascendant
- [x] Approved nine-quest catalog integrated (`src/domain/game/catalog.ts`, version `quests-2026-12-20-r2`), each awarded once per ID
- [x] Raw inputs for quests (schema v3, additive): learning checklist, equipment confirmation / "no equipment", "Form felt clean" on the effort row, recovery check-ins (readiness-recommended or "Recovery instead"), weekly-target history (changes apply forward)
- [x] Character screen: rank, level, XP bar, quest progress, recent XP; avatar/cosmetics labelled as not built
- [x] Tests: eligibility, duplicate prevention (rebuild, reorder, restart, edit, re-import, renamed copies), recovery conflicts, milestone thresholds, breaks, PR quest exclusions, coach independence, v3 backup validation; e2e character flow with reload
- [x] Product decisions applied (`STATUS.md`): credited sessions, minimum target everywhere, user-chosen recovery check-ins, PR quest clarifications (timed holds excluded), calibration from valid exposures only, forward-only target changes; regression tests added; merged to `main`
- [x] Part 2A (`relay-dev`, approved at eac5199): achievement metadata, earned/locked states with unlock requirements, four skill-tree branches (Technique, Consistency, Recovery, Personal Progress) from `repbound-character.reviewed.json`; state derived from the ledger, XP rules unchanged; unit + e2e (fresh, qualifying completion, reload, 320/390 px)
- [x] QA 016: update e2e save race fixed (wait for stored target, baseline on A, stored-vs-UI check on B); app reloads go through a reload gate (live save check, workout re-check, held reload with Restart retry; QA 018); Edge channel option
- [x] `package-lock.json` (`relay-dev`): registry.npmjs.org only, `npm ci` + `npm run check` pass
- [x] Part 2B (`relay-dev`, QA approved): layered SVG avatar with rank aura; 10 reviewed cosmetic tiers with locked states and show/hide choices (schema v4 `profile.avatar`); muscle-group training effort (`effort-1.0.0`) with calculation explained, text equivalents and "Game progress—not measured muscle size."; unit + e2e (tier boundaries, persistence, locked, empty/trained, v3 backups, themes, reduced motion, 320/390 px)
- [x] Part 2B art integration (relay 025, `relay-dev`, awaiting visual QA): 15 product-supplied SVG layers inlined at build time in the 024 stack (`scripts/avatar-art.mjs` whitelist validation → `src/ui/avatarArt.generated.ts`); crown on-helm/on-head by helm visibility; app keeps aura, shadow and eyes (x89–97, 103–111, y46–49); unit: all 1,024 selections render the expected layers in order; e2e: painted-in-canvas checks, crown without helm, OS + app reduced motion, offline
- [x] Progress dashboard (`relay-dev`, relay 027, QA approved): consistency (training days per week, 4/12/26-week ranges, target per week, text list); all-time exercise records from `computePRs` with dates, units and source workouts; optional body weight / estimated body fat / estimated lean mass (schema v5) with method, source, notes, validation, correction and removal, raw-point charts with text alternatives; independent of coach/XP/avatar; unit + e2e (empty/populated, edits/deletions/partial/restore, older backups, offline, 320/390, light/dark)
  - [x] Relay 029 fix: heaviest load by rep range per exercise/side (exercise range below/within/above, descriptive 1–5/6–12/13+ fallback); same eligibility and earliest-tie rules; unit tests for the 25×5/20×10/20×15 repro, boundaries, ties, exclusions, sides, deletion/edit/restore; e2e row + source link. Awaiting QA.

## Phase 4: QA & release candidate
- [x] Record Phase 3 deployment (0.3.0-alpha.4, main 98ae874, gh-pages 5f9c2da; clean build byte-identical to gh-pages)
- [x] Q01–Q26 audit with evidence (`docs/QA-AUDIT.md`, relay 033)
- [x] Automated accessibility probe (names, AA contrast, 24 px targets, focus, lang/h1, overflow; 320/390/430, light/dark, all tabs) + light-theme contrast fix
- [x] Release notes (`docs/RELEASE_NOTES.md`) and safe real-iPhone script (`docs/IPHONE_TEST.md`)
- [x] Legacy upgrade script: alpha.3 and alpha.4 installs → current build, data kept
- [x] Q04: movement form report gates load increases; breakdown holds/steps back; records and clean awards exclude breakdown (relay 034, coach-1.1.0, schema v6)
- [x] 44 CSS px targets, asserted by the probe on tabs and workout screens; exceptions documented (relay 034)
- [x] iPhone script: restore only in an isolated verified-empty store with fictional data (relay 034)
- [x] Owner: iPhone export to Files and restore (Q24, relay 035)
- [x] Grok independent review 034, F-01…F-12 reproduced and fixed with regression tests (relay 037; `QA-AUDIT.md` § Independent review): F-01 `2ffe289`, F-02 `34314ad`, F-03 `f5286e8`, F-04/08/11 `e5aea21`, F-06/09/10 + kg→lb step `ff08c7e`, F-05/07/12 `a2e917d`
- [x] F-06 follow-up (relay 041): nearest listed weight within 1.5%, ties to the lighter, order-independent; coach-1.2.1; accepted (relay 044, 045)
- [x] Backup hardening from Grok 040 (relay 045, `003fb30`): validate `restTimer` shape (a malformed `endsAt` would show "NaN:NaN"), session timestamps/timezone/title, unknown exercise IDs, set side/convention, equipment kind/band label, huge or fractional reps
- [x] Review blind spots (relay 045): failed-save tests with retry, privacy audit `<img>`/`<iframe>`/`srcSet` scan, dialog focus and announcements (`152e290`); 52/104-week benchmark (`scripts/benchmark.mjs`)
- [x] Install-failed message promises nothing about offline use (relay 059; false after a failed first install)
- [x] Test hygiene: the last three `page.waitForFunction(async …)` waits (`update-races` 053 ×2, `hardening` 047 partial retry) now use the shared polling `waitUntil` (`tests/e2e/wait.mjs`), which awaits each result. The 047 test asserts B is gone from IndexedDB while A still fails; a negative control (B's delete also failing) fails the new test and passed the old one (relay 063, Grok 062 Low)
- [x] Restarts and updates never discard a failed save (relay 047, Q19): live unsaved-record check before and after waiting, on every app-initiated reload and update; regression tests
- [x] Update races (relay 051, Grok 050): bounded registration wait and coalesced checks with final result shown; Force update repair re-checks workout/saves and restores the worker, no cache deletion; another tab's update → plain gated Restart notice, `restart-needed` diagnosis; unit `update-logic` 20, e2e `update-races` 6
- [x] Failed worker restore after a stopped Force update (relay 053): retry, honest status and warning, verified re-registration and recovery on check/reconnect/foreground; e2e `update-races` 053 (3)
- [x] Failed worker installation (relay 057, Grok F-056-1): `install-failed` diagnosis for silent/manual checks incl. fast failures, Force update refuses, honest first-install status, no false offline claim; e2e `update-races` 057 (2)
- [x] Owner: iPhone script on live alpha.4 (relay 066): steps 0–6, 11, 12 pass; build not verified; 9 text size doesn't follow Larger Text (limitation, no overlap)
- [ ] Owner: iPhone step 10 VoiceOver (marked ⚠ without details in 066), with the End workout sheet check
- [x] Developer menu: a tap burst after the fifth version tap presses nothing (no restart, update, check, copy or navigation) until taps stop for 0.8 s; build shown in Settings → About; touch regression at phone sizes (relay 067)
- [x] Developer menu: a press begun in the lockout never acts on release, held by touch or mouse, one or two fingers; cancel/lost focus recover; deliberate use afterwards acts once (relay 071, Grok F-070-1; simulated in Chromium, real iPhone pending)
- [x] Developer menu: re-entry by address can't leave the hint and `aria-disabled` stuck when the quiet time ends between render and effect (relay 075, Grok G-074-1); G-074-2 documented (fails safe, VoiceOver unconfirmed)
- [x] Release candidate 0.3.0-alpha.5 prepared on `relay-dev` (relay 075): version bump, docs reconciled with 066/074, full RC check
- [ ] Independent RC suites in Edge and Chrome (ChatGPT coordinates)
- [ ] Owner approval to publish; then candidate-only iPhone checks A–C and VoiceOver step 10 (`IPHONE_TEST.md`)

## QA status (Phase 4 audit 2026-12-21; details in `QA-AUDIT.md`)
| ID | Status |
|---|---|
| Q01 | ✅ unit: calibration from lightest listed load; unsure adjustables add no loads; plans use listed loads only |
| Q02–Q03 | ✅ unit: 15→16 lb with low-end reps (with clean form); 15→20 held with labelled option; no increase or option without clean evidence |
| Q04 | ✅ unit (`coach`, `form.test.ts`): RIR 0 / unknown / unfinished / unreported or partly clean form → hold; breakdown holds, twice steps back; e2e form report parity + reload |
| Q05 | ✅ unit (no progression from 2 of 3 sets; guided resumes at the open set) + e2e (reload restore) |
| Q06 | ✅ unit (excluded until cleared) + e2e (pain stop, coach omits it, Settings entry); unit: pain-flagged sets and pain-stopped movements earn no XP or quest progress |
| Q07–Q09 | ✅ unit + e2e: recovery/soreness/unwell tiers; no make-up volume; 2-week return; 10-minute short plan with honest estimate |
| Q10 | ✅ unit (planner never uses missing equipment) + e2e (picker filter) |
| Q11 | ✅ unit: hammer curl history doesn't feed curl progression or PRs |
| Q12 | ✅ unit: setup kept, no max or automatic harder variant |
| Q13 | ✅ unit: weaker side drives progression; PRs per side, never combined |
| Q14 | ✅ unit: body measurements (schema v5) don't change plans, XP, quests, avatar or effort; coach/game never import them; e2e: XP unchanged after adding measurements; estimates labelled as estimates |
| Q16 | ✅ unit + e2e: guided ↔ list keep set IDs, completion, timer |
| Q17 | ✅ e2e reload/offline; timer from stored end time; relay 051: offline launch kept when Force update is stopped |
| Q18 | ✅ unit (9 malformed cases + 13 measurement cases, v1–v4 → v5) + e2e round-trip incl. measurements |
| Q19 | ◐ e2e: update between two real builds keeps data, one reload, blocked mid-workout; relay 051 update races (registration, Force update hold, cross-tab Restart); published 0.3.0-alpha.3 and 0.3.0-alpha.4 builds upgrade to the current build and keep data (script, Phase 4). iPhone update to alpha.4 passed (relay 066, owner; build not verified)
| Q20 | ✅ unit: canonical load preserved; lb history stays lb under kg display; guardrail in kg |
| Q21 | ◐ e2e accessibility probe (names, AA contrast, 24 px targets, focus, lang/h1, overflow) on every tab, light/dark, 320/390/430 px; reduced motion stops the aura. iPhone (relay 066): light/dark and safe areas pass; Larger Text: no overlap, but app text doesn't scale (limitation); VoiceOver ⚠ pending details |
| Q22 | ✅ privacy audit + e2e no off-origin requests; published gh-pages byte-identical to the audited build |
| Q23 | ✅ unit: training days by local date key across DST/midnight; XP credits one session per local date key |
| Q24 | ◐ owner-verified: Phase 1 install/offline, alpha.3 update, and (relay 035) export to Files + restore with all workouts kept; alpha.4 offline/reopen, workout recovery and persistent storage pass (relay 066, owner) |
| Q25 | ✅ unit + e2e: restricted/pain movements never recommended or offered as substitutes |
| Q26 | ✅ unit (no inputs → bodyweight calibration plan) + e2e (skippable fields) |
| Q15 | ✅ unit + e2e: ledger rebuilt from raw records; reorder, restart, edit, re-import and renamed copies never duplicate an award; reload keeps the same XP; skill tree state is derived from the ledger (reload keeps the same earned set and XP) |
