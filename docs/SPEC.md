> **Sanitized copy** of the product & developer handoff (v0.1, 2026-12-20), stored as the source of truth for engineering. Personal details (owner name, the owner's actual equipment, personal health references) were removed before committing to this public repository.

# REPBOUND — Product & Developer Handoff
**Version:** 0.1 | **Date:** 2026-12-20 | **Status:** Discovery complete, ready for gated implementation | **Working name:** Repbound (unverified branding)

## 0. Operating contract

This is an original mobile-first personal strength-training PWA, not a clone or a medical device. ChatGPT is product/research lead; Claude is engineering owner. The owner is the primary beta tester. Claude has GitHub access. Do not add an AI API, subscriptions, nutrition plans, medical diagnoses or external accounts to V1. Do not use personal photos, actual health records, private biometric data or real names as committed fixture data. Use fictional seed data. All real profile/history data is entered at runtime on the user's device. App recommendations must remain transparent and overridable where safe; safety stops must not be overridden by quests or progression.

This document provides product and testable engineering rules. Precise training defaults are conservative design proposals, not universal exercise-science thresholds or personal medical prescriptions. Exercise content and behavior must pass review before release. The software is not a substitute for professional assessment.

## 1. Product vision and definition of success

Make a complete beginner's real-world strength training feel like an engaging RPG while preserving the usefulness of a professional training log. The user should be able to open the app, choose available time, answer a compact readiness check, receive a sensible session, learn an unfamiliar movement, complete sets, rest, and see exactly what to do next time. Every recommendation has a reason and an appropriate alternative. The user does not need to know their one-rep max, body-fat precision, or starting strength to use the app.

Success criteria:
- A returning user can begin a recommended session in under three taps after the home screen (readiness questions can appear in one compact sheet). Avoid repeated surveys, unnecessary text and unavoidable modal interruptions.
- A set can be recorded with a single confirmation when prefilled values are correct; editing actual weight/reps is easy. A session can be paused, resumed, ended early or completed without data loss.
- Workout generation is deterministic, appropriate for equipment, experience, time and training history; it does not prescribe arbitrary volume or nonexistent weights.
- Progress remains meaningful when scale weight is stable; no punishment for rest, skipped days, or changing goals.
- The installed PWA works offline after initial load, and history survives ordinary reloads and app updates. Backup/restore is tested; no guarantee against OS/browser erasure.
- Real data never leaves the device through the app in V1. No backend expense or runtime paid AI API.
- The core is functional on iPhone first, responsive on desktop. Do not claim native HealthKit or Apple Watch access in V1.

## 2. Personalization and decisions from discovery

Default onboarding design: beginner, home first (eventual gym), flexible schedule, 20–30 minute typical workout, automatic coach and manual mode, broad muscular physique goal, balanced strength and hypertrophy with optional composition tracking. Selected priorities: chest, shoulders, biceps, triceps, traps, back/lats, abs/core, glutes. Support legs and other major groups as well. Use a reference weight goal only if the user opts in; no mandated weight, time-to-weight projection, calorie deficit, body-fat target, or physique guarantee.

Equipment profile example (editable, entered at runtime; no real user's equipment is stored in the repo): a pair of adjustable dumbbells, a few fixed dumbbell pairs, an adjustable bench, resistance bands, stairs. Adjustable increments are unknown: require user to enter actual available settings or choose "unsure"; do not infer 2.5 lb or 5 lb increments. Support future gym profile separately. Equipment settings include weight convention (per dumbbell vs total, bodyweight variant, time), available increments or exact weights, unilateral side, optional band identifier/resistance label. Do not convert uncalibrated band resistance to exact pounds.

A beginner can select "not tested" for every exercise. Support previously known set logs, e.g., incline push-ups at a specified setup and repetitions. Do not estimate a 1RM from high-repetition or untested exercises. If a user reports pain with some movements, suppress or modify those movements; use a neutral restriction field rather than diagnosing a condition. Persistent unexplained fatigue or pain requires advice to seek professional evaluation before escalating training.

Optional initial data: age bracket or age, equipment, experience, goals, session preferences, exercise restrictions, past performance, body weight, optional scale body-fat/lean-mass estimates, privacy notice. Do not make biometric tracking mandatory. Allow onboarding to be skipped or resumed. Store goals independently of real/virtual body size. No photographs in V1.

## 3. Features and scope

| Priority | Deliverable |
|---|---|
| P0 | Responsive PWA shell, onboarding, equipment, local data, backup and restore, workout logging and history |
| P0 | Coach planner, conservative calibration, progression engine, pain/recovery adjustments, test suite |
| P0 | Guided and overview workout logging, rest timer, core exercise library and explanations |
| P1 | RPG progression, avatar evolution, cosmetic unlocks, personal quests and skill trees |
| P1 | Progress dashboard, PRs, optional weight and estimated body composition charts, consistency |
| P2 | Additional exercises/equipment, richer licensed artwork, advanced reporting; later evaluation only |
| Out of scope | Cloud sync, social feed, competitive leaderboards, user photos, calorie/macro/meal plans, AI chat/API, health-device integrations, paid plans and app-store release |

A useful fitness core precedes expanded game artwork. Do not present mock features as functional. If phase 1 does not yet have the real coach engine, label the limited workflow as manual or demonstration only; never display simulated recommended workouts as real personalized coaching.

## 4. Information architecture and screen requirements

Bottom navigation (five accessible tabs):
1. **Today**: next suggested session and concise reason, duration, focus; Train button; readiness check; choose mode and time; recovery option; quest summary; resume active session above other actions.
2. **Train**: equipment profile, manual workout builder/pick a focus, upcoming exercise list, guided mode and list mode toggle, recommended sets/reps, alternatives, previous performance, completed-set controls, timer.
3. **Progress**: optional metrics, history, exercise PRs, trend filters (4/12/26 weeks), weekly consistency and training frequency; no judgments of physique.
4. **Character**: symbolic avatar, rank, XP progress, skills, quests and unlocks. Distinguish earned game level from biological muscle measurement.
5. **Settings**: equipment profiles, preferences, unit choices, restrictions, accessibility, backup/export/import, history deletion, app information, evidence and limitations.

Today flow:
- First time: concise introductory screen -> onboarding (one question/sheet, autosave as answered) -> equipment -> goal -> "Start first session" OR defer.
- Returning: default recommended mode visible; select current time 10/15/20/25/30/45 minutes, optional manual duration. Ask readiness when beginning a session, not at startup repeatedly. If user chooses a short window, offer short workout, recovery, or reschedule; user decides.
- Readiness sheet: sleep adequacy (good/okay/poor), energy (ready/low/very low), local soreness (none/mild/strong; optional body region), pain (none/yes; follow-up affected region or specific movement). Separate soreness from pain. Immediate concerning symptoms require stop/seek appropriate help; the app must not diagnose. If skipped, clearly indicate coach has limited info and choose conservative behavior rather than falsely claiming readiness.
- Workout preview: focus, projected duration, required equipment, rationale, editable exercises. Explain that timing is approximate. Allow replace/reorder/skip without losing logged work. If time too short for minimum quality, offer alternatives; do not compress all rest periods.
- Guided view: exercise title, visual/step instruction button, previous result, target weight and reps, actual editable weight/reps; complete set; next set or next exercise; rest timer auto-start. Optional notes and context-specific effort question. No forced quiz after every set.
- List view: same session state, all exercises and sets in order, editable weight/reps and completed checkmarks. Switch guided/list without duplicating or resetting.
- Recovery/finish: complete, partial or stop; reason optional; show actual sets, new PRs (if qualified), recommendations for next session, XP earned; no celebratory animation for pain or exhaustion. Alternative date scheduling is user choice.
- Exercise detail: readable setup, movement, breathing, technique, common mistakes, warning signs, equipment and substitutions. Explain one cue at a time; expandable detailed instructions. Never imply video or image is verified if it is not. All media is original or appropriately licensed, with provenance. Avoid arbitrary stock exercise images that show another movement.

### Design direction (proposed; designer free to refine)
Premium strength club + modern RPG. Near-black charcoal backgrounds, warm ivory text, muted graphite cards, a bold acid-lime or warm gold primary accent, accessible contrast and neutral feedback colors. Use a restrained number of decorative elements in functional screens, generous spacing, high legibility, no text embedded into essential images. Large touch targets (aim 44+ CSS px), safe-area padding, dark-first with light/accessible mode, reduce-motion option, screen-reader names, keyboard navigation on desktop, visible focus states. No copying another proprietary app. Character art stylized, original, scalable, with separate cosmetic and rank layers; no photos or realistic projections of the user's actual body.

## 5. Evidence-to-policy mapping

A. ACSM 2026 overview of 137 systematic reviews supports progressive resistance exercise, multiple weekly exposures, higher volume for hypertrophy (approximately 10 or more weekly sets per muscle group in evidence reviewed), heavier loads for maximal strength, and no consistent need for momentary failure. Application: use simple repeated training patterns with adequate effort, start below optimal trained volume, build gradually; avoid forcing heavy loads or failure for beginners. Target ranges are contingent on tolerance.
B. Plotkin et al. 2022 short lower-body trial supports rep or load progression for muscular adaptation. Application: double progression is the default; progression by repetitions is especially useful with limited home weights.
C. Binmahfoz et al. 2025 review of resistance exercise during dietary weight loss found benefits for fat-free mass preservation and fat loss without meaningful extra total mass loss. Application: success is independent of scale change; no promise of muscle gain while losing weight.
D. Frija-Masson et al. 2021 found inaccuracies in consumer smart scale body-composition estimates. Application: store source and label estimates; don't calculate exercise selection, XP, safety or diet decisions from a single reading.
E. 2024/2025 digital-health gamification meta-analysis found small improvements in activity-related outcomes, not guaranteed resistance-training adherence. Application: rewards for training process and safe recovery; no endless volume grinding, weight-loss rewards or punitive streaks.

References in section 13. These sources do not validate every exact threshold in sections 6–8; proposed defaults must be treated as configurable, conservative engineering rules.

## 6. Coaching engine: deterministic, explainable and testable

Keep exercise selection, scheduling, readiness and progression separate from UI and gamification. Each output includes reason codes, short rationale, rule version and actual inputs. Build as pure functions where practical, independently unit-testable. Avoid invented medical interpretations or exact recovery percentages. Unknown data is unknown, not 0. User may choose manual weights/reps within available equipment and log any activity, but a pain stop must remain a stop for that movement; log without prescribing the painful action.

### 6.1 Beginner calibration and session structure
- First sessions emphasize learning and repeatable technique, not testing limits. When appropriately ready, start with 2–3 nonconsecutive full-body sessions/week as a proposed default; flexibility takes precedence over a rigid split. Use 4–5 movements per 20–30 minute session, typically 1–2 working sets initially, warm-up as appropriate. Include major patterns over the week: press, pull, knee-dominant, hip hinge, core/stability, selected accessories. Rotate two simple sessions so key exercises repeat. Allow 10–15 minute abbreviated sessions with a smaller exercise count and realistic rests.
- Continue 2–3 full-body sessions as practical; later allow upper/lower or other schedule when the user's availability, consistency, preference and recovery support it. Prioritize selected groups with spare volume, not by excluding legs/core or pulling movements.
- Initial planning heuristic: about 4–6 direct working sets per major muscle group across a typical beginner week when tolerance permits, not a compulsory quota. Accessories and overlapping compounds count separately as direct and secondary exposure, not full double count. Never force catching up on a missed volume target. After several successful weeks, consider gradually approaching roughly 8–10 direct sets for priority groups as appropriate; not required, not instant. Increase only one programming variable at a time when feasible, avoid automatic loads/volume from appearance estimates, and never force a deadline.
- Baseline not known: offer light available setting and a brief practice set; show clear technique instructions. Coach asks if practice set was easy, challenging with 2–3 clean reps left, very hard, or painful. If easy and form good, another modest exploratory set can be offered after adequate rest; don't require exhausting ladder tests. If hard/unknown, maintain or lower. Save confidence (unverified/calibrating/established). No mandatory 1RM.
- Rep range defaults: compound 8–12; accessories 10–15; bodyweight variant 6–12 or 8–15 according to ability; time-based holds use seconds. These ranges are practical app heuristics, not claims of uniquely optimal ranges. Rest roughly 90–150s for demanding compound movements and 60–120s for accessories, adjustable longer if needed. During calibration stop well before form breakdown. Aim for about 2–3 clean reps in reserve in normal working sets; initial practice can be easier.
- Keep workout time estimate honest: warm-up + movement setup + estimated set duration + rest + transitions. If no fit, drop lowest-priority accessories rather than sacrificing needed rest. User can shorten, recover or postpone.

### 6.2 Exercise selection
Filter candidate library by:
1. Available equipment and actual weight settings; compatible bench angle and safe setup.
2. Explicit safety restrictions and movements flagged painful (exclude pending review).
3. Experience level and movement difficulty, meaningful regressions.
4. Readiness, recent load and local soreness.
5. Program pattern and weekly coverage; prioritize goal groups without chronic neglect.
6. Familiarity, prior exercise performance and user preferences.
7. Time budget.

Tie-break by stable exercise ID and historical preference; do not randomize for novelty by default. Substitution uses matching movement pattern/primary muscle and available equipment, while respecting restrictions. Keep history of each variation separate, with links to prior variant but no invalid comparisons. Do not rank workouts by calories burned.

### 6.3 Double progression decision table (per exercise variation and weight convention)
Only compare complete working sets from similar variation, load, reps range and relevant technique context. Never count warm-ups as working sets. Don't interpret skipped sets or missed days as failures.

| Input state | Next recommendation |
|---|---|
| Unknown load/form | Calibrate conservatively; don't estimate max |
| Pain during movement | Stop movement; flag and exclude until appropriately reviewed; offer pain-free alternative only if appropriate |
| Target met at top of range on all planned sets, clean form, adequate effort (~2+ reps left), no pain, no significant recovery flag | Suggest smallest known safe available increase next session; return toward lower end of range |
| Top range met but last set near failure / technique deteriorates / effort unknown | Keep weight; repeat; reassess |
| Reps within range, good quality, not all sets at top | Keep weight and suggest 1–2 additional total clean repetitions next comparable session if appropriate |
| Below lower range / repeated poor form or failure | Reduce to smaller known setting, or easier regression; no forced failure |
| Unexpected poor session after poor sleep | Do not infer loss of strength from one session; hold/decrease for today's readiness |
| Missing weights/previous partial session | Do not progress based on incomplete data; ask for calibration or repeat |
| Next available load jump is large (e.g., 12 to 20 lb) | Prefer rep progression or suitable variation; clearly label large jump and offer lower-load option; no automatic big step |
| Maximum available load | Progress within a sensible rep range if suitable, adjust variant/technique or discuss future equipment; never claim nonexistent weight |
| Plateau across ~3 comparable exposures | Ask about rest, form, setup and recovery; consider maintaining/reducing volume or adjusting exercise; no automatic escalating prescription |

Suggested load-jump guardrail: proposed threshold more than 10% of current external load or more than 5 lb per dumbbell, whichever is stricter; low starting loads may yield a large percentage step, so ask confirm and offer trial/regression. Threshold is a conservative design decision, not medical evidence. Avoid repeated prompting. Log recommendation and user choice. For an experienced eligible user, configurability may be added later.
Example: 15-lb curls, 3 planned sets 8–12. History 10/9/8 -> 12/10/9 -> 12/12/11 -> 12/12/12 with appropriate technique and reserve. Next session can recommend the next actually available conservative increment. If next known load is 20 lb, hold/offer safe variation rather than automatic 20. A 50-lb x 10 strict curl is an aspirational long-term quest, not a mandatory target or deadline.

### 6.4 Bodyweight, unilateral, bands and time
- Bodyweight movement progression is separate from dumbbell progression. For incline push-ups store exact support height or descriptive setup/angle, stability and reps. Qualify advancement after comparable clean sets at upper range with reserve; use the next stable slightly harder variant only after user confirms setup and comfort. No extrapolation from 25 high-incline reps to floor 1RM.
- Unilateral exercises store right/left results or explicitly "same both"; progress using the more conservative side, not two combined reps or total load. User chooses if asymmetry requires adjustment. Do not diagnose imbalances.
- Bands use label/anchor/config; do not assign exact force unless known. Time-based holds progress in small duration or variant steps, body position recorded. Avoid floor movements when direct pressure is a restriction. Store actual metric (reps, seconds, load, variation) distinctly.

### 6.5 Readiness and rescheduling
Simple rule tiers, not a quantified medical recovery score:
- Ready / mild muscle soreness: normal plan if warm-up tolerable.
- Poor sleep or low energy: maintain or offer shortened/lighter plan; ask user, avoid load promotion for that session.
- Strong local soreness: avoid hard direct work for that region, offer other areas or recovery.
- Very low energy, illness, concerning symptoms or pain: stop affected action; recommend recovery or appropriate medical guidance rather than pushing. Do not diagnose or encourage completing quests. User may log abandoned session without penalty.
- Missed days: schedule next sensible pattern based on last completed training and available time; do not double sets or make up lost days.
- Extended break (~2+ weeks, design heuristic): offer lighter/shorter return and re-calibration, not previous load as a certainty.
- Repeated poor performance: avoid automatic intensification, prompt to review sleep, rest and recent training; if persistent unexplained fatigue or pain, seek professional advice before hard training.
- Manual choice must still display applicable restrictions. Do not force exercise through reported pain.

## 7. Exercise library specification

V1 core exercise IDs and substitution groups. These are candidate movements; coach must filter by actual equipment/setup, readiness and tolerance. Use plain text, a reputable instructional reference/rights check, and a review checklist before publishing images or videos. Each exercise must have exercise ID, name, difficulty, movement pattern, primary/secondary muscles, equipment requirements, load convention, reps/time, warm-up/rest defaults, stable setup description, numbered cues, breathing guidance, common mistakes, warnings, regressions/progressions, alternatives and provenance. No medical contraindications invented from images.

| Candidate | Pattern / primary focus | Safer progression context |
|---|---|---|
| Elevated push-up | Horizontal push / chest, triceps | Wall or higher stable support -> lower stable support -> floor when appropriate |
| Dumbbell bench press | Horizontal push / chest | Flat bench, light dumbbells, stable setup |
| Incline dumbbell press | Push / upper chest | Verified incline setting; use light weights or substitute |
| Standing dumbbell shoulder press | Vertical push / shoulders | Light load; avoid excessive arch; alternative pain-free press |
| Dumbbell lateral raise | Shoulder abduction / lateral delts | Light load; controlled reps |
| Chest-supported dumbbell row | Horizontal pull / back | Supported incline, comfortable setup |
| Single-arm supported dumbbell row | Pull / lats, upper back | Stable support, log each side |
| Band row | Pull / back | Only if anchor and band integrity verified; no unsafe improvised anchors |
| Reverse fly (supported if possible) | Rear delts, upper back | Light and controlled, unforced range |
| Dumbbell shrug | Elevation / traps | Controlled lift and lower, no shoulder rolling |
| Standing supinated dumbbell curl | Elbow flexion / biceps | Upper arms controlled; no swinging or lumbar extension |
| Hammer curl | Elbow flexion / arms | Neutral grip; comparable per-dumbbell records |
| Supported triceps kickback | Extension / triceps | Light load, stable support |
| Standing band triceps pressdown | Extension / triceps | Only appropriate secure anchor; alternative if unavailable |
| Sit-to-stand / squat to stable support | Knee-dominant / legs | Bodyweight first, stable support of known height |
| Goblet squat | Knee-dominant / legs | One weight total, range and stability tolerated |
| Supported split squat | Knee-dominant / legs/glutes | Balance support, bodyweight before load |
| Dumbbell Romanian deadlift | Hip hinge / glutes, hamstrings | Teach hip hinge, controlled range; light load |
| Standing calf raise | Calves | Stable support, controlled motion |
| Incline plank | Core / trunk stability | Stable higher support, lower as tolerated |
| Bird dog | Core / trunk stability | Only if comfortable kneeling; log time or reps each side |
| Suitcase carry | Core, grip | Clear walking space, light weight, per side, range/time unit |

Example complete movement content requirements:
- Strict curl: stand comfortably with one dumbbell in each hand, palms facing forward as comfortable; shoulders relaxed, upper arms near ribs. Lift with elbows while keeping torso still; lower with control; breathe naturally/exhale on lift. Stop if pain or significant discomfort; avoid jerking and swinging. The coach detects only self-reported form, never claims camera verification.
- Elevated push-up: use a secure, immovable support; hands roughly shoulder width; create a stable body line, bend elbows under control then press up, no forced depth that causes pain. Note actual support height and technique. Stable higher support is easier. Do not use a movable chair.

## 8. RPG and incentive system

Original symbolic avatar growth: rank, XP, gear, aura and selectable cosmetics. Include evolving muscle-group visualization but represent training skill and effort, not predicted physical anatomy. Display "Game progress—not measured muscle size." Avatar changes should be art tiers, not a shrink-to-win model. Character style can be premium stylized graphic art, no real photos.

Proposed XP policy, tunable after testing:
- Completing one scheduled/intentional workout: 100 XP; meaningful partial workout safely ended: 40 XP; cap workout completion rewards to one credited session/day to avoid grind. Additional split sessions may be logged without duplicate completion XP. Do not reward volume, calories burned, pain tolerance, rapid weight loss, failure, or heavy load in isolation.
- Technique learning/checklist: 20 XP once per exercise variant; self-reported, not proof of perfect form.
- Weekly consistency: 100 XP once when planned flexible weekly target (e.g., 2–3 sessions initially) is met. Target may adapt prospectively, without penalizing recovery.
- Planned recovery/check-in: 25 XP once per applicable day; cannot farm alongside full workout bonus for same scheduled day. Appropriate safe stop may earn check-in/partial credit; no sensational rewards for injury.
- First valid milestone or named quest: 50–150 XP once per ID, not unlimited repetitive PR farming. PR recognition can be informational. Quests must use safe criteria and not supersede program.
- Level target for MVP: every 500 cumulative XP unlocks next level (level = floor(XP/500)+1); optional future curve. Start with 10 symbolic avatar cosmetic tiers, retain earned progress when plans change. Define rank names, achievement metadata, unlock requirements explicitly.
- Suggested ranks: Recruit (1–4), Apprentice (5–9), Iron Adept (10–19), Forge Knight (20–34), Vanguard (35–49), Ascendant (50+). Treat names as fictional, not physiological grades.
- Quest types: learn a movement; complete a planned weekly challenge; repeat calibrated exercise with clean form; improve comparable PR; complete recommended recovery; equipment inventory; complete 10/25/50 sessions. Long-term personal target (strict curls 50 x10) can be tracked even if it takes longer and is currently impossible with equipment; never schedule workouts to force its completion.
- XP ledger is idempotent: event ID, source record ID, timestamp, rule version, amount, eligibility. Recompute deterministic derived XP on destructive edits or imports, avoid duplicate events. For partial/set completion corrections, respect completed session source. No XP loss for rest or missed sessions. No loot boxes, ads, purchases or countdown manipulation.
- Visuals: subtle haptics/audio optional if supported; no auto sound on first use; reduce-motion setting and skip animations. Design distinct cosmetics, no copyrighted branded characters.

## 9. Metrics and data model

Core entities and illustrative fields, not locked schema:
- Profile: ID, preferences, experience, goals, optional units, created/updated. No required legal names, DOB or health history.
- EquipmentProfile: ID, name, actual loads per type, adjustable flags, uncertainty, item IDs, active profile.
- ExerciseDefinition: versioned stable ID and metadata (section 7).
- Plan/Session: UUID, logical local training date + timezone, start/end epoch, planned and actual exercise instances, source mode, status (draft/in-progress/partial/completed/abandoned), readiness reference, reason codes, rules version, estimated time.
- ExerciseInstance: exercise ID/variant/equipment, target and actual sets, target ranges, order, substitutions, note, pain flag.
- Set: UUID, type (practice/warmup/working), actual load/units/convention, reps/time, side, completion, optional RIR band (4+, 2–3, 1, 0, unknown), form quality, pain, duration and timestamps. Persist each action.
- Readiness: date/session ID, sleep/energy/soreness/pain flags, optional region and notes; no inferred medical diagnoses.
- Progress record: measurement type, value/unit, timestamp, method (self-reported scale/BIA/etc.), optional note, source. Body weight, estimated body fat, estimated lean mass and training consistency optional; no mandatory waist or photo. Do not infer missing lean mass, or label BIA as true muscle mass. Distinguish fat-free mass from muscle mass. May display optional weekly trend with raw point access and no pressure to measure daily.
- PR record: computed from completed, comparable sets. Distinguish max recorded weight at rep band, reps at specific weight, time/variant, not combined per-side weights. Exclude warmups, pain/failure judged invalid and non-comparable technique; mark unknown form as unverified where useful. New-record criteria deterministic; no high-rep 1RM estimate in V1.
- Game event, achievement unlock, settings, backup metadata, migration version.
- Keep raw history and derived data distinct. Preserve history across equipment changes. Use local timezone date keys intentionally; handle daylight saving, midnight, changed timezones and edits. Store units internally consistently; display lb by default, kg optional; don't silently change equipment on conversion.

## 10. Technical architecture and privacy

Proposed stack: a small, typed static SPA (React + TypeScript + Vite is a reasonable starting point; engineering can choose a simpler equivalent with reasons). Use IndexedDB for structured state, e.g. a small vetted wrapper if justified; no unnecessary server/database/auth or analytics. Use service worker, static asset cache, manifest, icons, standalone display and responsive offline app shell. Use correct base path for repository-hosted deployment and avoid broken reloads/deep routes (hash routing is acceptable if justified). Support home-screen install instructions for iPhone; browser feature availability varies. Never falsely promise that background timers, notifications, haptics or storage persistence work across all iOS versions.

Deployment: GitHub hosts only static app and generic exercise content. A normal GitHub Pages deployment may be public even if repo is private. Do not put any real user profile, screenshots, health data, backup or sensitive logs in source, build, analytics, commits, CI artifacts, issue attachments or remote services. Private repo if available and appropriate; verify plan/deployment visibility before publishing. HTTPS, no external scripts/trackers; use bundled fonts/art. No secrets in frontend, no account passwords. User history is stored locally and app has no data upload pathway. Document that shared device access, browser settings, device loss and OS data clearing can expose or erase local data; don't claim encryption if not implemented. Backup is sensitive user data; user chooses private Files location.

Persistence:
- Request browser persistent storage where supported; handle denial and quota errors. Storage can still be deleted by the user/device; no "never lose data" claims. First run offline cache must finish before claiming offline support. Test re-open in airplane mode after installation. Use versioned asset caches and safe service worker update flow; never auto-destruct active session or IndexedDB when updating.
- Save every confirmed set and draft edit transactionally; restore in-progress sessions after restart. Timer persists absolute end time; on foreground, calculate remaining time from clock; if timer expired show completed status rather than inventing a background alarm. Timer only optional if not supported. Stop/start, +/- rest, skip, audible/vibration only if permitted.
- Export versioned JSON full backup containing schema version, app/rule version, creation timestamp and all relevant raw data. No app credentials. Export from Settings; recommend regular backups; show most recent export timestamp only after successful export/download action.
- Import: parse/validate schema and supported version; show preview counts and timestamp; malformed file must leave existing data untouched. For V1 replace mode with explicit confirm and opportunity to export current data; atomic transaction/migration; no silent overwrite. If merge is offered, require documented UUID de-duplication and conflict handling. Round-trip test including in-progress data and XP/idempotence. Optional CSV export for workout history is P1 and never replaces full JSON.
- Delete all data requires clear confirmation and backup option; reset must not silently erase state. Backup restore instructions saved in docs. No app marketing or privacy claim beyond what tests validate.

## 11. QA and acceptance tests (minimum)

Use code unit tests and browser end-to-end tests (e.g., Vitest/Playwright if appropriate); run lint, typecheck and build. Label emulator tests accurately. User will perform an actual iPhone standalone test; do not declare it passed without evidence.

| ID | Scenario | Expected result |
|---|---|---|
| Q01 | No known strength inputs, fixed and adjustable dumbbells | Calibration session, no invented max or unknown increments |
| Q02 | 15 lb at 12/12/12, adequate reserve, clean, next known 16 lb | Suggest 16 lb, correct per-dumbbell unit and lower rep target |
| Q03 | 15 lb at 12/12/12, next known 20 lb | Large gap: hold/offer alternate, don't force jump |
| Q04 | 15 lb at 12/12/12 but RIR 0 or form poor | Hold/decrease as appropriate, no load promotion |
| Q05 | Incomplete 2 of 3 sets and late-night interruption | Save partial, don't progress from missing set, resume accurately |
| Q06 | User reports pain in one exercise | Stop and exclude movement, no XP incentive to continue, appropriate safe options |
| Q07 | Very low energy or strong localized soreness | Recovery or modified session, not a forced target |
| Q08 | Missed 3 days / 2-week break | No make-up volume; appropriate next pattern and conservative return |
| Q09 | 10-minute available workout | User chooses short/recovery/reschedule; no impossible rest/time estimate |
| Q10 | Gym profile unavailable equipment | Filter; no candidate requiring unavailable equipment |
| Q11 | Swap curl for hammer curl | Separate IDs/history; no inherited incompatible PR |
| Q12 | 25 incline push-ups at unknown angle | Record setup, no extrapolated floor max or automatic leap |
| Q13 | Two unilateral sides with different reps | Keep separate records; conservative progression |
| Q14 | Smart-scale fat/lean changes without strength change | Display estimates; don't alter progression or XP |
| Q15 | Mark session complete twice, restart app, import backup | Exactly one corresponding XP event and PR logic idempotent |
| Q16 | Switch guided/list mode mid-session | Same set IDs/completion and timer, no loss |
| Q17 | Reload/offline/close during session | Last save available; timer recalculates from stored end time |
| Q18 | Backup export/import with malformed and valid fixtures | Invalid does not change state; valid confirmed round-trip preserves records |
| Q19 | App version update/migrate cache | Records and active sessions survive; error recoverable |
| Q20 | Weight unit converted lb to kg | Preserves canonical load and comparison semantics |
| Q21 | Dark/light and 320–430 px viewport, safe areas | No clipped controls, readable type, accessible focus, reduced motion |
| Q22 | Public deployment/source audit | No real user data, telemetry, remote scripts, or secrets |
| Q23 | Local midnight / daylight saving | Correct session dates, weekly consistency and no double XP |
| Q24 | Actual iPhone: install, offline, close/reopen, export to Files, restore | User verifies each behavior; document limitations |
| Q25 | User chooses manual workout and blocked pain movement | Warning and safe alternatives; never recommend pain movement |
| Q26 | Fitness baseline fields entirely skipped | App usable; unknown status visible; calibration still possible |

Performance goals: minimal dependencies; cache app assets offline; avoid large avatar bundles; mobile tap-to-log responsive with no blocking network requests. Test realistic 1–2 years of workout logs to ensure history and charts remain usable.

## 12. Implementation prompts for Claude

Use the following in order, one phase per approved cycle. Attach this document once and ask Claude to store the sanitized spec in the repository. Do not upload the user's health photos, actual personal history or private backups. Before committing a new repo or deploying, confirm intended repository/visibility and scope. Avoid long speculative essays; make reasonable implementation decisions within the brief; report blockers instead of consuming usage on unrelated work.

### Prompt 1 — Engineering kickoff & functional foundation

Act as the implementation lead for Repbound, an original mobile-first progressive-web strength-training RPG. Read the attached Product & Developer Handoff completely and use it as the source of truth. ChatGPT owns product and training rules; you own architecture, coding, testing and GitHub. Before coding, confirm which GitHub repository to use (new or existing) and verify that deployment will not expose private user data. Use a neutral working title, no trademark assumption. Implement Phase 1 only: PWA foundation, original visual system, onboarding/preferences/equipment inventory, manual workout drafting and set logging, local persistence, history, backup/restore, responsive navigation and core offline support. Include exercise definitions necessary for manual logging with accurate basic instructions; don't pretend the adaptive coach or game engine is complete. Follow sections 3, 4, 7, 9, 10 and applicable QA tests. Prefer a simple typed, static build; no API keys, paid services, analytics, external user account or photos. Store sanitized product spec, architecture decisions, task checklist, test instructions and a concise status/changelog in GitHub. Use fictional fixtures only. Run tests and build. Commit the phase to the agreed repository/branch; deploy only once repository/visibility and deployment scope are confirmed. Return repo/preview link if available, tested behavior, test results, actual gaps, and what Phase 2 requires. Stop after Phase 1; do not implement extra features.

### Prompt 2 — Coaching engine & guided training

Read the stored requirements and Phase 1 status. Build Phase 2: deterministic adaptive coach (section 6), versioned exercise library (section 7), readiness check, explainable workout planning, beginner calibration, realistic time estimates, safe progression and substitutions, bodyweight/unilateral/band handling, guided plus overview workouts sharing one session state, timers, history/PR logic and manual mode. Implement independently testable recommendation functions and rule-versioned reason codes. Unknown equipment/strength stays unknown. No max-effort baseline tests, questionable health advice, forced failure, pain-through-training or nutrition prescriptions. Cover Q01–Q14, Q16–Q17, Q20, Q23, Q25–Q26, plus regression tests from Phase 1. Provide fixtures and tests using fictional data. Test realistic short, partial, paused, offline and return-after-break cases. Commit only after lint/typecheck/test/build. Summarize which rules are implemented, any deviations with explicit explanation, test results and remaining issues. Stop before RPG systems.

### Prompt 3 — Character progression & progress dashboard

Read current spec, phase 2 results and decisions. Build Phase 3 with XP ledger, levels/ranks, quests, achievements, original symbolic evolving avatar/gear/cosmetics and skill-tree presentation from section 8; add progress views and optional body weight/BIA estimates, exercise PRs and consistency from section 9. The game must never influence the coach to exceed safe training, reward weight loss or pain, grind extra sets, punish breaks or misrepresent measured muscle mass. Respect reduced motion/accessibility; keep logging friction low; use original artwork or documented rights. Avatar represents accomplishments rather than a personal body prediction. Add idempotent reward tests, import/export regression, partial-workout/recovery/edited-session handling, optional metrics tests. Update docs, commit, report actual completion and limitations; stop.

### Prompt 4 — Independent QA, installable release and personal beta

Read current spec and implementation. Audit every requirement and Q01–Q26. Fix gaps within agreed scope rather than inventing new features; document any intentionally deferred features. Run unit/integration/E2E, typecheck/lint/build, offline and storage/migration/import tests, responsive screens, privacy and source audit. Verify repo-hosted URL/base path, manifest, icons, service worker, install behavior and no external data transfers. Deploy the agreed static application when authorized. Provide a direct app URL, short iPhone install instructions, manual beta script for actual-device tests Q24, backup instructions and known limitations, and version/changelog. Mark simulated vs real-device checks honestly. Do not claim native capabilities, medical clearance, guaranteed body transformation, permanent storage or tests not performed. Stop after release candidate.

### QA review prompt (for ChatGPT or Claude when there are failures)

Review the latest repo status/test logs/screenshots against this specification. List issues by severity and exact reproducible scenario, distinguish evidence from assumption, propose minimally scoped fixes and acceptance tests. Do not change code until the owner asks engineering to implement. No cosmetic rewrite of working code without a clear reason. No sensitive data in issue reports.

## 13. Sources and review context

Training evidence:
- Currier BS et al. ACSM Position Stand, 2026. DOI 10.1249/MSS.0000000000003897. https://pubmed.ncbi.nlm.nih.gov/41843416/ ; full text https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/
- Plotkin D et al., 2022. Progressive overload without progressing load? DOI 10.7717/peerj.14142. https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903/
- Binmahfoz A et al., 2025. Resistance exercise during dietary weight loss: systematic review and meta-analysis. https://bmjopensem.bmj.com/content/11/3/e002363
- Frija-Masson J et al., 2021. Smart scale accuracy study. DOI 10.2196/22487. https://mhealth.jmir.org/2021/4/e22487/
- Digital-health gamification systematic review and meta-analysis, 36 trials/10,079 participants. https://pmc.ncbi.nlm.nih.gov/articles/PMC11701442/
- NHS general fatigue information (not for diagnosis): https://www.nhs.uk/symptoms/tiredness-and-fatigue/

Platform references:
- GitHub Pages publishing source and public-site warning: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- MDN offline/background operation: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
- MDN storage quota and eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- WebKit storage policy: https://webkit.org/blog/14403/updates-to-storage-policy/
- MDN IndexedDB: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API

## 14. Owner confirmation and decision log

Confirmed: premium fitness + RPG; all unlock modes; evolving symbolic muscular avatar; heavy gamification, adaptive feedback; optional detailed instructions; guided/list modes; short-workout choice; home then gym; flexible sessions; optional strength/PRs, weight, estimated body fat and lean mass, consistency; on-phone storage, exportable backups; GitHub PWA install; exclude nutrition and private photos. Current default program design is proposal, not diagnosis or future physique guarantee.

Decisions made by product lead, not explicitly selected by owner: provisional Repbound name; dark/lime or gold palette; 5 tabs; local-first IndexedDB/static tech preference; exact starter XP amounts and rules, 500-XP levels, proposed ranks; phased implementation; conservative workload/progression heuristics; no required measurements; privacy and backup defaults. These can be revised. User should verify available adjustable-dumbbell settings and any movement restrictions before relying on recommendations. No code, repo or deployment has been created by ChatGPT. This is the first development handoff and engineering has not yet implemented or tested it.
