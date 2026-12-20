# Deploy (GitHub Pages)

- Repository: `Jheitmann38/Repbound` (public). Only generic code and exercise text are committed.
- Site: https://jheitmann38.github.io/Repbound/. A Pages site is **public**, but it contains no user data: everything a user enters stays in their browser.
- Source code is on `main`. The built site is on the `gh-pages` branch (contents of `dist/`, including `.nojekyll`).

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
Each build has a unique service-worker cache name. Installed apps download the update in the background and show **"Update now"** (never during an active workout). Data in IndexedDB is never touched by updates.
