# Repbound release notes

App: https://jheitmann38.github.io/Repbound/ · Everything you enter stays on your device. There is no account and no server copy, so keep a backup (Settings → Export backup).

## 0.3.0-alpha.5 (release candidate on `relay-dev`, not published)
- **Safer restore.** A damaged or incomplete backup file is refused before anything changes, with the reason shown.
- **Failed saves can be retried.** If your phone can't store a change (for example, storage is full), the app says so and offers **Try again**. Keep the app open until it's saved. Updates and restarts wait until it is; closing the app before then loses that one change.
- **Restore is all or nothing.** If a restore fails part-way, your existing data stays exactly as it was. Movements from another version of the app are kept and shown by their ID.
- **Easier with a keyboard or screen reader.** Focus stays inside open sheets and returns to where you were. The end of a rest is announced once.
- **Only real work counts.** A set needs at least 1 rep or 1 second to be logged. A workout you stop and don't save ("abandoned") no longer changes your next weights. Old workouts with 0-rep sets keep their history but those sets don't count.
- **Pain safety.** If you report pain in an area, today's plan leaves out moves that work it even as a helper muscle. After you stop a movement for pain, its logged sets can't be edited or undone in that workout. Adding an exercise you reported pain with shows a warning and pain-free options; exercises your equipment can't support are never offered.
- **Coach fixes.** Weights logged in kg on lb dumbbells (or the reverse) step to the next real dumbbell, matched to the closest one you own. At the top of the rep range with your heaviest weight, the coach says so instead of asking for 0 more reps. "No change lately" only appears after three complete, comparable sessions.
- **Rest timer.** +15 after "Rest done" adds 15 seconds.
- **Delete all data** stays off until you type DELETE, and offers "Export backup first" in the same sheet.
- **Form check (optional).** After your last set of a movement you can mark Form: Clean, Broke down or Not reported. The coach only suggests a heavier weight (or a harder setup or band) after you mark Clean and had reps to spare. "Broke down" keeps the same setup next time; twice in a row steps back. Sets where form broke down don't count as records.
- Bigger touch targets: small buttons and choices are now at least 44 px.
- **Steadier updates.** "Check for updates" right after opening the app waits for it to finish starting instead of showing an error. If another window of the app installed a newer version, this one offers **Restart** (it never restarts by itself, and not during a workout or before an unsaved change is stored). "Force update" stops without removing anything if a workout starts or a save fails while it checks, so the app keeps working offline. If it is stopped later and the app can't set up offline use again, it says so and fixes it on the next check or when you're back online, without restarting. If a new version doesn't download completely, the app says so, installs nothing and keeps the version you have. Stay online and tap Check for updates again later.
- **Developer menu (tap the version five times):** extra taps right after it opens press nothing, and a press begun then never acts when released, so a sixth tap can't restart the app. The buttons turn on once you stop tapping. Settings → About shows the build.
- Backups from this version can't be imported into 0.3.0-alpha.4 or older.
- Accessibility: in the light theme, gold text (dates, "To unlock" labels, "Ended early", the recommended ★, names) is darker so it is easier to read (WCAG AA contrast). Dark theme unchanged.
- Testing only: an automated accessibility check on every tab, and the upgrade check now covers 0.3.0-alpha.3 and 0.3.0-alpha.4 installs.

## 0.3.0-alpha.4 (2026-12-21, live; build `a85fd3a9d217`)
**New**
- **Progress tab.** Training days per week over 4, 12 or 26 weeks, with your weekly target. Rest weeks never cost anything.
- **Exercise records.** Heaviest load, heaviest load in each rep range, most reps at each load, most reps and longest hold, each with the date and a link to the workout. Left and right sides stay separate. No estimated maxes.
- **Body metrics (optional).** Body weight, estimated body fat and estimated lean mass with method, date and notes; correct or remove entries. Charts show your raw entries only. These never change your plan, XP or character.
- **Character.** Skill tree with four branches and nine achievements; a layered avatar with a rank aura and ten gear tiers you can show or hide; muscle-group training effort ("Game progress—not measured muscle size").
- **Safer updates.** Data saves finish before the app reloads for an update.

**Good to know**
- Backups from this version (schema v5) can't be imported into older versions. Older backups still import here.
- Pain-stopped movements, warm-ups, practice sets and unfinished sets never count toward records, XP or quests.
- Tested in Chromium and Windows Edge (unit and browser tests). On the owner's iPhone (relay 066): update, history, timer, workout recovery, offline, XP, light/dark and persistent storage passed (installed build not verified); app text doesn't follow Larger Text; VoiceOver check still pending.

## 0.3.0-alpha.3 (2026-12-21)
Reliable "Update now" banner (checks on launch, return to the app and reconnect; never during a workout). Hidden developer menu (tap the version five times) for update checks and diagnostics.

## 0.3.0-alpha.2 (2026-12-20)
XP, levels and ranks, quests, learning checklist, recovery check-ins, Character screen.

## 0.2.0 (2026-12-20)
Adaptive coach: readiness check, plans from your equipment, calibration, safe progression, guided mode, records and "Next time".

## 0.1.0 (2026-12-20)
Foundation: install to Home Screen, setup, equipment, exercise library, logging, rest timer, pain stop, history, backup and restore.

## Known limitations
- Text size doesn't follow iPhone Larger Text in the installed app (nothing overlaps).
- VoiceOver hasn't been fully checked on iPhone yet.
- Data lives only in this browser on this device. Deleting the Home Screen icon on iPhone deletes it. iOS may clear storage for apps not opened for a long time; export backups regularly.
- No background alarms: the rest timer is correct when you return to the app, but it can't ring while the phone is locked.
- No accounts, sync, photos or nutrition advice. Body-fat and lean-mass numbers are estimates from your device, not measurements of muscle.
- Not medical advice. Stop any movement that hurts.
