// Relay 051 (Q17/Q19): update races, with real builds served like a deploy. Fictional data only.
//  1. Registration: a manual check while registration is delayed or has failed shows the real final result,
//     clears stale errors, and recovers.
//  2. Force update with a newer version.json but an unchanged worker (a server-only update), with version.json
//     delayed: a workout started, or a save that fails, during the check → no unregister, no cache deletion, no
//     repair marker, no reload, and the app still opens offline. After Try again, the repair runs.
//  3. Another tab installs a newer controller: clean, unsaved and workout tabs each get a plain Restart notice and
//     never navigate by themselves. Controller, displayed build and navigation are observed separately.
//     Covers first control (no notice), a new version, and a new build of the same version.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = `${ROOT}test-results/update-races/`;
mkdirSync(OUT, { recursive: true });
const C = { version: '9.9.0-test.r1', dir: `${OUT}build-c/` };
const D = { version: '9.9.0-test.r2', dir: `${OUT}build-d/` };
const D2 = { version: '9.9.0-test.r2', dir: `${OUT}build-d2/`, tag: 'second' }; // same version as D, different build
const build = (v) =>
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], { env: { ...process.env, REPBOUND_OUT: v.dir, REPBOUND_VERSION: v.version, ...(v.tag ? { REPBOUND_TEST_TAG: v.tag } : {}) }, stdio: 'pipe' });

let server, browser, base;
const errors = [];
before(async () => {
  for (const b of [C, D, D2]) build(b);
  server = await startServer(0, C.dir);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {});
  console.log(`# browser: ${process.env.REPBOUND_E2E_CHANNEL ?? 'chromium'} ${browser.version()}`);
});
after(async () => {
  await browser?.close();
  server?.close();
});

const newContext = () => browser.newContext({ viewport: { width: 390, height: 844 } });
/** A page with its own full-load counter (hash routes don't count). */
async function open(context, { skip = false } = {}) {
  const page = await context.newPage();
  page.loads = 0;
  page.on('load', () => page.loads++);
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  if (skip) await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.getByRole('navigation').waitFor({ timeout: 15_000 }).catch(async (e) => {
    await page.screenshot({ path: `${OUT}open-failed.png` });
    throw e;
  });
  page.loads = 0;
  return page;
}
const devMenu = async (p) => {
  await p.evaluate(() => (location.hash = '#/settings/developer'));
  await p.getByRole('heading', { name: 'Developer' }).waitFor();
};
const home = async (p) => {
  await p.evaluate(() => (location.hash = '#/'));
  await p.getByRole('navigation').waitFor();
};
const tab = (p, name) => p.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click();
const CHECK_ERROR = "The update check didn't work";
/** What the worker controlling the page says it is, asked directly (independent of the app's own state). */
const controllerCache = (p) =>
  p.evaluate(
    () =>
      new Promise((resolve) => {
        const ctl = navigator.serviceWorker.controller;
        if (!ctl) return resolve(null);
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data.cache);
        ctl.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
        setTimeout(() => resolve('no answer'), 2000);
      }),
  );
const swSnapshot = (p) =>
  p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return {
      registered: !!r,
      active: r?.active?.scriptURL ?? null,
      caches: (await caches.keys()).sort(),
      marker: sessionStorage.getItem('repbound.update.pending'),
    };
  });
const unitStored = (p) =>
  p.evaluate(async () => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('repbound');
      q.onsuccess = () => r(q.result);
    });
    const s = await new Promise((r) => {
      const q = db.transaction('meta').objectStore('meta').get('settings');
      q.onsuccess = () => r(q.result);
    });
    db.close();
    return s?.unit;
  });
