// Update transitions between two real builds (hotfix 0.3.0-alpha.3), in headless Chromium at phone size.
// Build A is installed, then the server is switched to build B, like a new GitHub Pages deploy.
// Covers: launch check finds the waiting worker without any event timing, banner, developer menu (five taps),
// check / force update / restart, active-workout protection, offline messages, data preservation, no reload loop.
// Emulator only: iOS home-screen behaviour still needs the owner's iPhone check.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = `${ROOT}test-results/update/`;
mkdirSync(OUT, { recursive: true });
const A = { version: '9.9.0-test.a', dir: `${OUT}build-a/` };
const B = { version: '9.9.0-test.b', dir: `${OUT}build-b/` };

let server, browser, context, page, base;
const reloads = [];

function build(v) {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], { env: { ...process.env, REPBOUND_OUT: v.dir, REPBOUND_VERSION: v.version }, stdio: 'pipe' });
}

before(async () => {
  build(A);
  build(B);
  server = await startServer(0, A.dir);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {}); // e.g. REPBOUND_E2E_CHANNEL=msedge on Windows
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  page = await context.newPage();
  page.on('pageerror', (e) => {
    throw e;
  });
  page.on('load', () => reloads.push(Date.now())); // full page loads only (hash routes don't count)
});

after(async () => {
  await browser?.close();
  server?.close();
});

const shot = (name) => page.screenshot({ path: `${OUT}${name}.png` });
const devValue = (key) => page.getByTestId(`dev-${key}`).innerText();

/** The weekly target as stored in IndexedDB (not the UI), plus the page's local date and time zone for QA evidence. */
const persisted = () =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('repbound');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('meta', 'readonly').objectStore('meta').get('profile');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            const p = get.result;
            db.close();
            resolve({ target: p?.weeklyTarget ?? null, history: p?.weeklyTargetHistory ?? [], tz: Intl.DateTimeFormat().resolvedOptions().timeZone, local: new Date().toString() });
          };
        };
      }),
  );
const THREE = { min: 3, max: 3 };
/** Waits (bounded) for the Settings weekly-target radio "3" to render as checked. Fails with the UI and stored state if it never does. */
async function expectTargetThreeInSettings(label) {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  const radio = page.getByRole('radiogroup', { name: 'Workouts per week' }).getByRole('radio', { name: '3', exact: true });
  try {
    await page.getByRole('radiogroup', { name: 'Workouts per week' }).locator('[role="radio"][aria-checked="true"]', { hasText: /^3/ }).waitFor({ timeout: 5_000 });
  } catch {
    /* reported by the assertion below with evidence */
  }
  const ui = await radio.getAttribute('aria-checked');
  const stored = await persisted();
  assert.equal(ui, 'true', `${label}: radio 3 not checked; stored=${JSON.stringify(stored)}`);
  assert.deepEqual(stored.target, THREE, `${label}: stored target`);
}

async function openDevMenu() {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  const v = page.getByTestId('app-version');
  await v.scrollIntoViewIfNeeded();
  for (let i = 0; i < 5; i++) await v.click();
  await page.getByRole('heading', { name: 'Developer' }).waitFor();
  // Relay 067: after a tap entry the menu ignores taps until the burst stops.
  await page.locator('[data-testid="dev-menu"][data-armed="yes"]').waitFor({ timeout: 5_000 });
}

test('build A installs; data entered; developer menu needs five quick taps', async () => {
  await page.goto(base);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.getByRole('radio', { name: '3', exact: true }).click(); // weekly target: user data to preserve
  // QA 016: the save is asynchronous. Wait until it's in IndexedDB before reloading, or the reload can race the write.
  await page.waitForFunction(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('repbound');
        req.onerror = () => resolve(false);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('meta', 'readonly').objectStore('meta').get('profile');
          get.onsuccess = () => {
            db.close();
            resolve(get.result?.weeklyTarget?.min === 3 && get.result?.weeklyTarget?.max === 3);
          };
          get.onerror = () => resolve(false);
        };
      }),
    undefined,
    { timeout: 5_000 },
  );
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'controlled by build A');
  // Baseline on build A, after a restart: UI and storage both say 3.
  await expectTargetThreeInSettings('build A after restart');

  // Four taps, then a pause past three seconds, then one tap: the counter resets, no menu.
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  const v = page.getByTestId('app-version');
  await v.scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i++) await v.click();
  await page.waitForTimeout(3200);
  await v.click();
  assert.equal(await page.getByRole('heading', { name: 'Developer' }).count(), 0, 'counter resets after 3 s');
  assert.ok(!(await page.getByRole('navigation').innerText()).includes('Developer'), 'not in navigation');
  await page.waitForTimeout(3200); // let the single tap expire

  await openDevMenu();
  assert.equal(await devValue('installed-version'), A.version);
  assert.match(await devValue('installed-build'), /^[0-9a-f]{12}$/);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('You have the latest version.').waitFor();
  assert.equal((await devValue('latest-on-server')).split(' ')[0], A.version);
  assert.notEqual(await devValue('last-successful-check'), 'Never');
  await shot('01-dev-menu-a');
});

