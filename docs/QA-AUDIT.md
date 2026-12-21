# Phase 4 acceptance audit (Q01–Q26)

**Audited:** 2026-12-21, `relay-dev` (fast-forwarded to `main` @ `98ae874`, the live 0.3.0-alpha.4 source) plus the Phase 4 commits (relay 033, relay 034 form gate and 44 px targets).
**Environment:** build sandbox, Linux, headless Chromium (Playwright 1.63) emulating a 320/390/430 px phone. This is **not** iOS Safari. Nothing here replaces the real-iPhone checks in `IPHONE_TEST.md`.

Status key: **Pass (automated)** = covered by unit and/or e2e tests that ran green in this audit. **Partial** = automated part passes, a manual or device part is still open. **Device pending** = needs the owner's iPhone; not claimed.

## Deployment verification (relay 032)
- `main` @ `98ae874` ("Release Phase 3 as 0.3.0-alpha.4") is a fast-forward of the QA-approved `d5a965d` plus version/doc changes only (`package.json`, `package-lock.json`, `docs/STATUS.md`, `docs/TASKS.md`).
- `gh-pages` @ `5f9c2da`: `version.json` = `0.3.0-alpha.4`, build `a85fd3a9d217`.
- A clean `npm ci && npm run build` of `98ae874` here produced a `dist/` that is **byte-identical** to `gh-pages` @ `5f9c2da` (`diff -rq`: no differences, 12 files). So the published site is exactly the tested source.
- The live URL itself (`jheitmann38.github.io`) is blocked by this sandbox's network allowlist, so the served copy was not fetched from here. ChatGPT's release report (relay 032) matched all 11 public files against the Windows-tested build.

