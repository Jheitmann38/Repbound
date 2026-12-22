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
- **Relay 051:** pure update decisions live in `src/updateLogic.ts` (check coalescing, bounded registration wait, the Force-update repair order, controller-change classification) and are unit-tested with injected fakes; `src/update.ts` wires them to the browser. "Force update" repair = re-check → unregister → re-check → marker → gated reload; it registers the worker again if anything changed (two tries) and never deletes shell caches itself (the new worker's activate does). If re-registering fails, stale references are dropped, a plain offline warning is shown, and every later check verifies the registration with the browser and registers again until a worker is active (relay 053). A worker that becomes redundant without being installed is an install failure (`install-failed`): Force update never repairs on it (relay 057). A controller change from another tab only offers a gated Restart; nothing navigates by itself.

## ADR-7: Privacy enforced by policy and tests
Strict CSP (`default-src 'self'; connect-src 'self'`, no inline script), `referrer: no-referrer`, system fonts and inline SVG icons only. `scripts/audit.mjs` fails the build on external resources, network APIs in app code, tracker names or secret-like strings. The e2e suite asserts that no request leaves the local origin.

## ADR-8: Offline toolchain constraint (build sandbox)
The engineering sandbox had no npm registry access, so builds used preinstalled packages (React 19.2, TS 6, esbuild 0.28, Playwright 1.63). `@types/react` came from DefinitelyTyped via git, and `csstype` was stubbed locally. A normal `npm install` uses the versions in `package.json`. A `package-lock.json` was generated with registry access on `relay-dev` (2026-12-21); use `npm ci`.

## ADR-9: Coach engine is pure, versioned and explainable (Phase 2)
`src/domain/coach/` holds readiness tiers, per-exercise progression, the session planner, schedule/weekly status and PR computation as pure functions. Every output carries `RULES_VERSION` (`coach-1.0.0`) and reason codes from one table (`rules.ts`) whose plain-language text is what the UI shows. Thresholds (load-jump guardrail, break length, plateau window, time-estimate constants) live in `CONFIG`, are conservative design defaults from the spec, and are not presented as medical facts.
- **Deterministic**: candidates are ordered by familiarity → difficulty (beginners) → fixed list order → ID. No randomness.
- **Unknown stays unknown**: loads come only from verified equipment; "unsure" adjustables give no loads; bands never get a force; no 1RM estimates.
- **Stored snapshot, derived truth**: the plan and per-exercise advice are copied onto the draft session for history, but confidence, PRs and next-time advice are always recomputed from raw sets.
- **Guided and list are two views of one `Session`**: no separate state; only `mode` is remembered.
- **Pain**: a pain report adds a `source: 'pain'` restriction; the planner also excludes any movement whose latest exposure was pain-stopped until the user clears it (`painReviews`).
- **Time**: estimate = warm-up + 60 s transition per movement + work (4 s/rep, ×2 for one side at a time) + every rest period (shorter after a light practice set). Fitting drops accessories first, then sets; rest is never compressed. If even the floor doesn't fit, the plan says so.

## ADR-10: XP ledger is derived, never stored (Phase 3)
`src/domain/game/buildLedger` recomputes the ledger from raw records (sessions, learned list, equipment confirmation, check-ins, target history) on every change. Each event has a deterministic ID from what it rewards (a local date, a week, an exercise, a quest ID), carries source ID, timestamp, rules version, amount and eligibility, and is inserted at most once. So duplicate awards after edits, restarts or imports are structurally impossible, and destructive edits simply recompute. Trade-off: deleting the session behind an award removes that award (spec: recompute on destructive edits). Target changes are kept as history and apply forward only: the target in effect at a week's start holds for that week, and a first-ever target counts only days from when it was set, so no change can create a past award. The coach never imports `game/`; the game reads only raw records and the pure PR comparison in `coach/prs.ts`.

## ADR-11: Achievements and skill tree are a view of the ledger (Phase 3 Part 2A)
`src/domain/game/skills.ts` maps each approved quest to one branch and icon (from the product-reviewed package) and derives earned/locked state from `Ledger.quests`. Nothing is stored and nothing feeds back into XP, so the tree can't create or duplicate awards. Requirement text is the catalog's criteria, unchanged (product-owned).

## ADR-12: Progress dashboard is a read-only view; measurements are isolated (Phase 3)
`src/domain/progress/` derives weekly consistency (same counting rule as the Today card) and exercise records (grouped `computePRs`, so one set of eligibility rules) from raw sessions on every render. Optional body measurements are raw user entries in their own `meta` record, not in the profile, so nothing that reads the profile (coach, ledger, avatar) sees them; `buildLedger`'s input type excludes them and a unit test checks coach/game never import them. Storing them as a `meta` record instead of a new object store keeps IndexedDB at version 1, so rolling back to an older build can't fail with a version error (an older build ignores the record; restoring through it would drop measurements). Charts are small hand-written SVGs with a text summary as their accessible name and the raw entries listed beside them.

## Deployment
GitHub Pages serves the built `dist/` from the `gh-pages` branch. Source lives on `main`. See `DEPLOY.md`.
