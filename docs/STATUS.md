# Status

**Live:** 0.3.0-alpha.4 (`main` @ `98ae874`, gh-pages `5f9c2da`, build `a85fd3a9d217`), deployed 2026-12-21 by the release run (relay 032) after the owner approved and a PC backup was verified. · **Branch `relay-dev`:** fast-forwarded to `main`, then Phase 4 audit work (not merged, not deployed) · **Phase:** 4 in progress · **Updated:** 2026-12-21

## Resume here
- **Deployment recorded (relay 032):** Phase 3 approved at `d5a965d` (relay 031); `main` `98ae874` = `d5a965d` + version bump and docs. A clean build of `98ae874` is byte-identical to gh-pages `5f9c2da`. iPhone update and history check after this deploy: **pending** (owner, `IPHONE_TEST.md` steps 0–2).
- **Phase 4 audit started (relay 033):** results in `docs/QA-AUDIT.md`. 22 of 26 pass on automated evidence. Q04 has a gap (poor form isn't an input, so it can't block a load increase: product decision needed). Q19 and Q21 pass their automated parts with device checks pending; Q24 is device-only and pending.
- **Accessibility:** new automated probe (`tests/e2e/a11y.mjs`, e2e "accessibility probe…"): names, AA contrast, 24 px targets, visible focus, lang/h1, overflow on every tab, light/dark, 320/390/430 px. Fixed light-theme gold contrast (`--gold #6e4d0e`, `--gold-2 #7d5812`). Advisory: some 40 px secondary controls are under Apple's 44 pt guideline (product to decide).
- **Upgrade check:** `scripts/verify-legacy-upgrade.mjs` now matches the banner when Settings shows the same text and checks the version from `dist/version.json`; published alpha.3 and alpha.4 installs upgrade and keep data.
- **Docs added:** `QA-AUDIT.md`, `RELEASE_NOTES.md`, `IPHONE_TEST.md` (safe real-iPhone script: backup first, no deletions, restore by re-importing the same backup).
- Version on `relay-dev` stays 0.3.0-alpha.4 (build hash differs from live because of the CSS fix); bump when a release is approved.

## Earlier development notes
- **Relay:** ChatGPT (product/QA), Claude (engineering) and Grok (review) coordinate through numbered files; see `RELAY.md` in the owner's relay folder. Code work happens on `relay-dev`; only the owner approves merging to `main`.
- **Phase 3 Part 2A** (achievements + skill tree) approved by product QA at `eac5199` (relay 020).
- **Phase 3 Part 2B** (avatar, gear tiers, muscle-group effort) built on `relay-dev`. Functionality passed product QA at `76ff385` (relay 022); per the owner (relay 023) ChatGPT will supply the artwork; Claude integrates it. Integration constraints sent in relay 024; ChatGPT's 15 SVG layers integrated per relay 025 (see below), awaiting visual QA. Next: QA result → fixes if any → owner approval to merge/deploy. Version stays 0.3.0-alpha.3 on the branch; bump it when the deploy is approved.
- **Lockfile:** `package-lock.json` added on `relay-dev` (registry.npmjs.org only, package.json unchanged). `npm ci` + `npm run check` pass.
- **Hotfix 0.3.0-alpha.3** is live and the owner verified it on the iPhone (2026-12-21): installed build matches the server, workout history intact.
- Phase 3 Part 1 is live (0.3.0-alpha.2 and later).
- **Phase 3 Part 2B** approved by product QA at `9cd2acb` (relay 027).
- **Progress dashboard** (relay 027) built on `relay-dev`; relay 029 fix added heaviest load by rep range (spec §9). See below. Next: QA result → fixes if any → owner approval to merge/deploy Phase 3.
- Live app: https://jheitmann38.github.io/Repbound/ (gh-pages branch). Installed phones get an "Update now" banner (hidden during a workout).