const failSaves = (p) =>
  p.evaluate(() => {
    window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
const allowSaves = (p) => p.evaluate(() => (IDBObjectStore.prototype.put = window.__put));
const warning = (p) => p.getByRole('alert').filter({ hasText: 'Not saved' });
async function startWorkout(p) {
  await tab(p, 'Today');
  await p.getByRole('button', { name: 'Build my own' }).click();
  await p.getByRole('button', { name: 'Add exercise' }).click();
  await p.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: /Elevated push-up/ }).click();
  await p.getByRole('button', { name: 'Start workout' }).click();
  await p.getByRole('heading', { name: 'Manual workout' }).waitFor();
  const ex = p.getByRole('region', { name: 'Elevated push-up' });
  await ex.getByLabel('Reps, set 1').fill('8');
  await ex.getByRole('button', { name: 'Complete set 1' }).click();
}
async function endWorkout(p) {
  await tab(p, 'Train');
  await p.getByRole('button', { name: 'Finish' }).click();
  await p.getByRole('button', { name: /Ended early/ }).click();
  await p.getByText('Ended early').first().waitFor();
}
/** Installs C and leaves the page controlled by it. */
async function installed(context) {
  server.setRoot(C.dir);
  const page = await open(context, { skip: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  page.loads = 0;
  return page;
}

// ---------------------------------------------------------------- 1. registration

test('051-1 delayed registration: a manual check waits for it and shows the real result, never a false error', async () => {
  server.setRoot(C.dir);
  server.intercept = (rel) => (rel === 'sw.js' ? { delay: 3000 } : undefined);
  const context = await newContext();
  const page = await open(context, { skip: true });
  await devMenu(page);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
  assert.ok(Date.now() - t0 >= 1500, 'the check really waited for the delayed registration');
  assert.equal(await page.getByText(CHECK_ERROR).count(), 0, 'no false error');
  assert.notEqual(await page.getByTestId('dev-service-worker').innerText(), 'not registered');
  server.intercept = undefined;
  await context.close();
});

test('051-1 failed registration: error shown promptly; after recovery the next check clears it and succeeds', async () => {
  server.setRoot(C.dir);
  server.intercept = (rel) => (rel === 'sw.js' ? { status: 404 } : undefined);
  const context = await newContext();
  const page = await open(context, { skip: true });
  await devMenu(page);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(CHECK_ERROR).waitFor({ timeout: 15_000 });
  assert.ok(Date.now() - t0 < 12_000, 'bounded');
  server.intercept = (rel) => (rel === 'sw.js' ? { delay: 1500 } : undefined); // back, but slow
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(CHECK_ERROR).waitFor({ state: 'detached', timeout: 1000 }); // stale error cleared at once
  await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
  assert.notEqual(await page.getByTestId('dev-service-worker').innerText(), 'not registered', 'registration recovered');
  // Offline error, then back online: the next manual check replaces it with the real result.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText("You're offline.").waitFor();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
  assert.equal(await page.getByText("You're offline.").count(), 0);
  assert.equal(page.loads, 0);
  server.intercept = undefined;
  await context.close();
});

// ---------------------------------------------------------------- 2. force update, server-only update

/** version.json says D (delayed); every other file, sw.js included, is still C: the worker is unchanged. */
const serverOnly = (delay) => (rel) => (rel === 'version.json' ? { from: D.dir, delay } : undefined);

test('051-2 workout started during Force update\'s check: no unregister, no cache deletion, no marker, no reload; opens offline', async () => {
  const context = await newContext();
  const page = await installed(context);
  const beforeSw = await swSnapshot(page);
  assert.equal(beforeSw.caches.length, 1);
  server.intercept = serverOnly(6000);
  await devMenu(page);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await startWorkout(page); // while version.json is still on its way
  await page.waitForTimeout(7000);
  const afterSw = await swSnapshot(page);
  assert.deepEqual(afterSw, beforeSw, 'registration, worker, caches and marker unchanged');
  assert.equal(page.loads, 0, 'no reload');
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor(); // workout still open
  await devMenu(page);
  await page.getByText('A workout started, so the update stopped. Nothing was removed').waitFor();
  // Offline launch still works.
  await context.setOffline(true);
  const off = await context.newPage();
  await off.goto(base);
  await off.getByRole('navigation').waitFor();
  await off.close();
  await context.setOffline(false);
  await endWorkout(page);
  server.intercept = undefined;
  await context.close();
});

test('051-2 a save fails during Force update\'s check: nothing removed; after Try again the repair runs once', async () => {
  const context = await newContext();
  const page = await installed(context);
  const beforeSw = await swSnapshot(page);
  server.intercept = serverOnly(5000);
  await devMenu(page);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await tab(page, 'Settings');
  await failSaves(page);
  await page.getByRole('radio', { name: 'kg', exact: true }).click();
  await warning(page).waitFor();
  await page.waitForTimeout(6000);
  assert.deepEqual(await swSnapshot(page), beforeSw, 'nothing unregistered or deleted, no marker');
  assert.equal(page.loads, 0);
  await page.getByText("Your last change isn't saved on this device yet, so the update didn't start.").waitFor();
  await context.setOffline(true);
  const off = await context.newPage();
  await off.goto(base);
  await off.getByRole('navigation').waitFor();
  await off.close();
  await context.setOffline(false);
  // Safe retry: store the change, then run Force update again. The worker is still C, so the repair reloads once
  // and honestly reports that the version didn't change; the change is kept.
  await allowSaves(page);
  await warning(page).getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved. Your last change is stored on this device.' }).waitFor();
  assert.equal(await unitStored(page), 'kg');
  server.intercept = serverOnly(0);
  await devMenu(page);
  await Promise.all([page.waitForEvent('load', { timeout: 20_000 }), page.getByRole('button', { name: 'Force update and restart' }).click()]);
  await page.getByText(`Still on ${C.version}. The update didn't apply.`).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  assert.equal(page.loads, 1, 'exactly one reload');
  assert.equal(await unitStored(page), 'kg', 'the change survived');
  server.intercept = undefined;
  await context.close();
});

// ---------------------------------------------------------------- 2b. worker can't be registered again (relay 053)

/** Pauses Force update right after the real unregister, and rejects the next `rejects` register calls. */
const hookWorker = (p, rejects) =>
  p.evaluate((n) => {
    window.__rejects = n;
    window.__registerCalls = 0;
    window.__paused = false;
    window.__release = new Promise((r) => (window.__doRelease = r));
    const unregister = ServiceWorkerRegistration.prototype.unregister;
    ServiceWorkerRegistration.prototype.unregister = async function () {
      const v = await unregister.call(this);
      window.__paused = true;
      await window.__release;
      return v;
    };
    const register = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = function (...args) {
      window.__registerCalls++;
      if (window.__rejects > 0) {
        window.__rejects--;
        return Promise.reject(new TypeError('test: register rejected'));
      }
      return register.apply(this, args);
    };
  }, rejects);
const liveRegistration = (p) =>
  p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return { present: !!r, active: !!r?.active, marker: sessionStorage.getItem('repbound.update.pending') };
  });
