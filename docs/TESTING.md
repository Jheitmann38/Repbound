# Testing

| Command | What it covers |
|---|---|
| `npm run typecheck` | Strict TypeScript over `src/` and `tests/unit` |
| `npm test` | 57 unit tests. Phase 2: coach readiness tiers, calibration, double progression and guardrail, bodyweight/band/time/unilateral, plateau, breaks, time budget, equipment/restriction/pain filters, guided/list shared state, units, DST, PRs, v1→v2 migration. Phase 1: exercise library integrity, equipment filtering and known loads, units, time zone/DST dates, rest timer math, session operations (unilateral, partial, pain stop, previous performance, repeat), backup round-trip and 9 malformed cases |
| `npm run build` | Production bundle into `dist/` |
| `npm run audit:privacy` | No external resources, network APIs, trackers or secrets; CSP present |
| `npm run test:e2e` | 11 Playwright scenarios (Phase 2 adds check-in → plan → guided practice set, effort and flag → list switch → reload → finish with Next time; 10-minute short/recovery/unwell). Phase 1: in **headless Chromium** at 390×844 (and 320 px): onboarding + reload persistence, equipment filtering, logging, rest timer, reload restore, pain stop, finish/history, export → malformed import → valid restore, offline reload via service worker, light theme / no horizontal overflow, no off-origin requests |

Phase 4 adds an **accessibility probe** to the e2e suite (`tests/e2e/a11y.mjs`): accessible names from Chromium's accessibility tree, WCAG AA text contrast, 24×24 px and 44×44 CSS px targets, visible keyboard focus, `lang`, one `h1` and no overflow, on every tab in light and dark at 320/390/430 px. It writes `test-results/a11y-report.json`.

Relay 045 adds `tests/e2e/hardening.test.mjs` (imports, injected storage failures, dialogs, announcements, runtime CSP; each in its own isolated context) and `tests/unit/privacy.test.ts` (the static scan against inert text).

**One-off scripts, not part of `npm run check`** (run `npm run build` first; get old builds with `git archive <gh-pages commit> | tar -x -C <dir>`):
- `node scripts/verify-legacy-upgrade.mjs <old-build-dir>`: an old install updates itself and keeps its data.
- `node scripts/verify-legacy-backups.mjs <old-build-dir>...`: backups exported by old builds import unchanged.
- `node scripts/benchmark.mjs [samples]`: timings with 0, 52 and 104 weeks of fictional history. About 5 minutes for 20 samples; close other programs first.

`npm run check` runs everything in the table. Screenshots land in `test-results/` (git-ignored).

**Other browsers:** set `REPBOUND_E2E_CHANNEL` to run the e2e suites in an installed Playwright channel, e.g. PowerShell `$env:REPBOUND_E2E_CHANNEL='msedge'; npm run test:e2e` (Windows Edge). Unset = bundled Chromium.

**Honesty note:** e2e runs in Chromium emulating a phone. It is **not** iOS Safari. Real-iPhone checks (install, standalone offline, close/reopen, Save to Files, restore) are manual. Use the beta script below and record results in `STATUS.md`.

## Real-iPhone beta script (Q24, manual)
The current script is `IPHONE_TEST.md` (Phase 4: backup first, no deletions). The steps below are the earlier Phase 1 version.
1. Safari → app URL → Share → Add to Home Screen. Open from the home screen. It should have no Safari bars.
2. Complete setup, start a workout, log 2 sets. Swipe the app closed, reopen: the workout resumes with the sets intact.
3. Start a rest timer, lock the phone for longer than the rest, unlock: it shows "Rest done" (no background alarm is promised).
4. Airplane mode → close and reopen the app → it loads and history is visible.
5. Settings → Export backup → Save to Files. Confirm the file is in Files.
6. Delete a workout → Import that backup → preview → Replace → the workout is back.
7. Settings → Request persistent storage → note the message.
8. Rotate, use Dynamic Type / larger text, check nothing is clipped under the notch or home indicator.

## Phase 2 iPhone beta script (manual)
1. Open the installed app. If "An update is ready" shows, tap **Update now**. Settings → About should show 0.2.0.
2. Today → pick your time → **Start workout** → **All good today**. Check the plan uses only your equipment and the weights you listed. Open **Why this plan**.
3. **Start workout** (opens in Guided). Do the practice set, say how it felt, finish the movement, answer **Reps left?** on the last set; try the flag icon.
4. Switch to **List** mid-workout: the same sets are done. Switch back. Swipe the app closed and reopen: it resumes.
5. **Report pain** on one movement → it stops; Settings → Movements to avoid shows it. Finish → check **Next time** and any records.
6. Next session: confirm the other workout (A/B) and that weights only went up where you had reps to spare.
