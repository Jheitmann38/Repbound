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
| Q05 | Pass (automated) | unit `coach` Q05 (no progression from missing set; guided resumes at open set), `session` Q05 (partial keeps completed sets); e2e reload restore + "finish partial" `form.test.ts`: clean on 2 of 3 sets still no progression | Late-night interruption on a real phone: device script step 3 |
| Q06 | Pass (automated) | unit `coach` Q06, `session` Q06, game (pain sets earn no XP/quest); e2e pain stop + coach omits it + Settings entry | — |
| Q07 | Pass (automated) | unit Q07 (recovery / soreness tiers); e2e very low energy → recovery, unwell → rest | — |
| Q08 | Pass (automated) | unit Q08 (no make-up volume; 2-week break lighter return) | — |
| Q09 | Pass (automated) | unit Q09 (short plan, honest estimate, full rest); e2e 10-minute short/recovery choice | — |
| Q10 | Pass (automated) | unit `coach` + `domain` Q10; e2e picker filter | — |
| Q11 | Pass (automated) | unit `domain` separate IDs; `coach` hammer history doesn't feed curl progression or PRs | — |
| Q12 | Pass (automated) | unit Q12 (setup kept, no max or automatic harder variant) | — |
| Q13 | Pass (automated) | unit `coach` (weaker side drives progression), `session` (separate L/R sets), `progress` (records per side) | — |
| Q14 | Pass (automated) | unit `coach` Q14 + `progress` (180 measurements change no plan, XP, quest, avatar or effort; coach/game never import them); e2e XP unchanged after adding measurements, estimates labelled | — |
| Q15 | Pass (automated) | unit `game` Q15 ×2 (rebuild, reorder, restart, edit, re-import, renamed copies never duplicate); e2e reload keeps the same XP and earned set | — |
| Q16 | Pass (automated) | unit Q16; e2e guided ↔ list mid-session keeps set IDs, completion, timer | Device script step 4 |
| Q17 | Pass (automated) | unit rest from absolute end time; e2e reload restores session and timer, offline reload from the service worker | Real lock/close on iPhone: device script steps 3–5 |
| Q18 | Pass (automated) | unit `backup` Q18 (exact round-trip incl. in-progress session; malformed rejected, never partial) + 13 measurement cases; e2e export → malformed import leaves data → valid restore; v5 round-trip | Files app export/import: device script step 7–8 |
| Q19 | Partial | e2e `update.test.mjs` (8 tests: two real builds, banner, workout blocks update, force update keeps data, offline); `scripts/verify-legacy-upgrade.mjs` this audit: published **0.3.0-alpha.3** (`88750ad`) and **0.3.0-alpha.4** (`5f9c2da`) installs each upgrade to the current `relay-dev` build with their own "Update now" after one relaunch and keep data (PASS ×2) | iPhone: alpha.3 → alpha.4 update with history intact is **device pending** (device script steps 1–2) |
| Q20 | Pass (automated) | unit `coach` + `domain` Q20 | — |
| Q21 | Pass (automated) for AA checks and 44 px targets; Partial overall | New e2e "accessibility probe" (below): 5 tabs × light/dark × 320/390/430 px, all AA checks pass after the light-theme contrast fix; existing reduced-motion and no-overflow checks | VoiceOver, Larger Text/Dynamic Type, notch/home-indicator safe areas: **device pending** (steps 9–11). 44 px target advisory below |
| Q22 | Pass (automated) | `npm run audit:privacy` (CSP `connect-src 'self'`, no trackers, network APIs or secrets); e2e no off-origin requests; published `gh-pages` byte-identical to the audited build; secret-pattern scan of tracked files found nothing | — |
| Q23 | Pass (automated) | unit `coach` + `domain` Q23 (local date keys across DST/midnight; one credited session per local date) | — |
| Q24 | Partial (device) | **Owner-verified on the real iPhone (relay 035, 2026-12-21):** Settings → Export backup → Save to Files produced the backup file in Files, and Import backup… restored it with all workouts kept (done on his live data, before the isolated-store rule). Earlier: Phase 1 install/offline and the alpha.3 update | Install, offline, close/reopen on alpha.4, VoiceOver, Larger Text and safe areas still pending (`IPHONE_TEST.md`); don't repeat the restore on live data |
| Q25 | Pass (automated) | unit Q25 (restricted/pain movements never recommended or substituted); e2e coach plan | — |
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

## Commands run
`npm ci` · `npx playwright install chromium-headless-shell` · `npm run check` (typecheck; unit 135/135; build; privacy audit; e2e 24/24) · `node scripts/verify-legacy-upgrade.mjs <gh-pages 88750ad>` PASS · `… <gh-pages 5f9c2da>` PASS · `diff -rq dist <gh-pages 5f9c2da>` (on `98ae874`, before the CSS fix): identical.