async function opensOffline(context) {
  await context.setOffline(true);
  const off = await context.newPage();
  try {
    await off.goto(base);
    await off.getByRole('navigation').waitFor({ timeout: 10_000 });
  } finally {
    await off.close();
    await context.setOffline(false);
  }
}
const LOST = 'The update stopped. The app may not reopen offline. Keep it open, reconnect and tap Check for updates.';

async function pausedRepairThenWorkout(page) {
  server.intercept = serverOnly(0); // version.json says D; the worker is still C
  await devMenu(page);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.waitForFunction(() => window.__paused === true, null, { timeout: 20_000 }); // unregistered, paused
  await startWorkout(page);
  await page.evaluate(() => window.__doRelease());
}

test('053 first re-register rejected (ChatGPT repro): retried, worker back, opens offline, workout intact, no reload', async () => {
  const context = await newContext();
  const page = await installed(context);
  await hookWorker(page, 1);
  await pausedRepairThenWorkout(page);
  await page.waitForFunction(() => window.__registerCalls >= 2, null, { timeout: 15_000 });
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 20_000 });
  assert.deepEqual(await liveRegistration(page), { present: true, active: true, marker: null });
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor();
  assert.equal(await page.getByText(LOST).count(), 0, 'no offline warning: the worker is back');
  await opensOffline(context);
  assert.equal(page.loads, 0, 'no surprise reload');
  server.intercept = undefined;
  await endWorkout(page);
  await context.close();
});

