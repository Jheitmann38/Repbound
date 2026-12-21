// One-off check (not part of npm run check): an install running an OLD published build upgrades to the current
// dist/ using only the old build's own update code, and keeps its data.
// Usage: node scripts/verify-legacy-upgrade.mjs <old-build-dir> [--resume-only]
// Get an old build with: git archive <gh-pages commit> | tar -x -C <dir>
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const oldDir = process.argv[2];
if (!oldDir) throw new Error('usage: verify-legacy-upgrade.mjs <old-build-dir>');
const newDir = fileURLToPath(new URL('../dist/', import.meta.url));
const expected = JSON.parse(readFileSync(new URL('../dist/version.json', import.meta.url), 'utf8')).version;
const server = await startServer(0, oldDir);
const base = `http://127.0.0.1:${server.address().port}/Repbound/`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const log = (m) => console.log(`- ${m}`);
const versionOnPage = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('repbound-')).join(', '));
try {
  await page.goto(base);
  // Builds before alpha.3 reload themselves once when their first service worker takes control; a tap just before
  // that is lost. Let it happen first.
  await page.evaluate(() => navigator.serviceWorker.ready).catch(() => undefined);
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: '3', exact: true }).click();
  // Older builds save asynchronously: wait until the choice is visibly applied and give the write time to land,
  // then confirm it survived a reload before upgrading (QA 2026-12-21: alpha.2 could reload before the save).
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  const three = page.getByRole('radio', { name: '3', exact: true });
  for (let i = 0; i < 50 && !(await three.isChecked()); i++) await page.waitForTimeout(100);
  await page.waitForTimeout(1000);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  assert.ok(await page.getByRole('radio', { name: '3', exact: true }).isChecked(), 'weekly target saved before upgrade');
  log('weekly target saved before upgrade: yes');
  log(`old install controlled: ${await page.evaluate(() => !!navigator.serviceWorker.controller)}; caches: ${await versionOnPage()}`);

  server.setRoot(newDir);
  log('server switched to the new build (like a GitHub Pages deploy)');

  // iOS often resumes the home-screen app without reloading. Old code checks only on page load.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(4000);
  const bannerOnResume = await page.getByText('An update is ready.').count();
  log(`after a foreground resume with no reload, old code shows the banner: ${bannerOnResume > 0 ? 'yes' : 'no'}`);

  // Fully closing and reopening the app is a fresh load: old code registers and the browser checks sw.js.
  await page.reload();
  // From 0.3.0-alpha.3 Settings also says "An update is ready…", so match the banner's first occurrence only.
  // Builds before alpha.3 can lose their one-time announcement on any single launch (their known bug, fixed in
  // alpha.3; DEPLOY.md tells the user to reopen), so allow several relaunches and report how many it took.
  const banner = page.getByText('An update is ready.').first();
  let seen = false;
  for (let i = 1; i <= 6 && !seen; i++) {
    if (i > 1) await page.reload();
    seen = await banner.waitFor({ timeout: 8000 }).then(() => true, () => false);
    log(`after relaunch ${i}: banner ${seen ? 'shown' : 'not shown'}`);
  }
  assert.ok(seen, 'old build eventually announces the update after a relaunch');
  await Promise.all([page.waitForEvent('load', { timeout: 15000 }), page.getByRole('button', { name: 'Update now' }).first().click()]);
  await page.getByRole('navigation').waitFor();
  const caches = await versionOnPage();
  log(`after "Update now": caches ${caches}`);
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  const about = await page.getByTestId('app-version').innerText();
  log(`Settings shows: ${about}`);
  assert.ok(about.includes(expected), `Settings shows the new version ${expected}`);
  assert.ok(await page.getByRole('radio', { name: '3', exact: true }).isChecked(), 'weekly target preserved');
  log('weekly target preserved: yes');
  console.log('PASS');
} catch (e) {
  // Say where the page was, so a failure can be told apart from data loss.
  console.log(`FAIL at ${page.url()}\n${(await page.locator('body').innerText().catch(() => '')).slice(0, 400)}`);
  throw e;
} finally {
  await browser.close();
  server.close();
}