## Phase 3: Progress dashboard (2026-12-21, `relay-dev`, relay 027)
- **Progress tab** (`src/ui/Progress.tsx`, `Metrics.tsx`, `Charts.tsx`): range picker 4 / 12 / 26 weeks (remembered per device in localStorage, a viewing preference only) → Training consistency → Exercise records → Body metrics (optional) → History (unchanged week list with detail and delete).
- **Consistency** (`src/domain/progress/consistency.ts`): training days per Monday week, same rule as the Today card (completed or ended early count; stopped, draft and in-progress don't; several sessions on one local date = one day; local date keys, so DST/midnight follow the session's date). Bar chart with a dashed mark for the weekly target in effect that week (forward-only target history from the ledger); totals and a "Week by week" text list. No streaks, no "missed" wording: "Rest weeks never cost anything."
- **Exercise records** (`records.ts`): a grouped view of `coach/prs.ts computePRs`, so eligibility and comparison are exactly the workout "New records" rules (finished working sets only; no warm-up, practice, unfinished, pain sets or pain-stopped movements; stopped sessions excluded; ended-early sessions count; per exercise ID and per side, never combined; no 1RM). Per exercise: heaviest load × reps, most reps at each load, most reps (bodyweight / per band), longest hold. Each line shows the raw load as entered (converted only for display), "per dumbbell"/"total", the date as a link to its source workout, and "effort not recorded" where applicable. Ties keep the earlier session. Recomputed from raw sessions on every change, so edits, deletions and restores just recompute.
- **Records by rep range** (relay 029, spec §9 "max recorded weight at rep band"): `repBandRecords` in `records.ts` gives the heaviest load per exercise, side and rep band, using the same `qualifyingSets` eligibility, finished-session filter, oldest-first order and rounded-kg comparison as `computePRs` (ties keep the earliest set). Bands come from each exercise's own `defaultReps` range: below / within / above (e.g. curl 8–12 → 1–7, 8–12, 13+). An exercise with no range uses descriptive bands 1–5, 6–12, 13+, labelled "no set range". Every rep count lands in exactly one band. Loaded rep sets only (bodyweight, band and timed sets have no load to compare). Shown under "By rep range" with actual load, unit, reps, date and source link; overall heaviest and most-reps-at-each-load are unchanged. Display only: `computePRs`, workout "New records", coach, XP and quests are untouched.
- **Body metrics (optional)** (`measurements.ts`, schema v5): body weight, estimated body fat (%), estimated lean mass (lb/kg). Each entry: value + unit as entered, date measured (no future dates), method (scale / smart scale (BIA) / handheld BIA / calipers / DEXA / other; allowed per kind), source "entered by you", optional note (≤200 chars). Typo ranges per unit; invalid input shows the problem and saves nothing. Edit (correction) and remove (with confirmation). Charts plot raw points only (no averaging, smoothing or fill-in) in the display unit; each chart's accessible name is a full text summary and the raw entry list sits beside it. Lean mass is labelled "Lean (fat-free) mass includes water, bone and organs. It is not a measurement of muscle." Nothing is inferred (no lean mass from weight × body fat). No reminders or prompts to log.
- **Independence:** measurements live in their own `meta` record, outside the profile; `buildLedger` takes only profile/sessions/equipment; coach and game source never import `progress` or measurements (unit-tested); XP, quests, avatar, muscle-group effort and plans are identical with 180 measurements added (unit) and XP is unchanged in the e2e.
- **Storage/backup:** schema v5; measurements stored as `meta` record `{ id: 'measurements', entries }`, so IndexedDB stays at version 1 and an older build can still open the database. Backups include `data.measurements`; v1–v4 backups import with an empty list; malformed entries, duplicate IDs or a v5 file without the list are rejected (nothing changes). Import preview shows the measurement count.
- Tests (build sandbox, headless Chromium, not iOS): typecheck · unit 130/130 (15 new in `tests/unit/progress.test.ts`) · build · privacy audit · e2e 23/23 (1 new: empty states; v4 backup → records with units, dates and source links, sides separate, stopped workout excluded; consistency 4/12/26; invalid and future entries refused; add lb/kg/BIA/DEXA entries; correct and remove; reload; offline reload; export v5 → older backup replaces → re-import restores exactly; XP unchanged; dark/light at 320/390 px, no overflow; add sheet at 320 px; no off-origin requests). New test passed 3 of 3 isolated runs. Screenshots `test-results/53–59-progress-*.png`.
- Not yet checked on a real iPhone.