test('053 restore fails: clear warning, no reload or marker, workout and save warning intact; recovers on reconnect and on Check', async () => {
  const context = await newContext();
  const page = await installed(context);
  await hookWorker(page, 99); // every register call fails until allowed
  server.intercept = serverOnly(0);
  await devMenu(page);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.waitForFunction(() => window.__paused === true, null, { timeout: 20_000 });
  // While the worker is gone: a workout starts and a save fails.
  await startWorkout(page);
  await tab(page, 'Settings');
  await failSaves(page);
  await page.getByRole('radio', { name: 'kg', exact: true }).click();
  await warning(page).waitFor();
  await page.evaluate(() => window.__doRelease());
  await page.getByRole('alert').filter({ hasText: LOST }).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  assert.ok((await page.evaluate(() => window.__registerCalls)) >= 2, 'restore was tried (and retried)');
  assert.deepEqual(await liveRegistration(page), { present: false, active: false, marker: null }, 'honest: no registration, no repair marker');
  assert.equal(page.loads, 0, 'no reload');
  await warning(page).getByRole('button', { name: 'Try again' }).waitFor(); // save warning kept, separately
  await devMenu(page);
  assert.equal(await page.getByTestId('dev-service-worker').innerText(), 'not registered', 'status not stale');
  // A manual check while registering still fails keeps the offline warning (no generic error, no stale "active").
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(LOST).waitFor({ timeout: 15_000 });
  assert.equal(page.loads, 0);

  // Recovery on reconnect: the worker can be registered again and the app is back online.
  server.intercept = undefined; // C served normally
  await page.evaluate(() => (window.__rejects = 0));
  await context.setOffline(true);
  await context.setOffline(false); // "online" event
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 20_000 });
  await page.getByText(LOST).waitFor({ state: 'detached', timeout: 15_000 });
  assert.deepEqual(await liveRegistration(page), { present: true, active: true, marker: null });
  await opensOffline(context);
  // A manual check now works and shows a real result.
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(/You have the latest version\.|A newer version is already installed/).waitFor({ timeout: 20_000 });
  assert.notEqual(await page.getByTestId('dev-service-worker').innerText(), 'not registered');
  // Workout and the unsaved change are untouched; retry stores it.
  await allowSaves(page);
  await tab(page, 'Train');
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor();
  await warning(page).getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved. Your last change is stored on this device.' }).waitFor();
  assert.equal(await unitStored(page), 'kg');
  assert.equal(page.loads, 0, 'zero surprise reloads throughout');
  await endWorkout(page);
  await context.close();
});

test('053 restore fails, then recovery by Check for updates alone (no reconnect)', async () => {
  const context = await newContext();
  const page = await installed(context);
  await hookWorker(page, 2); // the restore's two attempts fail; later calls work
  await pausedRepairThenWorkout(page);
  await page.getByRole('alert').filter({ hasText: LOST }).waitFor({ timeout: 15_000 });
  assert.deepEqual(await liveRegistration(page), { present: false, active: false, marker: null });
  server.intercept = undefined;
  await devMenu(page);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(/You have the latest version\.|A newer version is already installed/).waitFor({ timeout: 20_000 });
  assert.equal(await page.getByText(LOST).count(), 0);
  assert.deepEqual(await liveRegistration(page), { present: true, active: true, marker: null });
  await opensOffline(context);
  await page.getByRole('button', { name: 'Check for updates' }).click(); // a second check also works
  await page.getByText(/You have the latest version\.|A newer version is already installed/).waitFor({ timeout: 20_000 });
  assert.equal(page.loads, 0);
  await endWorkout(page);
  await context.close();
});

