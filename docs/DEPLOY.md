# Deploy (GitHub Pages)

- Repository: `Jheitmann38/Repbound` (public). Only generic code and exercise text are committed.
- Site: https://jheitmann38.github.io/Repbound/. A Pages site is **public**, but it contains no user data: everything a user enters stays in their browser.
- Source code is on `main`. The built site is on the `gh-pages` branch (contents of `dist/`, including `.nojekyll`).

## Deployments
| Version | main | gh-pages | build | Date | Notes |
|---|---|---|---|---|---|
| 0.3.0-alpha.4 | `98ae874` | `5f9c2da` | `a85fd3a9d217` | 2026-12-21 | Phase 3; owner-approved after PC backup (relay 032). Clean build of `98ae874` is byte-identical to gh-pages. iPhone check pending |
| 0.3.0-alpha.3 | `34963de` | `88750ad` | `5fe1065e4700` | 2026-12-21 | Update hotfix; owner verified on iPhone |

To verify a deploy from source: `git switch --detach <main sha> && npm ci && npm run build && git archive <gh-pages sha> | tar -x -C /tmp/ghp && diff -rq dist /tmp/ghp`.

## Publish a new build
```bash
npm run check                      # typecheck, unit, build, privacy audit, e2e
git switch main && git push
npx --yes gh-pages -d dist -b gh-pages --dotfiles   # or the manual steps below
```
Manual equivalent: copy `dist/` into a worktree of `gh-pages`, commit, push.

## One-time Pages setup (repo owner)
GitHub → Repbound → **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `gh-pages` / `/ (root)` → Save.**

## Update behavior
Each build has a unique service-worker cache name. From 0.3.0-alpha.3 the app checks on launch, when it returns to the foreground and when it comes back online, then shows **"Update now"** (never during an active workout). Data in IndexedDB is never touched by updates.

After every deploy: open the live `version.json`, then on the iPhone open Settings and tap the version five times → Developer → **Check for updates** → **Force update and restart**, and confirm the installed version and build match the server.

## Recovery: installed app stuck on an old version
For installs older than 0.3.0-alpha.3 (no developer menu yet). Their own update code must do this first step.
1. Finish or end any workout in progress (the Train tab shows a dot while one is open). The banner stays hidden during a workout.
2. Close the app completely: swipe up from the bottom, then swipe Repbound away.
3. Reopen it and wait about 10 seconds on Today. The first reopen may only download the update.
4. No banner? Close and reopen once or twice more. Then tap **Update now**.
5. Confirm in Settings → About that the version changed.

Do **not** delete the home-screen icon to reinstall: on iPhone that deletes all Repbound data on the device. Only as a last resort: Settings → **Export backup** to Files, then delete the icon, open the site in Safari, Add to Home Screen, and **Import** the backup.
