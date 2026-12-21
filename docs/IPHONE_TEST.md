# Real-iPhone test script (Phase 4, Q24 and device parts of Q05, Q16–Q19, Q21)

For the owner, on the iPhone that already has Repbound installed. About 20 minutes. Results go back through the relay and into `docs/STATUS.md`.

**Safety rules for this script**
- **Step 0 comes first.** Nothing below imports into, deletes from or replaces your real data in the installed app.
- **The restore test (step 8) never touches your real data.** It runs only in an isolated, verified-empty store with fictional data, or on a separate test device. If you can't confirm the store is empty, skip step 8 and report it as not run.
- **Never delete the Home Screen icon.** On iPhone that erases all Repbound data.
- If anything looks wrong (missing history, wrong numbers), **stop**, don't import anything, and report what you saw.
- The test workout in step 3 is a real entry in your history. Log something you actually did, or end a short session with **End workout → "Ended early, save what I did"**.

**Still to do (2026-12-21):** steps 1–2 (update and history check), 3–6 (timer, close/reopen, offline, finish), 9–12 (Larger Text, VoiceOver, screen edges, storage request). **Done:** export to Files and restore (relay 035), so skip step 8 and don't repeat a restore on real data. Do step 0 first anyway. With VoiceOver on (step 10), also open **End workout** in a workout: the reading should stay inside the sheet, and after closing it should return to the button.

Record each step as ✅ / ❌ / ⚠ with a short note (and a screenshot if something looks off). Screenshots must not be committed to the repo.

| # | Do this | Expect | Covers |
|---|---|---|---|
| 0 | Open the app → Settings → **Export backup** → Save to Files → "On My iPhone" (or iCloud Drive). In Files, check the file is there and note its name and size. | File saved; app still shows your history. | Q18, Q24 |
| 1 | Settings → note the version. Close the app fully (swipe up, swipe it away), reopen, wait ~10 s on Today. If **Update now** shows, tap it. | After the update: Settings → About shows **0.3.0-alpha.4**. Developer menu (tap the version 5×) shows build **a85fd3a9d217** for app and server. | Q19 |
| 2 | Open History/Progress. Compare with before the update: number of workouts, latest workout, your records, character level and XP. | Everything is still there and the same. Progress tab shows consistency and records with dates. | Q19, Q15 |
| 3 | Start a short workout. Log 2 sets. Start a rest timer, lock the phone for longer than the rest, unlock. | Timer shows "Rest done" (no alarm is promised while locked). | Q17 |
| 4 | Switch Guided ↔ List. Then swipe the app closed and reopen. | Same sets done in both modes; workout resumes where you left it. | Q05, Q16, Q17 |
| 5 | Turn on Airplane mode. Close and reopen the app. Open Today, Progress, Character. | App opens; history and records are visible. | Q17, Q24 |
| 6 | Turn Airplane mode off. Finish the workout (**Finish workout**, or **End workout → "Ended early, save what I did"**). | It appears in history once. XP increases once; reopening the app doesn't add it again. | Q15 |
| 7 | Settings → **Export backup** again → Save to Files. | Second file saved. | Q18, Q24 |
| 8 | **Restore test, isolated store only.** Use a separate test device, or on this iPhone open the app URL in a **Safari tab** (not the Home Screen icon; iOS keeps the installed app's data separate from Safari). **Verify it is empty:** it must show the first-run welcome screen ("Train for real"). If it shows any history, stop and skip this step. Then, in that Safari tab only: **Skip setup** → log one short fictional workout → Settings → **Export backup** → Save to Files → open History, delete that fictional workout → Settings → **Import backup…** → pick that file → check the preview shows 1 workout → **Replace my data**. | The fictional workout is back with the same sets, date and XP. Afterwards open the Home Screen app: your real history is unchanged (compare with step 2). | Q18, Q24 |
| 9 | iPhone Settings → Accessibility → Display & Text Size → Larger Text: turn it up two steps. Check Today, Train (in a workout), Progress, Character, Settings. Then set it back. | Note whether the app's text gets larger (installed web apps may not follow this setting; that's a limitation to record, not a failure). Either way nothing is cut off or overlapping and buttons are reachable. | Q21 |
| 10 | Turn on VoiceOver (triple-click side button if set up). Swipe through Today and the tab bar; open Progress and a record. | Buttons and tabs read sensible names; charts read a text summary. | Q21 |
| 11 | Switch Light/Dark in Settings. Look at the top (notch/Dynamic Island) and bottom (home bar) edges on each tab. | Nothing hidden under the notch or home bar; text readable in both themes. | Q21 |
| 12 | Settings → **Request persistent storage** → note the message. | Message shown (iOS may say it can't promise). | Q24 |

**Report back:** iPhone model, iOS version, the version/build from step 1, and the ✅/❌/⚠ list. Keep your real backup files (steps 0 and 7) until the next release. The fictional backup from step 8 can be deleted.

Known limitations to expect (not failures): if the app shows "Not saved", that change is lost if you close the app before **Try again** works; no sound or alert when a rest ends while the phone is locked; iOS decides whether storage is persistent; data lives only on this phone.