// ---------------------------------------------------------------- 2c. new version fails to install (relay 057, Grok F-056-1)

const INSTALL_FAILED = "The download didn't finish, so nothing was installed. Stay online and tap Check for updates again later.";
/** The whole install-failed message, never a promise about offline use (relay 059). */
async function expectInstallFailed(page) {
  await page.getByText(INSTALL_FAILED, { exact: true }).waitFor({ timeout: 20_000 });
  const shown = await page.locator('.dev-msg').allInnerTexts();
  assert.deepEqual(shown, [INSTALL_FAILED], 'exactly the neutral message');
  assert.equal(await page.getByText(/offline/i).count(), 0, 'no offline assurance anywhere on screen');
}
/** Polls a page condition that may be async (page.waitForFunction doesn't await a returned promise). */
async function waitUntil(page, fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (!(await page.evaluate(fn))) {
    if (Date.now() > end) throw new Error(`waitUntil timed out: ${fn}`);
    await page.waitForTimeout(100);
  }
}
/** D is deployed, but one of its shell files fails (HTTP 500), so D's worker can't install. */
const brokenD = (delay = 0) => (rel) => (rel === 'manifest.webmanifest' ? { status: 500, ...(delay ? { delay } : {}) } : undefined);
const workerState = (p) =>
  p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return {
      present: !!r,
      active: r?.active?.scriptURL ? (await caches.keys()).filter((k) => k.startsWith('repbound-')).sort() : null,
      waiting: !!r?.waiting,
      marker: sessionStorage.getItem('repbound.update.pending'),
    };
  });

test('057 D fails to install: silent and manual checks say so (no Force advice); Force keeps C; recovery to D after the 500 clears', async () => {
  const context = await newContext();
  const page = await installed(context);
  const cState = await workerState(page);
  assert.equal(cState.present, true);
  assert.match(cState.active.join(), new RegExp(C.version.replace(/\./g, '\\.')));

  // Silent check at launch (fast failure).
  server.setRoot(D.dir);
  server.intercept = brokenD();
  await page.reload();
  await devMenu(page);
  await page.getByTestId('dev-last-check').filter({ hasText: 'install-failed' }).waitFor({ timeout: 20_000 });
  assert.equal(await page.getByText('Force update and restart"').count(), 0, 'no Force advice');
  page.loads = 0;

  // Manual check (fast failure).
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expectInstallFailed(page);
  assert.equal(await page.getByText("hasn't downloaded yet").count(), 0, 'not misdiagnosed as server-newer');

  // Force update directly while D is broken (slow failure): C's registration and caches stay, nothing reloads.
  server.intercept = brokenD(1500);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await expectInstallFailed(page);
  await page.waitForTimeout(2000);
  const after = await workerState(page);
  assert.deepEqual({ ...after, active: undefined }, { ...cState, active: undefined }, 'C registration kept, nothing waiting, no marker');
  for (const c of cState.active) assert.ok(after.active.includes(c), `C's cache ${c} kept`);
  assert.match(await controllerCache(page), new RegExp(`^repbound-${C.version.replace(/\./g, '\\.')}-`), 'C still controls the page');
  assert.equal(page.loads, 0, 'no reload');
  assert.equal(await page.getByTestId('dev-installed-version').innerText(), C.version);
  assert.notEqual(await page.getByTestId('dev-service-worker').innerText(), 'not registered');
  assert.equal(await page.getByText(/^Updated to/).count(), 0, 'no false success');
  await opensOffline(context); // C still opens offline

  // The 500 clears: the next check installs D; Update now activates it; D opens offline.
  server.intercept = undefined;
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('An update is ready to install.').waitFor({ timeout: 20_000 });
  await home(page);
  await Promise.all([page.waitForEvent('load'), page.getByRole('status').filter({ hasText: 'An update is ready.' }).getByRole('button', { name: 'Update now' }).click()]);
  await page.getByRole('status').filter({ hasText: `Updated to ${D.version}` }).waitFor({ timeout: 20_000 });
  const dState = await workerState(page);
  assert.match(dState.active.join(), new RegExp(D.version.replace(/\./g, '\\.')));
  await opensOffline(context);
  assert.deepEqual(errors, []);
  await context.close();
});

