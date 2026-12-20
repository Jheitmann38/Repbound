# Architecture decisions

## ADR-1: Static React + TypeScript SPA, bundled with esbuild (not Vite)
The spec suggests React + TS + Vite. We use React 19 + strict TypeScript with **esbuild directly** via a ~100-line `scripts/build.mjs`. That means fewer dependencies, one fast build tool, and full control over hashed assets, CSP and the service-worker precache list. Swapping in Vite later is straightforward if needed.

## ADR-2: Hash routing
`#/today`, `#/train`, `#/progress/session/:id`, … Works on any static base path (GitHub Pages serves under `/Repbound/`), never 404s on reload or deep links, and needs no server rewrites. All asset URLs are relative (`./`).

## ADR-3: IndexedDB with a thin hand-written wrapper
Three object stores: `meta` (profile, settings), `equipment`, `sessions`. No wrapper library is needed for this size. Each user action is written immediately; a write queue in `src/data/store.tsx` serializes writes so a later edit can't be overwritten by an earlier one. Restore uses **one transaction** across all stores, so a failure leaves existing data untouched. DB version upgrades must add migrations and never drop stores.

## ADR-4: Pure domain layer
`src/domain/*` holds all rules (sessions, equipment capabilities, backup validation, units, dates) as pure functions with no DOM or React. That makes them unit-testable in Node and ready for the Phase 2 coach engine, which must also be pure, versioned and explainable.

## ADR-5: Raw values are never rewritten
Loads are stored as entered (`{ value, unit }`); display converts. Equipment is never converted between units. Comparisons use `toKg()`. History of each exercise ID is separate (curl ≠ hammer curl).

## ADR-6: Service worker: cache-first shell, user-controlled updates
The build generates `sw.js` with a versioned cache name and an explicit precache list. Install completes only after every shell file is cached. New versions wait; the app shows "Update now" (hidden during an active workout) and only then calls `skipWaiting`. The SW never touches IndexedDB and ignores cross-origin requests.

## ADR-7: Privacy enforced by policy and tests
Strict CSP (`default-src 'self'; connect-src 'self'`, no inline script), `referrer: no-referrer`, system fonts and inline SVG icons only. `scripts/audit.mjs` fails the build on external resources, network APIs in app code, tracker names or secret-like strings. The e2e suite asserts that no request leaves the local origin.

## ADR-8: Offline toolchain constraint (build sandbox)
The engineering sandbox had no npm registry access, so builds used preinstalled packages (React 19.2, TS 6, esbuild 0.28, Playwright 1.63). `@types/react` came from DefinitelyTyped via git, and `csstype` was stubbed locally. A normal `npm install` uses the versions in `package.json`. No lockfile has been committed yet: generate one on the first machine with registry access.

## Deployment
GitHub Pages serves the built `dist/` from the `gh-pages` branch. Source lives on `main`. See `DEPLOY.md`.