## Results
| ID | Status | Evidence (this audit) | Open / notes |
|---|---|---|---|
| Q01 | Pass (automated) | unit `coach` "Q01: no history → calibration from lightest known load…"; `domain` "Q01: unsure adjustable dumbbells contribute no invented loads" | — |
| Q02 | Pass (automated) | unit "Q02: 15 lb × 12/12/12 with reserve, next known 16 → 16 lb…" (now with explicit clean form, coach rules `coach-1.1.0`); `form.test.ts` Q02 variants (unreported / legacy / partly clean → hold) | — |
| Q03 | Pass (automated) | unit "Q03: next known load 20 is a large jump…" (with clean form); `form.test.ts`: no heavier option is offered without clean evidence | — |
| Q04 | Pass (automated) after relay 034 fix | unit `form.test.ts` (11 tests): unreported, legacy last-set tick and partly clean sets hold with `HOLD_FORM_UNCONFIRMED`; clean on every set or the movement-level Clean report allows `INCREASE_LOAD`; clean never overrides RIR 0, unknown effort, unfinished sets or pain; one breakdown holds (`HOLD_FORM_BREAKDOWN`); two in a row step back (`REDUCE_REPEATED_BREAKDOWN`); both sides required; records and clean awards exclude breakdown; v6 backup; e2e guided ↔ list parity and reload of the form report | Form is self-reported, never proof of technique. Device check pending with the next release |
| Q05 | Pass (automated; F-02/F-03 fixed in 037) | unit `coach` Q05 (no progression from missing set; guided resumes at open set), `session` Q05 (partial keeps completed sets); e2e reload restore + "finish partial" `form.test.ts`: clean on 2 of 3 sets still no progression | Late-night interruption on a real phone: device script step 3 |
| Q06 | Pass (automated; F-08/F-11 fixed in 037) | unit `coach` Q06, `session` Q06, game (pain sets earn no XP/quest); e2e pain stop + coach omits it + Settings entry | — |
| Q07 | Pass (automated) | unit Q07 (recovery / soreness tiers); e2e very low energy → recovery, unwell → rest | — |
| Q08 | Pass (automated) | unit Q08 (no make-up volume; 2-week break lighter return) | — |
| Q09 | Pass (automated) | unit Q09 (short plan, honest estimate, full rest); e2e 10-minute short/recovery choice | — |
| Q10 | Pass (automated; F-04 fixed in 037) | unit `coach` + `domain` Q10, `review` F-04; e2e picker filter | — |
| Q11 | Pass (automated) | unit `domain` separate IDs; `coach` hammer history doesn't feed curl progression or PRs | — |
| Q12 | Pass (automated) | unit Q12 (setup kept, no max or automatic harder variant) | — |
| Q13 | Pass (automated) | unit `coach` (weaker side drives progression), `session` (separate L/R sets), `progress` (records per side) | — |
| Q14 | Pass (automated) | unit `coach` Q14 + `progress` (180 measurements change no plan, XP, quest, avatar or effort; coach/game never import them); e2e XP unchanged after adding measurements, estimates labelled | — |
| Q15 | Pass (automated) | unit `game` Q15 ×2 (rebuild, reorder, restart, edit, re-import, renamed copies never duplicate); e2e reload keeps the same XP and earned set | — |
| Q16 | Pass (automated) | unit Q16; e2e guided ↔ list mid-session keeps set IDs, completion, timer | Device script step 4 |
| Q17 | Pass (automated; F-05 fixed in 037) | unit rest from absolute end time; e2e reload restores session and timer, offline reload from the service worker | Real lock/close on iPhone: device script steps 3–5 |
| Q18 | Pass (automated; F-01 fixed in 037) | unit `backup` Q18 (exact round-trip incl. in-progress session; malformed rejected, never partial) + 13 measurement cases; e2e export → malformed import leaves data → valid restore; v5 round-trip | Files app export/import: device script step 7–8 |
| Q19 | Partial | e2e `update.test.mjs` (8 tests: two real builds, banner, workout blocks update, force update keeps data, offline); `scripts/verify-legacy-upgrade.mjs` this audit: published **0.3.0-alpha.3** (`88750ad`) and **0.3.0-alpha.4** (`5f9c2da`) installs each upgrade to the current `relay-dev` build with their own "Update now" after one relaunch and keep data (PASS ×2) | iPhone: alpha.3 → alpha.4 update with history intact is **device pending** (device script steps 1–2) |
| Q20 | Pass (automated; F-06, F-10 and kg→lb step fixed in 037) | unit `coach` + `domain` Q20, `review` F-06/F-10 | — |
| Q21 | Pass (automated) for AA checks and 44 px targets; Partial overall | New e2e "accessibility probe" (below): 5 tabs × light/dark × 320/390/430 px, all AA checks pass after the light-theme contrast fix; existing reduced-motion and no-overflow checks | VoiceOver, Larger Text/Dynamic Type, notch/home-indicator safe areas: **device pending** (steps 9–11). 44 px target advisory below |
| Q22 | Pass (automated) | `npm run audit:privacy` (CSP `connect-src 'self'`, no trackers, network APIs or secrets); e2e no off-origin requests; published `gh-pages` byte-identical to the audited build; secret-pattern scan of tracked files found nothing | — |
| Q23 | Pass (automated) | unit `coach` + `domain` Q23 (local date keys across DST/midnight; one credited session per local date) | — |
| Q24 | Partial (device) | **Owner-verified on the real iPhone (relay 035, 2026-12-21):** Settings → Export backup → Save to Files produced the backup file in Files, and Import backup… restored it with all workouts kept (done on his live data, before the isolated-store rule). Earlier: Phase 1 install/offline and the alpha.3 update | Install, offline, close/reopen on alpha.4, VoiceOver, Larger Text and safe areas still pending (`IPHONE_TEST.md`); don't repeat the restore on live data |
| Q25 | Pass (automated; F-04 fixed in 037) | unit Q25 (restricted/pain movements never recommended or substituted); e2e coach plan | — |
| Q26 | Pass (automated) | unit Q26 (skipped onboarding → bodyweight calibration plan, unknowns stay unknown); e2e skippable fields | — |