## Phase 3 Part 2B: avatar, gear and muscle-group effort (2026-12-21, `relay-dev`)
- **Supplied artwork integrated (relay 025):** the 15 original SVG layers from product (ChatGPT; provenance in `src/ui/avatar-art/README.md`) live in `src/ui/avatar-art/`. `scripts/avatar-art.mjs` validates each against a whitelist (only `svg/g/path` + gradients; fills, strokes, transforms; viewBox `0 0 200 240`; no ids, scripts, handlers, links, text, title, images, style or animation; ≤20 KB each, ≤150 KB total; exactly the 15 expected files) and writes their inner markup to `src/ui/avatarArt.generated.ts`, which `npm run build` regenerates and a unit test keeps in sync. `Avatar.tsx` stacks them in the 024 order (`avatarLayers()`), each as `<g data-layer data-part>`; Star Circlet uses `on-helm` when Sunburst Helm is shown, else `on-head`, with no extra shift. The app still draws only the rank aura, ground shadow and aura-colored eyes (x 89–97 / 103–111, y 46–49). Old placeholder shapes and their CSS colors are removed; art keeps its own fills/strokes. `preview.png` and the concept sheet are not in the repo or build. Total art 24.6 KB; no network requests, CSP unchanged.
- Tests for the art (build sandbox, headless Chromium, not iOS): unit 115/115 (4 new in `tests/unit/avatar-art.test.ts`: files valid and module in sync; validator rejects 19 unsafe/off-spec cases; all 1,024 gear selections give the expected layers in 024 order, correct crown variant, eyes and label in rendered markup; body identical at every level) · build · privacy audit · e2e 22/22 (Part 2B test extended: full stack order, every layer painted inside the canvas, crown without helm, app and OS reduced motion, offline reload from the service worker). Previews `test-results/45–52-avatar-*.png`.
- **Artwork ownership (owner via relay 023):** Claude does not draw, trace, generate or redesign the character or gear. ChatGPT supplies and reviews the artwork; Claude integrates and tests it. A redraw attempt (`a4c836f`) was reverted; the placeholder art was replaced by the supplied art in relay 025. The e2e improvements from that commit stay: the test waits for the stored choice before each reload (same save race as QA 016) and saves close previews `test-results/45–50-avatar-*.png`. Integration constraints for the art are in relay 024.
- **Avatar** (`src/ui/Avatar.tsx`): original flat, layered SVG figure (scalable viewBox, colors from CSS so both themes work). Gear is art only; the body never changes shape or size. Rank aura: Recruit ember, Apprentice amber, Iron Adept steel blue, Forge Knight forge fire, Vanguard violet, Ascendant radiant gold; gentle pulse, off with Reduce motion or the OS setting. `role="img"` label states rank, level, aura and the pieces worn.
- **Ten tiers** (`src/domain/game/avatar.ts`) exactly as `repbound-character.reviewed.json` (levels 1, 2, 3, 5, 8, 12, 18, 25, 35, 50; names and details verbatim, each its own layer). Unlocked when level ≥ tier level. The Gear card lists all ten: locked ones show "Locked · unlocks at level N · X XP to go" and have no control; unlocked ones have a "Show <name> on avatar" checkbox.
- **Choices** stored as `profile.avatar.hidden` (schema v4, additive). New unlocks are shown by default. If progress drops (deleted session, older backup), higher pieces lock and disappear but the hide/show choice is kept for when they unlock again. Malformed/unknown stored values are ignored or rejected on import. Cosmetics never change XP, level, quests or the coach (unit-tested).
- **Muscle-group training effort** (`src/domain/game/effort.ts`, rules `effort-1.0.0`): finished sessions (completed or ended early); working sets logged done; warm-ups, practice sets, pain-flagged sets, pain-stopped movements, stopped and in-progress sessions excluded. Each counted set: +1 point to each primary group, +0.5 to each secondary group; one-side sets count half (left + right = one set). Load, reps and volume ignored. Stages by all-time points: Unlit 0, Spark 0.5+, Ember 10+, Flame 30+, Blaze 75+, Forged 150+; last 28 days shown as text. Card shows "Game progress—not measured muscle size.", a 5-segment meter per group, a full text equivalent per group for screen readers, and a "How this is calculated" section. Reads raw sessions only; feeds nothing.
- Tests (build sandbox, headless Chromium, not iOS): typecheck pass · unit 111/111 (15 new in `tests/unit/avatar.test.ts`: tiers vs the reviewed package copy in `tests/unit/fixtures/`, all 24 reviewed XP fixtures → level/rank/tier, ±1 XP at every unlock, auras, hide/show and locked tiers, level drop keeps choices, sanitizing, ledger unchanged by cosmetics, v4 round-trip + v3 import + malformed rejection, effort empty/trained/exclusions/one-side/stages/28-day window/purity) · build · privacy audit · e2e 22/22 (1 new: fresh → early (v3 backup, 12 workouts, level 3) → advanced (v3 backup, 250 workouts, Ascendant) characters, locked states, hide/show survives reload, light theme 390/320 px, no overflow, Reduce motion stops the aura animation). Screenshots `test-results/40–44-character-*.png`.
- Not yet checked on a real iPhone.

