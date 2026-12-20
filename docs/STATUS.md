# Status

**Current version:** 0.1.0 · **Phase:** 1 complete (manual logging foundation) · **Updated:** 2026-12-20

## Resume here
- Next step: **Phase 2: coaching engine & guided training** (spec §6, Prompt 2 in `SPEC.md` §12). Read `TASKS.md` Phase 2.
- Live app: https://jheitmann38.github.io/Repbound/ (gh-pages branch). The owner confirmed the Phase 1 iPhone checks pass and expects recommended workouts next (Phase 2).
- Product decisions needed for Phase 2: none blocking. The spec's proposed defaults are used unless the product lead changes them.

## Test results (2026-12-20, build sandbox)
- Typecheck: pass (strict)
- Unit: 23/23 pass
- Build: pass (JS ~277 KB min, CSS ~14 KB)
- Privacy audit: pass
- E2E (headless Chromium, phone viewport): 9/9 pass
- Real iPhone (owner, 2026-12-20): **pass**. Home Screen install, setup, manual workout logging, close/reopen mid-workout restore, rest timer after lock, airplane-mode reopen, Export → Save to Files. Not yet checked: import/restore on device, persistent-storage prompt, update flow.

## Known gaps / limitations
- No lockfile and no ESLint yet (the build sandbox had no npm registry access; see ADR-8). Add both on first networked setup.
- Exercise instructions are unreviewed drafts; no images or videos.
- Guided mode, readiness, coach, PRs, charts and XP are not built (the UI labels this honestly).
- Service-worker update flow is implemented but not yet verified across two deployed versions on a real iPhone.
- The rest timer can't alert in the background on iOS; it shows "Rest done" when you return.
- Import is replace-only (no merge) by design for V1.

## Changelog
### 0.1.0 (2026-12-20)
- Phase 1 foundation: PWA shell, onboarding, equipment profiles, 22-exercise library, manual builder and set logging, rest timer, pain stop, history, backup/restore, settings, privacy audit, unit and e2e tests.