## Accessibility checks (Q21)
Automated probe: `tests/e2e/a11y.mjs`, run by the e2e test "accessibility probe…" on a populated profile (history, records, measurements, character), every tab, dark and light, 320×640 / 390×844 / 430×932. It fails the build on any of:
- a control without an accessible name (Chromium's computed accessibility tree),
- visible text below WCAG 1.4.3 contrast (4.5:1, or 3:1 for large text), measured against the stacked background colours,
- an interactive target below 24×24 px (WCAG 2.2 2.5.8),
- a keyboard-focusable control without a visible focus indicator (Tab walk from the top of the page),
- horizontal overflow, a missing `lang`, or not exactly one `h1`.

**Finding fixed in this audit (light theme only):** gold text was below 4.5:1 on light surfaces: dates and "Unlocked by/To unlock" labels 4.36:1, "Ended early" badge 3.88:1, recommended ★ 3.36:1, profile name 4.36:1. Light-theme `--gold` `#8a6214 → #6e4d0e` and `--gold-2` `#a8771c → #7d5812` (≥ 5.1:1 on every light surface; primary button text on gold ≥ 6.3:1). Dark theme unchanged. After the fix: 0 contrast, 0 name, 0 target and 0 focus failures across 30 screen/theme/width combinations.

**44 CSS px targets (relay 034, done):** chips, segmented choices (min 44×44), small buttons and small icon buttons, set-type buttons, rest-timer −15/+15/Skip (44 px wide at 320 px), "Why this plan"/coach-note summaries, record date links and equipment-profile links are now at least 44×44 CSS px. The probe now fails the build on any measured control under 44 px, on every tab (light/dark, 320/390/430) and on the guided and list workout screens at 320 and 390 px, with no horizontal overflow. Long movement-form choices wrap rather than overflow beside the 48 px set gutter.

**Documented exceptions (not measured or not enforced):**
- Inline text links inside a sentence (`p`/`li`, WCAG 2.5.8 inline exception), e.g. links in explanatory text.
- Screens the probe doesn't visit: onboarding, exercise "How to" pages, sheets/dialogs (check-in, finish, import preview, measurement editor) and the developer menu. Their main buttons use the shared 44–48 px classes, but they aren't asserted.
- Real-device rendering, VoiceOver and Larger Text (iPhone script).

**Not covered by automation:** VoiceOver reading order and announcements, iOS Larger Text, real safe areas, real-device colour rendering. These are in `IPHONE_TEST.md`.

## Q04 fix: self-reported form as a progression gate (relay 034)
- **Input (schema v6, additive):** `ExerciseInstance.form` = `'clean' | 'breakdown'`, absent = not reported. One optional report per movement, shown with the last working set in guided and list mode (same component): "Form on every working set of this movement: Clean / Broke down / Not reported". It covers every working set of that movement in that workout, both sides. Older per-set "Form felt clean" ticks (v3) are kept as they are.
- **Rules (`coach-1.1.0`, `src/domain/form.ts`, `progression.ts`):** a heavier weight, a large-jump option, a harder bodyweight setup or the next band needs explicit clean evidence on every contributing working set (movement Clean, or a clean tick on each set). Otherwise hold, with the reason "clean form wasn't reported for every set". Clean is never inferred from reps or RIR. Clean never overrides RIR 0/1, unknown effort, an unfinished set, missing sets, pain or readiness. Breakdown always wins over clean ticks: once → hold the setup; on the last two comparable exposures → next smaller known load, a 5 s shorter hold, or the same bodyweight/band setup with the easier regressions (never an invented weight). Adding reps within the range or adding hold time still works without a form report (no load increase), but not after a breakdown.
- **Records and awards:** a breakdown movement's sets are excluded from records, rep-band records, "New records" and the clean-form and PR-improvement quests. Unreported sets still count as before (no retroactive XP change); existing explicit clean ticks keep their awards. Workout completion XP is unchanged.
- **Backup:** v6 round-trips the report; v1–v5 backups import as "not reported"; an invalid value rejects the file. Older builds refuse v6 backups with "Update the app first."
- **Behaviour change to note:** existing users whose history has only the last-set tick, or no report, will see a hold with an explanation at the top of the range until they mark Clean once.

## Independent review 034 (Grok): reproduction and disposition (relay 037)
Source: `grok-relay/independent-review-034.md`, audited `98ae874` and `7a6e50b`. Each finding was reproduced on `relay-dev` (unit probe or code reading), fixed within the spec, and covered by a regression test that fails on the old code where practical. Fictional data only; nothing destructive ran against real data. Rules `coach-1.2.0`.

| ID | Sev. | Reproduced | Disposition | Commit | Regression evidence |
|---|---|---|---|---|---|
| F-01 | High | Yes: skeleton profile and negative reps parsed `ok` | **Fixed.** `parseBackup` checks profile (onboarding, experience, goals, priorityGroups, restrictions, weekly target, pain reviews) and settings (unit, theme, reduceMotion, defaultRestSec), negative reps/seconds/loads, set types, instance targets, dumbbell weights/units. Every required field exists since schema v1, so older backups still restore; zero reps is kept (see F-03). | `2ffe289` | unit `backup` F-01 (18 refused variants, v1-shaped still ok, no mutation); e2e Q18: skeleton profile and negative reps → "Import failed. Nothing was changed.", reason shown, no Replace offered, workout still there |
| F-02 | High | Yes: abandoned 1-set session erased an earned increase; abandoned-only history triggered one | **Fixed.** Progression reads completed + partial workouts only; pain stops in abandoned workouts still flag the movement. | `34314ad` | unit `coach` F-02: identical recommendations with/without abandoned workouts; partial still holds (INCOMPLETE_DATA); abandoned pain still excludes from plans. Fails before fix |
| F-03 | High | Yes: 0 reps completed, 100 XP | **Fixed.** `src/domain/work.ts`: logged work = completed and reps > 0 or seconds > 0. Completion refused (`zero_value`, guided and list). XP, PR quest, records, effort, consistency/weekly days, coach exposures, set counts and prefill ignore zero sets; legacy completed zeros stay as history and read as a missing set (hold), never a failure. | `f5286e8` | unit `work` (3; fail before fix); e2e: 0 reps refused in list and guided mode |
| F-04 | Medium | Yes (code) | **Fixed.** Picker: equipment first, then restricted; unreviewed pain stops (`painFlagged`) count as restricted even without a restriction entry, with pain wording and safe alternatives. `pickerGroups()` is pure. | `e5aea21` | unit `review` F-04 (2) |
| F-05 | Medium | Yes: +15 after expiry left 0 s | **Fixed.** Positive adjustments count from `max(end, now)`; −15 never ends before now; timer clock refreshes on start and never renders stale. | `a2e917d` | unit `session` F-05 |
| F-06 | Medium | Yes: kg practice on lb kit → "keep" | **Fixed.** Practice load converted to the equipment unit. **Also found:** `recommend()` stepped a 6.8 kg history to "15 lb" (same dumbbell); `inEquipmentUnit()` matches converted loads within 1.5% to the listed weight. **Follow-up (relay 041):** it took the first listed weight in the band, not the nearest (45.36 kg → 99 lb, Grok 040); see below. | `ff08c7e` + relay 041 | unit `review` F-06 + Q20 kg history → 16 lb; unit `load-match` (9) |
| F-07 | Medium | Yes (code) | **Fixed.** List-mode sets are a labelled list of items, not a table with cell-less rows. Probe now checks row/table/list structure on every tab and both workout views. | `a2e917d` | e2e a11y probe `structure` = [] |
| F-08 | Medium | Yes (code) | **Fixed.** Readiness pain regions exclude primary **and secondary** movers. Soreness stays primary-only (limits direct work; not a stop). | `e5aea21` | unit `review` F-08 (fails before fix) |
| F-09 | Low | Yes: 3×20 at max load → add_reps with no reps to add | **Fixed.** Hold with `REP_CEILING_REACHED` (keep the setup, harder variation, or heavier equipment later). | `ff08c7e` | unit `review` F-09 |
| F-10 | Low | Yes (code) | **Fixed.** Plateau only when the last 3 exposures are complete and comparable (no pain stop, no missing/unfinished set, one load); loads compare in kg. | `ff08c7e` | unit `review` F-10 (lb/kg plateau detected; pain-stopped or short exposure breaks it) |
| F-11 | Low | Yes (code) | **Fixed.** After a pain stop, weight, reps/seconds, band and undo are disabled; `updateSet`/`removeSet`/`uncompleteSet` are no-ops on that movement. | `e5aea21` | unit `review` F-11 (fails before fix); e2e Q06 fields and undo disabled |
| F-12 | Low | Yes (code) | **Fixed.** "Delete everything" disabled until DELETE is typed, with a hint; "Export backup first" inside the sheet. | `a2e917d` | e2e delete-all flow (cancelled; no data deleted) |

**Review blind spots (section 4) after relay 037:** 1 active-workout probe and ARIA structure: done (034 + F-07); focus trapping in dialogs and `aria-live` announcements are still not checked. 2–6: covered by the tests above. **Closed in relay 045:** focus and announcements (1), 7 (performance with 1–2 years of logs), 8 (`<img>`/`<iframe>` scan), 9 (storage-full banner).

## F-06 follow-up: nearest listed weight (relay 041)
- **Reproduced at `9556b9b`** (Grok 040, ChatGPT 041): 45.36 kg → 99 lb, 100 lb → 45 kg (45.36 listed), 50 lb → 22.5 kg (22.7 listed). Effects: an "increase" to the dumbbell already in hand, and step-downs that were missing or skipped a weight.
- **Rule (`coach-1.2.1`, `inEquipmentUnit`):** among listed weights within 1.5% (of the listed weight, unchanged, inclusive), the nearest to the converted load wins, whatever the list order. **Exact tie → the lighter weight** (conservative; distances within 1e-9 count as equal). No match → plain conversion. Same-unit loads and raw logged values are unchanged.
- **Evidence:** `tests/unit/load-match.test.ts` (9 tests): all six reviewed 039 fixtures, both directions, reversed/rotated lists, tolerance edges, ties, no match, same unit, `recommend()` increase / below range / return after a break / repeated breakdown, `practiceAdvice()`, the Q04 form gate and the load-jump guard on a matched load.
- 040's backup-hardening notes and the open blind spots above were closed in relay 045 (next section).

## Outstanding engineering QA (relay 045)
All data fictional, in isolated browser contexts. Failures were injected into the page's own IndexedDB calls; no disk was filled.

**1. Imports and storage integrity**
- **Refused, with the field named, before any replacement:** malformed rest timer; missing or malformed time zone, title, `createdAt`, `updatedAt`; malformed `startedAt`/`endedAt`/`completedAt`; impossible dates; unknown side; missing or unknown load convention; unknown equipment kind; malformed notes, flags, readiness regions, plan or coach advice; numbers above 1e9.
- **Kept on purpose, unchanged:** an exercise ID this build doesn't know (shown by its ID with the recorded sets, in history and in an open workout); a time zone name this browser doesn't know; everything the app itself can save, such as a blank band label (a new band starts blank), a cleared workout name, fractional reps. Two existing checks were too strict and refused the app's own backups: default rest 0 and max per dumbbell 0. Both import now.
- **Found and fixed: a restore could have lost data.** If a write threw immediately part-way through `replaceAll`, the browser would still commit the clears before it. Reproduced on the old code with an injected error (stored workouts gone); not known to be reachable with a validated file. Every multi-record write now aborts as a whole.
- **Non-finite loads (Grok 044):** never match a dumbbell; the coach treats them as missing data. `coach-1.2.2`.
- **Evidence:** unit `backup` 045 (23 refused variants, 9 kept, schema v1–v6), `load-match` 045; e2e `hardening` (6 malformed files leave storage identical; restore rolls back for immediate, quota and generic failures; unknown exercise). `scripts/verify-legacy-backups.mjs`: backups exported by the real 0.1.0, 0.2.0, alpha.2, alpha.3 and alpha.4 builds import with identical workouts, including an open one with a rest timer.

**2. Failed saves, privacy scan, dialogs**
- **Failed saves:** the banner now has **Try again**, which saves only the records that failed, as they are now, so an older version can't come back. A later successful save of the same record clears it. A full disk could be reported as a generic error; fixed. "Delete all" failing is announced inside its sheet. A failed cleanup of an old draft no longer drops the new plan. An export made while a save is failing contains what is on screen, including the unsaved change.
- **Privacy:** `scripts/privacy-scan.mjs` flags external and protocol-relative image, frame, media, `srcSet`, `poster`, `object` and CSS URLs in source, `public/` and the build (literal URLs only). A separate e2e shows the page's CSP blocks an external image, `srcset` and frame at runtime with no request made.
- **Dialogs:** Tab and Shift+Tab wrap; Escape dismisses; focus returns to the opener, or to the screen title when the opener is gone; focus stays inside when the content changes. Three dialogs are driven by keyboard; all share one component.
- **Announcements:** the end of a rest is announced once, never the countdown; toasts, save failures and a successful retry use live regions. Verified as DOM changes in live regions, not with a screen reader.

**3. Performance with 1–2 years of history** (`node scripts/benchmark.mjs 20`)
Build `bd2a356ee4c1`, headless Chromium on Linux, 2 × Xeon 2.10 GHz, 20 samples, **median / p95 in ms**. Complete weeks, 4 workouts a week, 6 exercises × 3 sets. Cold launch restarts the browser process for every sample with the app already installed. "4×" is Chromium's CPU slowdown, a rough stand-in for a slower device, **not an iPhone measurement**. No pass/fail limits are set.

| History | CPU slowdown | Cold launch | Open Progress | Switch range | Tap to log: shown | Tap to log: stored |
|---|---|---|---|---|---|---|
| Empty | 1× | 111 / 162 | 9 / 12 | 29 / 31 | 14 / 16 | 7 / 16 |
| Empty | 4× | 428 / 464 | 28 / 50 | 25 / 32 | 31 / 43 | 32 / 46 |
| 52 weeks (208 workouts, 3,744 sets) | 1× | 158 / 176 | 78 / 104 | 47 / 60 | 14 / 18 | 10 / 16 |
| 52 weeks | 4× | 500 / 570 | 397 / 501 | 214 / 286 | 39 / 53 | 44 / 58 |
| 104 weeks (416 workouts, 7,488 sets) | 1× | 179 / 199 | 140 / 185 | 89 / 144 | 14 / 19 | 11 / 19 |
| 104 weeks | 4× | 607 / 688 | 639 / 934 | 339 / 562 | 54 / 70 | 55 / 71 |

- Logging a set stays close to the empty app: at 104 weeks and 4× it takes 54 ms (median) against 31 ms.
- Progress grows with history because it renders every record and the whole workout list at once; it is the slowest screen (639 ms median, 934 ms p95 at 104 weeks and 4×). Usable as it is. Loading older history on demand would be the first thing to try if it feels slow on the iPhone.
- Checked with the data: 208/416 workouts and 3,744/7,488 sets; 104 training days in the last 26 complete weeks (the app shows 100, because its range includes the current, empty week); every record link opens a stored workout; history lists them all.

**Upgrades:** 0.2.0, alpha.3 and alpha.4 → current 3/3 each, alpha.2 → current 20/20, data kept. The script first failed now and then from alpha.2, on the previous commit too. Cause: builds before alpha.3 reload themselves once on first install and can miss one update announcement (both fixed in alpha.3; the current build self-reloaded 0 of 80 times). The script now waits and allows several relaunches.

**Outstanding risks**
- ~~An app update restart doesn't check for a failed save yet.~~ Fixed in relay 047 (next section).
- Injected failures may not match exactly how iOS Safari reports a full disk.
- Two open tabs can still overwrite each other's equipment or measurement lists (last save wins; unchanged).
- iPhone-only: VoiceOver, Larger Text, safe areas, install/offline/reopen, real speed.

## Restarts and updates never discard an unsaved change (relay 047, Q19)
- **Found by ChatGPT 047:** a failed save has already finished, so the restart gate (which only waited for saves *in flight*) let the reload through and the change was lost. Reproduced on `cb16d32`: failed save, warning hidden, **Restart app** → 1 reload, the change gone.
- **Fix:** records whose last save failed are kept in `src/data/writes.ts`, outside React, so update code reads them whether or not the warning is on screen. The reload gate refuses while any is unsaved, **before and after** waiting (a save can fail during the wait). **Update now** and **Force update** check before activating or removing anything, and Force update checks again after its server check. A refusal shows the warning again (with **Try again**), never says "saved", and uses up nothing: neither the one-reload-per-page guard nor the 10-second loop guard. When a retry stores everything, the notice changes to "Your change is saved now. Tap Restart to finish." Nothing ever reloads by itself.
- **Every app-initiated reload goes through the gate:** Restart app, the restart notice, Update now, Force update (including the repair path that removes app caches), and the handler that follows another tab's update. That handler doesn't fire in Chromium (the "update waiting" flag is cleared before the controller changes), so a tab with an unsaved change keeps running the old version until it restarts. That behaviour predates this fix.
- **Evidence:** unit `writes` 047 (6): a write fails during the wait; a hidden warning still blocks; A and B fail, only B retried, A still blocks; retry succeeds, then a workout starts (before or during the wait); after a retry, two concurrent restarts give exactly one reload; change notices. Each blocked case gives 0 reloads. e2e `hardening` 047 (2): hidden warning → Restart and Force update refuse, export still works and contains the change, retry stores it, no automatic reload, then exactly one restart with the change kept; A and B case on real storage. e2e `update-unsaved` (4, two real builds): Update now and Force update refuse with the new version still waiting, another tab installs it without reloading this one, retry, then one restart lands on the new version with the change kept. All new browser tests fail on `cb16d32`.
- **Limits (not preventable by the app):** a change that couldn't be stored is lost if the app is closed before a retry works: swiped away, closed by iOS in the background, the phone restarted or out of battery. Records stored earlier are not affected. iOS home-screen apps can't show a "leave anyway?" prompt, so the only protections are the warning, **Try again** and **Export backup**.

## Commands run
`npm ci` · `npx playwright install chromium-headless-shell` · `npm run check` (typecheck; unit 135/135; build; privacy audit; e2e 24/24) · `node scripts/verify-legacy-upgrade.mjs <gh-pages 88750ad>` PASS · `… <gh-pages 5f9c2da>` PASS · `diff -rq dist <gh-pages 5f9c2da>` (on `98ae874`, before the CSS fix): identical.