## Phase 3 Part 2A: achievements and skill tree (2026-12-21, `relay-dev`)
- `src/domain/game/skills.ts` (pure): achievement metadata for the nine r2 quests (ID, quest, branch, icon, XP, unlock requirement = approved criteria text, safety condition) and `buildSkillTree(ledger)`, which groups them into four branches: **Technique** (First Look, Finding Your Rhythm), **Consistency** (At Your Pace, Ten in the Log, Quarter Century, Fifty and Counting), **Recovery** (Room for Rest), **Personal Progress** (Pack Your Kit, On Equal Terms). Branches and icons are exactly the reviewed `repbound-character.reviewed.json` (catalog `quests-2026-12-20-r2`); each quest appears once.
- Earned/locked state is **read from the XP ledger**, never stored, so it can't award, remove or duplicate XP. Earned shows the date; locked shows progress (e.g. "0 of 10") or what's missing, plus "To unlock: <criteria>". XP, level and rank rules are unchanged (`game-1.1.0`).
- Character screen: the flat quest list is replaced by the skill tree (vertical branches, so no sideways scrolling at 320–430 px), with a "N of 9 achievements earned" count. Nine new original line icons (book, repeat, calendar, medal, shield, trophy, heart, toolbox, star) plus a lock.
- Cosmetic tiers (Ash Mantle … Star Circlet) stay reserved for Part 2B; nothing about them is shown as built.
- Tests (build sandbox, headless Chromium, not iOS): typecheck pass · unit 90/90 (5 new: reviewed-package match, metadata from catalog, fresh profile all locked, a qualifying completion earns exactly one with rebuild idempotence, tree never changes the ledger) · build · privacy audit · e2e 21/21 (1 new: fresh profile 9 locked in 4 branches → "I have no equipment" → Pack Your Kit earned, +50 XP → reload keeps 1 earned and 50 XP → no horizontal overflow at 390 and 320 px; existing character test now checks `.skill-node`).
- Not yet checked on a real iPhone.

