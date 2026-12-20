# Task checklist

## Phase 1: Foundation ✅ (v0.1.0)
- [x] PWA shell: manifest, icons, versioned service worker, offline shell, hash routing, base-path safe
- [x] Original visual system: dark charcoal + warm gold, light mode, reduce motion, 44px+ targets, safe areas, focus states
- [x] 5-tab navigation (Today, Train, Progress, Character placeholder, Settings)
- [x] Onboarding: optional, skippable, resumable, autosaved per answer; privacy notice
- [x] Equipment profiles: fixed/adjustable dumbbells (exact settings or "unsure"), bench/incline, bands (label + anchor), supports; multiple profiles, active switch
- [x] Exercise library: 22 V1 exercises with full plain-text content (draft, review pending)
- [x] Manual workout builder (add/reorder/remove, sets, rep/time targets, rest) and draft persistence
- [x] Set logging: prefilled copy-forward, warm-up/working/practice, per-side, reps or seconds, known-load warning, complete/undo
- [x] Rest timer from absolute end time; ±15s/skip
- [x] Pain stop per movement; restricted-movement warnings with safe alternatives
- [x] Finish as complete / ended early / stopped; history by week; session detail; delete
- [x] Backup export (share sheet / download), validated import with preview, atomic replace, delete all, persistent storage request
- [x] Tests: unit + e2e + privacy audit

## Phase 2: Coaching engine & guided training (next)
- [ ] Versioned, pure, explainable coach (reason codes, rule version, inputs) per spec §6
- [ ] Readiness sheet (sleep/energy/soreness/pain) at session start; skipped = conservative
- [ ] Beginner calibration (practice set feedback, confidence states)
- [ ] Session planner: patterns over the week, time budget with honest estimates, drop accessories not rest
- [ ] Double progression table (§6.3) incl. load-jump guardrail, max-load and plateau rules
- [ ] Bodyweight/unilateral/band/time progression (§6.4); rescheduling/missed days/breaks (§6.5)
- [ ] Guided mode sharing the same session state as list mode (Q16)
- [ ] RIR/effort capture where needed; PR computation (comparable sets only)
- [ ] Tests: Q01–Q14, Q16–Q17, Q20, Q23, Q25–Q26

## Phase 3: Character & progress
- [ ] Idempotent XP ledger, levels/ranks, quests, achievements, symbolic avatar/cosmetics (§8)
- [ ] Progress dashboard: PRs, consistency, optional body weight/BIA estimates with source labels (§9)

## Phase 4: QA & release candidate
- [ ] Full Q01–Q26 audit, real-iPhone beta script, release notes

## QA status (Phase 1 scope)
| ID | Status |
|---|---|
| Q01 | ✅ unit: unsure increments add no loads |
| Q05 | ✅ unit (partial save) + e2e (reload restore) |
| Q06 | ✅ unit + e2e (pain stop); XP n/a until Phase 3 |
| Q10 | ✅ unit + e2e (equipment filter) |
| Q11 | ✅ separate IDs; history keyed by exercise ID |
| Q13 | ✅ storage of separate sides (progression in Phase 2) |
| Q17 | ✅ e2e reload/offline; timer from stored end time |
| Q18 | ✅ unit (9 malformed cases) + e2e round-trip |
| Q19 | ◐ cache versioning + user-gated update implemented; upgrade path not yet exercised across two real versions |
| Q20 | ✅ unit: canonical load preserved |
| Q21 | ◐ e2e 320/390 px dark/light, no overflow; full accessibility audit in Phase 4 |
| Q22 | ✅ privacy audit + e2e no off-origin requests |
| Q23 | ◐ date keys/DST unit-tested; weekly consistency/XP in later phases |
| Q24 | ◐ owner-verified on iPhone: install, reopen, timer, offline, export; restore on device pending |
| Q26 | ✅ every onboarding field skippable; app usable |
| Others | Phase 2–3 |