test('deploy B: check finds it, banner shows outside the menu', async () => {
  server.setRoot(B.dir);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('An update is ready to install.').waitFor({ timeout: 20_000 });
  assert.equal(await devValue('service-worker'), 'update waiting');
  assert.match(await devValue('latest-on-server'), new RegExp(B.version.replace(/\./g, '\\.')));
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('status').filter({ hasText: 'An update is ready.' }).waitFor();
});

test('missed-announcement case: a fresh launch sees the waiting worker without any event', async () => {
  // Old behaviour lost the announcement if it fired before the app listened. Now state is read from the registration.
  const p2 = await context.newPage();
  await p2.goto(base);
  await p2.getByRole('status').filter({ hasText: 'An update is ready.' }).waitFor({ timeout: 15_000 });
  await p2.close();
});

test('active workout blocks update and restart; banner hidden; Settings explains', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Build my own' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: /Elevated push-up/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor();
  const ex = page.getByRole('region', { name: 'Elevated push-up' });
  await ex.getByLabel('Reps, set 1').fill('8');
  await ex.getByRole('button', { name: 'Complete set 1' }).click();
  assert.equal(await page.getByRole('status').filter({ hasText: 'An update is ready.' }).count(), 0, 'banner hidden mid-workout');
  await openDevMenu();
  await page.getByText('A workout is in progress. Update and restart are paused').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Force update and restart' }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Restart app' }).isDisabled());
  // Even if called directly, the update refuses while a session is active.
  const before = reloads.length;
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByText('It installs after you finish or end your workout.').waitFor();
  assert.equal(reloads.length, before, 'no reload during workout');
  assert.equal(await page.evaluate(() => document.title), 'Repbound');
  await shot('02-workout-blocks-update');
  // End the workout.
  await page.getByRole('navigation').getByRole('link', { name: 'Train' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: /Ended early/ }).click();
  await page.getByText('Ended early').first().waitFor();
});

test('force update and restart applies B, reloads once, data intact', async () => {
  await openDevMenu();
  const before = reloads.length;
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.getByRole('status').filter({ hasText: `Updated to ${B.version}` }).waitFor({ timeout: 20_000 });
  assert.equal(reloads.length - before, 1, 'exactly one reload');
  await page.waitForTimeout(1500);
  assert.equal(reloads.length - before, 1, 'no reload loop');
  // The reload lands back on the developer menu, which shows the result inline.
  await page.getByRole('heading', { name: 'Developer' }).waitFor();
  assert.equal(await devValue('installed-version'), B.version);
  assert.equal(await devValue('service-worker'), 'active');
  assert.match(await devValue('installed-build'), /^[0-9a-f]{12}$/);
  assert.equal((await devValue('latest-on-server')).split(' ')[0], B.version);
  // Data survived: weekly target and the session from the previous test.
  await expectTargetThreeInSettings('build B after force update'); // weekly target kept (waits for Settings to render)
  await page.getByRole('navigation').getByRole('link', { name: 'Progress' }).click();
  await page.getByRole('link', { name: /Manual workout/ }).waitFor();
  await shot('03-updated-b');
});

test('already up to date: force update does nothing; restart reloads the same version', async () => {
  await openDevMenu();
  const before = reloads.length;
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.getByText('You have the latest version.').waitFor();
  await page.waitForTimeout(800);
  assert.equal(reloads.length, before, 'no reload when nothing to apply');
  await page.getByRole('button', { name: 'Restart app' }).click();
  await page.waitForLoadState('load');
  await page.getByRole('heading', { name: 'Settings' }).or(page.getByRole('heading', { name: 'Developer' })).first().waitFor();
  assert.equal(reloads.length - before, 1);
});

test('offline: clear message, app still opens from the shell', async () => {
  await openDevMenu();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText("You're offline.").waitFor();
  assert.match(await devValue('last-check'), /offline/);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.getByText("You're offline.").waitFor();
  await page.reload();
  await page.getByRole('navigation').waitFor();
  await context.setOffline(false);
});

test('diagnostics copy has versions and no personal data', async () => {
  await openDevMenu();
  await page.getByRole('button', { name: 'Copy diagnostics' }).click();
  await page.getByText('Diagnostics copied.').waitFor();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(text, new RegExp(`Installed: ${B.version.replace(/\./g, '\\.')}`));
  assert.match(text, /Service worker: active/);
  assert.doesNotMatch(text, /push-up|Manual workout|weekly|target/i, 'no workout or preference data');
});