test('057 first install fails: honest "not registered", Check says install failed; recovers once the file is back', async () => {
  server.setRoot(C.dir);
  server.intercept = brokenD();
  const context = await newContext();
  const page = await open(context, { skip: true });
  await devMenu(page);
  await page.getByTestId('dev-service-worker').filter({ hasText: /^not registered$/ }).waitFor({ timeout: 20_000 });
  assert.equal((await workerState(page)).present, false);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expectInstallFailed(page); // first failure: there is no offline copy, so nothing may promise one
  await page.getByTestId('dev-service-worker').filter({ hasText: /^not registered$/ }).waitFor({ timeout: 10_000 });
  assert.equal((await workerState(page)).present, false, 'no stale registration claim');
  assert.equal(page.loads, 0);

  server.intercept = undefined;
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText(/You have the latest version\.|An update is ready to install\./).waitFor({ timeout: 20_000 });
  await waitUntil(page, async () => !!(await navigator.serviceWorker.getRegistration())?.active);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20_000 });
  await opensOffline(context);
  assert.equal(page.loads, 0);
  await context.close();
});

// ---------------------------------------------------------------- 3. another tab installs a newer controller

test('051-3 first control is not an update: no restart notice on a first visit', async () => {
  server.setRoot(C.dir);
  const context = await newContext();
  const page = await open(context, { skip: true });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  assert.equal(await page.getByRole('button', { name: 'Restart' }).count(), 0);
  assert.equal(page.loads, 0);
  await devMenu(page);
  assert.match(await page.getByTestId('dev-controlling-worker').innerText(), new RegExp(`^${C.version.replace(/\./g, '\\.')} `));
  await context.close();
});