### QA 016 fix: weekly target unchecked after force update (Windows Edge, 2 of 2 runs)
- **Cause: test race, not data loss across the update.** `update.test.mjs` tapped weekly target 3 and reloaded straight away. The save is asynchronous, so the reload could abort the IndexedDB write before it committed; the target was then never stored on build A, and the check after the B update found it unchecked. Reproduced in the sandbox with the old order: 1 of 10 runs lost the tap in Chromium (`click` then immediate `reload`). The final check also read the radio without waiting for Settings to render.
- **Test fix (no assertion weakened):** wait until IndexedDB holds target 3 before reloading; new baseline check on build A after restart (UI radio and stored value); after the B update, wait for Settings, then assert both the radio and the stored value. Failures now print the stored target, its history, the page time zone and local time.
- **App hardening (revised after QA 018):** app-started reloads (update apply, force update, restart, another tab's update) go through one reload gate (`src/reloadGate.ts`): wait up to 2 s for saves in flight, re-checking the **live** set so saves queued during the wait count too (`src/data/writes.ts`, a self-cleaning set, no growing promise chain) → re-check the workout guard → re-check live saves → reload. If a save is still pending or a workout started, the app **does not reload**: it shows "Still saving your last change… Tap Restart in a moment" (or the workout hold message) with a **Restart** button, and the once-per-page / 10-second loop-guard flags are consumed only when the reload actually happens, so the retry works. 6 deterministic unit tests: slow save times out and stays tracked; second save queued during the wait; failed saves; no accumulation; held reload then successful retry with exactly one reload; workout during the wait and overlapping calls.
- `REPBOUND_E2E_CHANNEL=msedge` runs both e2e suites in Edge without editing files (`TESTING.md`).
- Limitation unchanged: if the OS or user kills the page within milliseconds of a tap, that one save can still be lost (browser behaviour); every confirmed set is saved as it's tapped.

## Hotfix 0.3.0-alpha.3: updates (2026-12-21)
Owner report: the installed iPhone app stayed on 0.2.0 after 0.3.0-alpha.2 went live; no "Update now" banner.

**Findings (causes in 0.1.0–0.3.0-alpha.2)**
1. Update checks ran only on page load. An iOS home-screen app usually resumes from memory without reloading, so it could go days without checking.
2. "Update ready" was a one-shot window event. If the new worker was found before the banner listened, or was still installing when registration resolved (`reg.installing` was never watched), the announcement was lost. Reproduced against the real 0.2.0 build in Chromium: on one relaunch an update was waiting and no banner showed; it showed on the next.
3. The banner is hidden during an in-progress workout, with no other hint. A workout left open (Train tab dot) hides the update indefinitely.
4. New workers precached through the HTTP cache. GitHub Pages lets browsers keep files for 10 minutes, so an install right after a deploy could cache the old `index.html`, which points at deleted JS files.

**Fix (`src/update.ts`, `src/sw.template.js`)**
- Update state is a small store read from the registration (`reg.waiting`, `reg.installing`, `updatefound`, `statechange`), not from events. Late listeners can't miss it.
- Checks on launch, on return to the foreground (`visibilitychange`, `pageshow`), and when back online, at most once a minute automatically.
- Precache uses `cache: 'reload'`; navigation and asset reads use the worker's own cache first; `version.json` always comes from the network.
- The service worker answers `GET_VERSION` (its cache name = version + build) and `CHECK_SERVER` (fetches `version.json` with `no-store`). App code still makes no network calls itself (privacy audit unchanged).
- Applying: `SKIP_WAITING` (object and legacy string), wait for `controllerchange` (10 s timeout), reload once. Loop guard: one reload per page, no automatic reload twice within 10 s, never auto-retries. After the reload the app reports "Updated to X (build). Your data is unchanged." or "Still on X. The update didn't apply."
- Force update: check, apply a waiting worker, or, when the server is newer but no worker appeared, unregister and delete only `repbound-*` shell caches, then reload (only after the server answered, so it's online). IndexedDB is never touched.
- Updates and restarts are refused during an active workout; Settings says "An update is waiting. It installs after you finish or end your workout."

**Hidden developer menu:** tap "Repbound <version>" in Settings → About five times within 3 s (counter resets after 3 s). Not in navigation. Shows installed version + build, server version + build, service-worker status, last check and last successful check (stored in localStorage, non-personal), messages for success / offline / timeout / failure. Buttons: Check for updates, Force update and restart, Restart app, Copy diagnostics (versions, worker state, check times, display mode, browser string; no workouts, names or settings). No reset, delete or export actions.

**Recovery for installs still on 0.2.0 / 0.3.0-alpha.2** (their own old update code must do the first step; see `DEPLOY.md`): finish or end any open workout → swipe the app away completely → reopen and wait ~10 s on Today → if no banner, close and reopen once more → tap "Update now". Never delete the home-screen icon to "reinstall": on iPhone that deletes all app data. Last resort only after Settings → Export backup.

**Tests (build sandbox, headless Chromium, not iOS)**
- Typecheck (strict): pass, now actually run. `@types/react` / `@types/react-dom` 19.3 and `csstype` 3.2.4 were linked from their GitHub sources (DefinitelyTyped @ 8f35d69, frenic/csstype) because the sandbox has no npm registry access; nothing was added to the repo.
- Unit 85/85 (2 new: cache-name parsing, worker status text) · Build · Privacy audit · E2E 20/20 (12 existing + 8 new in `tests/e2e/update.test.mjs`, two real builds A→B: developer menu taps and 3 s reset; check finds a deployed build; fresh launch shows a waiting update with no event; active workout blocks force update and restart, banner hidden; force update reloads exactly once, version and build change, weekly target and history kept; up-to-date force update doesn't reload; offline messages and offline launch; diagnostics copy has no personal data).
- Real published builds → 0.3.0-alpha.3 (`scripts/verify-legacy-upgrade.mjs`, gh-pages `cf089bb` 0.2.0 and `2971a72` 0.3.0-alpha.2): both upgrade with their own "Update now" and keep data. 0.2.0 needed two relaunches (finding 2).
- Not tested: real iOS standalone resume behaviour. Owner check on iPhone needed after deploy.
- Product QA (2026-12-21, commit `4187545`, on Windows): conditional pass. Fixed in `135af63`: Windows-safe paths in scripts and e2e (`fileURLToPath`, `resolve`), privacy e2e counts only requests from the app page or its service worker (Edge's download UI was being counted), legacy upgrade script confirms the setting saved before upgrading. Re-run here: typecheck, unit 85/85, build, audit, e2e 20/20, both legacy upgrades pass. Not re-run on Windows in this sandbox.

## Phase 3, part 1: XP ledger and quests (2026-12-20)
- `src/domain/game/` is pure: `buildLedger(data)` derives every event from raw records each time. XP is **never stored**, so restarts, edits, deletes and imports just recompute, and deterministic event IDs (`workout:<date>`, `weekly:<week>`, `technique:<exercise>`, `checkin:<date>`, `quest:<id>`) make duplicates impossible.
- XP (spec §8 proposal, rules `game-1.1.0`): completed workout 100, partial (ended early) 40, one credited session per local day (completed beats partial, then earliest); stopped sessions and sessions with no eligible sets earn 0; technique checklist 20 per exercise; weekly target reached 100 per week; recovery check-in 25 per day unless a workout is credited that day; quests 50–150 once per ID. Level = floor(XP/500)+1. No XP is ever taken for rest or missed days.
- Eligible set = logged, not a warm-up, not pain-flagged, and its movement wasn't pain-stopped. Load and volume never change XP.
- The coach never reads the game module, and quests never change plans (unit-tested).
- New raw inputs (schema v3, all optional): exercise **learning checklist** (3 ticks + "Mark as learned", undoable), **Confirm my equipment / I have no equipment** in Settings, **"Form felt clean"** chip on the effort row (last working set), **recovery check-in** recorded when the readiness check gives the recovery tier or the user chooses "Recovery instead", **weekly-target history** so target changes apply forward only.

### Product decisions applied (product lead, 2026-12-20) · rules `game-1.1.0`, catalog `quests-2026-12-20-r2`, coach `coach-1.0.1`
1. **Credited sessions:** completed and meaningful partial sessions with an eligible set count; stopped sessions don't. Quest wording now says "credited sessions".
2. **At Your Pace:** kept as a one-time introductory quest (description says so); weekly consistency XP is separate and repeats. Progress carries across weeks and breaks.
3. **Flexible target = minimum everywhere:** XP ledger and the Today/coach "target met" note both use the minimum (2 of 2–3). No extra bonus for reaching the max. Plans are unchanged (the flag only adds an "extra session is optional" note); coach rules bumped to `coach-1.0.1` because that note now appears at the minimum.
4. **Recovery check-ins:** counted when the readiness check recommends recovery **or** the user chooses "Recovery instead" (saved check-in, `source: 'user'`). Unwell → rest is never recorded. One award per day however often it's selected; none on a day with a credited workout; the quest once.
5. **Pain-stopped movements:** whole movement excluded for that session, including earlier sets; other movements stay eligible.
6. **PR quest:** coach and manual sessions; comparable previous record; planned working set within the target count; clean form; 1+ reps in reserve; no pain, failure, warm-up or extra sets; never heavier-load-only. **Timed holds are excluded** for now: the effort row asks "reps left", which isn't a valid effort measure for a hold, and no reserve value is invented.
7. **Calibrated variant:** an earlier valid exposure (eligible and finished) or a finished practice set in the same session. Unfinished or pain exposures don't calibrate. Not read from coach confidence.
8. **Form self-report:** last working set only; missing feedback is never read as clean.
9. **Stacking:** first learned movement earns technique 20 + First Look 50; later variants earn technique XP only.

**Target changes never create past awards:** the target in effect when a week starts holds for that whole week (a mid-week change applies from the next week); a first-ever target set mid-week counts only days from when it was set; a target saved before history existed applies from 2026-12-20 (the Phase 2 release), not to older training.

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
- PRs appear on the workout summary and, since the Progress dashboard (relay 027), as all-time records per exercise.

## Test results, Phase 3 part 1 (2026-12-20, build sandbox)
- Typecheck: pass (strict) · Unit: 83/83 (57 earlier + 26 game, incl. regressions for decisions 3, 4, 6, 7 and target-change protection) · Build: pass · Privacy audit: pass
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
- Developer tools run on iOS only after the app has 0.3.0-alpha.3. Older installs update through their old banner first (recovery steps above).
- Automatic checks cover launch, foreground return and reconnect; there's no periodic timer while the app stays open in the foreground.
- Deploy build of 0.3.0-alpha.2 ran unit 83/83, build, privacy audit and e2e 12/12; `tsc` typecheck was not re-run in that session (no React type packages offline). Source is identical to the commit that passed strict typecheck.
- Lockfile added on `relay-dev` (2026-12-21). No ESLint yet; `npm run check` has no lint step.
- Exercise instructions are unreviewed drafts; no images or videos.
- Coach thresholds are conservative design defaults, not validated personal prescriptions.
- Guided view doesn't remember an "effort" question after an app restart; the answer can still be given in list view.
- Service-worker update flow (0.1.0 → 0.2.0) is the first real two-version update; verify the "Update now" banner on the iPhone.
- The rest timer can't alert in the background on iOS; it shows "Rest done" when you return.
- Import is replace-only (no merge) by design for V1.

## Changelog
### Unreleased (`relay-dev`)
- Phase 4: light-theme gold contrast raised to WCAG AA; automated accessibility probe; Q01–Q26 audit, release notes and iPhone test script.
### 0.3.0-alpha.4 (2026-12-21, deployed; `main` 98ae874, gh-pages 5f9c2da, build a85fd3a9d217)
- Progress dashboard: weekly training consistency (4/12/26 weeks), all-time exercise records with dates, units and source workouts, optional body weight / estimated body fat / estimated lean mass with charts, raw entries, correction and removal. Schema v5 (additive).
- Phase 3 Part 2B: layered avatar with supplied artwork, gear tiers, muscle-group effort.
- Phase 3 Part 2A: achievement metadata and skill tree (four branches, nine achievements with earned/locked state and unlock requirements), derived from the XP ledger.
- `package-lock.json` added; `npm ci` works.
### 0.3.0-alpha.3 (2026-12-21, deployed)
- Reliable updates: checks on launch, foreground and reconnect; waiting update read from the registration; fresh precache; safe apply with one reload and a result message; workout protection.
- Hidden developer menu (five taps on the version): versions and builds, worker status, last checks, check / force update / restart, copy diagnostics.
### 0.3.0-alpha.2 (2026-12-20, deployed)
- Product decisions applied: credited-session wording, minimum target everywhere, "Recovery instead" check-ins, timed holds out of the PR quest, unfinished exposures don't calibrate, forward-only target changes.
### 0.3.0-alpha.1 (2026-12-20, branch only)
- Phase 3 part 1: idempotent XP ledger, levels and ranks, approved nine-quest catalog, Character screen, learning checklist, equipment confirmation, "Form felt clean", recovery check-ins. Schema v3 (additive); v1/v2 backups still import.
### 0.2.0 (2026-12-20)
- Phase 2: coach engine (readiness, planner, calibration, double progression with load-jump guardrail, bodyweight/band/time/unilateral rules, breaks, pain exclusions), guided mode sharing the session with list mode, last-set effort with "couldn't finish" flag, swap with safe substitutes, weekly target, records (PRs) and Next-time suggestions. Schema v2 (additive), v1 backups still import.
### 0.1.0 (2026-12-20)
- Phase 1 foundation: PWA shell, onboarding, equipment profiles, 22-exercise library, manual builder and set logging, rest timer, pain stop, history, backup/restore, settings, privacy audit, unit and e2e tests.
