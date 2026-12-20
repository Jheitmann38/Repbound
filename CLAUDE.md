# Repbound — engineering notes for AI-assisted sessions

Read in this order before changing anything:
1. `docs/STATUS.md`: current phase, what's done, known gaps, next step.
2. `docs/SPEC.md`: product source of truth (sanitized handoff). Product/training rules are owned by the product lead; engineering owns architecture/code/tests.
3. `docs/TASKS.md`: phase checklist and QA IDs (Q01–Q26).
4. `docs/ARCHITECTURE.md`: decisions and why.

Rules that never bend:
- No real user data, screenshots, backups, names or health details in the repo, CI or issues. Fictional fixtures only.
- No network calls from app code, no analytics, no external scripts/fonts. CSP `connect-src 'self'` is enforced and audited.
- Unknown stays unknown: never infer dumbbell increments, 1RMs, band force or readiness.
- Pain stops a movement; nothing (quests, XP, progression) may override it.
- Don't present unbuilt features as working. Label manual/demo modes.
- One phase per approved cycle. Run `npm run check` (typecheck, unit, build, privacy audit, e2e) before committing.

Layout: `src/domain` (pure logic, unit-tested) · `src/data` (IndexedDB + React store) · `src/ui` (screens) · `scripts/` (build, serve, audit) · `tests/unit`, `tests/e2e`.