test('051-3 clean, unsaved and workout tabs after another tab installs D: Restart offered, nothing navigates', async () => {
  const context = await newContext();
  const installer = await installed(context);
  const clean = await open(context);
  const dirty = await open(context);
  const busy = await open(context);
  for (const p of [clean, dirty, busy]) await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await startWorkout(busy);
  await tab(dirty, 'Settings');
  await failSaves(dirty);
  await dirty.getByRole('radio', { name: 'kg', exact: true }).click();
  await warning(dirty).waitFor();
  for (const p of [clean, dirty, busy]) p.loads = 0;

  server.setRoot(D.dir);
  await devMenu(installer);
  await installer.getByRole('button', { name: 'Check for updates' }).click();
  await installer.getByText('An update is ready to install.').waitFor({ timeout: 20_000 });
  await home(installer);
  await Promise.all([installer.waitForEvent('load'), installer.getByRole('status').filter({ hasText: 'An update is ready.' }).getByRole('button', { name: 'Update now' }).click()]);
  await installer.getByRole('status').filter({ hasText: `Updated to ${D.version}` }).waitFor({ timeout: 20_000 });

  const notice = (p) => p.getByRole('status').filter({ hasText: 'A newer version was installed in another window' });
  await notice(clean).waitFor({ timeout: 10_000 });
  await notice(dirty).waitFor({ timeout: 10_000 });
  await busy.waitForTimeout(2000);
  for (const [name, p] of [['clean', clean], ['dirty', dirty], ['workout', busy]]) {
    assert.match(await controllerCache(p), new RegExp(`^repbound-${D.version.replace(/\./g, '\\.')}-`), `${name}: controller is D`);
    assert.equal(p.loads, 0, `${name}: no navigation`);
  }
  assert.equal(await notice(busy).count(), 0, 'workout tab: banner hidden during the workout');
  await busy.getByRole('heading', { name: 'Manual workout' }).waitFor();

  // Displayed build: still C in every stale tab (it runs C's files), controller shown separately.
  for (const p of [clean, dirty]) {
    await devMenu(p);
    assert.equal(await p.getByTestId('dev-installed-version').innerText(), C.version);
    assert.match(await p.getByTestId('dev-controlling-worker').innerText(), new RegExp(`^${D.version.replace(/\./g, '\\.')} `));
  }
  // A manual check in the stale tab advises a plain restart, never Force update.
  await clean.getByRole('button', { name: 'Check for updates' }).click();
  await clean.getByText('A newer version is already installed on this device. Tap Restart to use it.').waitFor({ timeout: 20_000 });
  assert.equal(await clean.getByText('Force update and restart"').count(), 0);
  assert.equal(await clean.getByTestId('dev-last-check').innerText().then((t) => t.endsWith('restart-needed')), true);

  // Workout tab: after the workout ends (before the other tabs restart, so they load it ended), the notice appears; still no navigation by itself.
  await endWorkout(busy);
  await notice(busy).waitFor();
  await busy.waitForTimeout(1500);
  assert.equal(busy.loads, 0, 'workout tab never navigated by itself');

  // Unsaved tab: Restart is refused until Try again stores the change; then one restart lands on D, change kept.
  await home(dirty);
  await notice(dirty).getByRole('button', { name: 'Restart' }).click();
  await dirty.getByText("Your last change isn't saved on this device yet, so the app didn't restart.").waitFor();
  await dirty.waitForTimeout(2500);
  assert.equal(dirty.loads, 0, 'unsaved tab: Restart refused');
  await allowSaves(dirty);
  await warning(dirty).getByRole('button', { name: 'Try again' }).click();
  await dirty.getByText('Your change is saved now. Tap Restart to finish.').waitFor();
  await dirty.waitForTimeout(1500);
  assert.equal(dirty.loads, 0, 'no reload by itself after the retry');
  await Promise.all([dirty.waitForEvent('load'), dirty.getByRole('status').filter({ hasText: 'Your change is saved now.' }).getByRole('button', { name: 'Restart' }).click()]);
  await devMenu(dirty);
  assert.equal(await dirty.getByTestId('dev-installed-version').innerText(), D.version);
  assert.equal(await unitStored(dirty), 'kg');

  // Clean tab: one restart lands on D.
  await home(clean);
  await clean.getByRole('status').filter({ hasText: 'A newer version is already installed' }).waitFor(); // the check's advice is now the notice
  await Promise.all([clean.waitForEvent('load'), clean.getByRole('button', { name: 'Restart', exact: true }).click()]);
  await devMenu(clean);
  assert.equal(await clean.getByTestId('dev-installed-version').innerText(), D.version);
  assert.equal(clean.loads, 1);

  // Same version, new build (D → D2): the clean tab (now on D) is offered a restart too.
  clean.loads = 0;
  await installer.reload(); // it loaded while the other tab's workout was open; tabs don't share memory
  server.setRoot(D2.dir);
  await devMenu(installer);
  await installer.getByRole('button', { name: 'Check for updates' }).click();
  await installer.getByText('An update is ready to install.').waitFor({ timeout: 20_000 });
  await home(installer);
  await Promise.all([installer.waitForEvent('load'), installer.getByRole('status').filter({ hasText: 'An update is ready.' }).getByRole('button', { name: 'Update now' }).click()]);
  await home(clean);
  await notice(clean).waitFor({ timeout: 10_000 });
  assert.equal(clean.loads, 0);
  await devMenu(clean);
  assert.equal(await clean.getByTestId('dev-installed-version').innerText(), D.version, 'same version string');
  const [running, ctl] = [await clean.getByTestId('dev-installed-build').innerText(), await clean.getByTestId('dev-controlling-worker').innerText()];
  assert.ok(!ctl.includes(running), `different build: running ${running}, controller ${ctl}`);
  assert.deepEqual(errors, []);
  await context.close();
});
