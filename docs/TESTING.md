# Testing

| Command | What it covers |
|---|---|
| `npm run typecheck` | Strict TypeScript over `src/` and `tests/unit` |
| `npm test` | 23 unit tests: exercise library integrity, equipment filtering and known loads, units, time zone/DST dates, rest timer math, session operations (unilateral, partial, pain stop, previous performance, repeat), backup round-trip and 9 malformed cases |
| `npm run build` | Production bundle into `dist/` |
| `npm run audit:privacy` | No external resources, network APIs, trackers or secrets; CSP present |
| `npm run test:e2e` | 9 Playwright scenarios in **headless Chromium** at 390×844 (and 320 px): onboarding + reload persistence, equipment filtering, logging, rest timer, reload restore, pain stop, finish/history, export → malformed import → valid restore, offline reload via service worker, light theme / no horizontal overflow, no off-origin requests |

`npm run check` runs all of them. Screenshots land in `test-results/` (git-ignored).

**Honesty note:** e2e runs in Chromium emulating a phone. It is **not** iOS Safari. Real-iPhone checks (install, standalone offline, close/reopen, Save to Files, restore) are manual. Use the beta script below and record results in `STATUS.md`.

## Real-iPhone beta script (Q24, manual)
1. Safari → app URL → Share → Add to Home Screen. Open from the home screen. It should have no Safari bars.
2. Complete setup, start a workout, log 2 sets. Swipe the app closed, reopen: the workout resumes with the sets intact.
3. Start a rest timer, lock the phone for longer than the rest, unlock: it shows "Rest done" (no background alarm is promised).
4. Airplane mode → close and reopen the app → it loads and history is visible.
5. Settings → Export backup → Save to Files. Confirm the file is in Files.
6. Delete a workout → Import that backup → preview → Replace → the workout is back.
7. Settings → Request persistent storage → note the message.
8. Rotate, use Dynamic Type / larger text, check nothing is clipped under the notch or home indicator.
