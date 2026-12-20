# Repbound

An original, mobile-first strength-training app with RPG progression, built as an installable PWA.
**Local-first:** workouts, equipment and settings live only on your device. No account, no server, no analytics.

**Status:** Phase 1 of 4 (manual logging foundation). See [docs/STATUS.md](docs/STATUS.md).

## Use it

- App: https://jheitmann38.github.io/Repbound/ (once GitHub Pages is enabled)
- iPhone install: open the link in **Safari**, tap **Share → Add to Home Screen**, then open Repbound from the home screen once while online so the offline cache finishes.
- Back up regularly: **Settings → Export backup → Save to Files.** See [docs/BACKUP.md](docs/BACKUP.md).

## What works in Phase 1

- Onboarding (optional, skippable, autosaved), equipment profiles with verified loads only (no guessed increments)
- 22-exercise library with plain-text setup, cues, breathing, mistakes and safety notes (draft, pending review)
- Manual workout builder → set-by-set logging with prefilled values, warm-up/working/practice sets, per-side logging, rest timer, pain stop
- History grouped by week, session detail, delete with confirmation
- Full JSON backup/restore (validated, previewed, atomic), delete-all, persistent-storage request
- Offline app shell, dark/light theme, reduce motion, lb/kg display

Not yet built (and not faked): adaptive coach, readiness check, guided mode, PRs, charts, XP/character. See [docs/TASKS.md](docs/TASKS.md).

## Develop

```bash
npm install          # React, TypeScript, esbuild, tsx, Playwright
npm run typecheck    # strict TypeScript
npm test             # unit tests (node:test via tsx)
npm run build        # → dist/ (static, hashed assets, service worker)
npm run audit:privacy
npm run test:e2e     # headless Chromium against dist/ served at /Repbound/
npm run serve        # http://127.0.0.1:4173/Repbound/
```

Docs: [Spec](docs/SPEC.md) · [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Testing](docs/TESTING.md) · [Deploy](docs/DEPLOY.md) · [Exercise review](docs/EXERCISE_REVIEW.md)

Not a medical device. Stop any movement that causes pain; seek professional advice for persistent pain or unexplained fatigue.
