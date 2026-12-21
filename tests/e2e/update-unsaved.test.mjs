// Relay 047: no update path discards a change that couldn't be saved. Two real builds (C → D), like a deploy,
// in their own context so the main update tests keep their order. Failures are injected into this page's own
// IndexedDB calls. Fictional data only.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = `${ROOT}test-results/update-unsaved/`;
mkdirSync(OUT, { recursive: true });
const C = { version: '9.9.0-test.c', dir: `${OUT}build-c/` };
const D = { version: '9.9.0-test.d', dir: `${OUT}build-d/` };
const build = (v) => execFileSync(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], { env: { ...process.env, REPBOUND_OUT: v.dir, REPBOUND_VERSION: v.version }, stdio: 'pipe' });

let server, browser, context, page, base;
const loads = [];
const errors = [];
before(async () => {
  build(C);
  build(D);
  server = await startServer(0, C.dir);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {});
  context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('load', () => loads.push(Date.now()));
});
after(async () => {
  await browser?.close();
  server?.close();
});

const tab = (p, name) => p.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click();
const devMenu = async (p) => {
  await p.evaluate(() => (location.hash = '#/settings/developer'));
  await p.getByRole('heading', { name: 'Developer' }).waitFor();
};
const unitStored = () =>
  page.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('repbound'); q.onsuccess = () => r(q.result); });
    const s = await new Promise((r) => { const q = db.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => r(q.result); });
    db.close();
    return s?.unit;
  });
const hasWaiting = (p) => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
const failSaves = () =>
  page.evaluate(() => {
    window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
const allowSaves = () => page.evaluate(() => (IDBObjectStore.prototype.put = window.__put));
const warning = () => page.getByRole('alert').filter({ hasText: 'Not saved' });

test('047: build C installed, build D deployed and waiting; a save fails and its warning is hidden', async () => {
  await page.goto(base);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'controlled by build C');
  server.setRoot(D.dir);
  await devMenu(page);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('An update is ready to install.').waitFor({ timeout: 20_000 });
  await tab(page, 'Settings');
  await failSaves();
  await page.getByRole('radio', { name: 'kg', exact: true }).click();
  await warning().waitFor();
  await warning().getByRole('button', { name: 'Hide' }).click();
  await warning().waitFor({ state: 'detached' });
  assert.notEqual(await unitStored(), 'kg', 'storage does not have the change (a fresh install has no settings record yet)');
  loads.length = 0;
});

test('047: "Update now" and "Force update" refuse before activating anything; the warning comes back', async () => {
  await page.getByRole('status').filter({ hasText: 'An update is ready.' }).getByRole('button', { name: 'Update now' }).click();
  await page.getByText("Your last change isn't saved on this device yet, so the update didn't start.").waitFor();
  await warning().getByRole('button', { name: 'Try again' }).waitFor();
  await devMenu(page);
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.getByText("so the update didn't start").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(loads.length, 0, 'no reload');
  assert.equal(await hasWaiting(page), true, 'build D is still waiting: it was never activated or removed');
  assert.equal(await page.getByTestId('dev-installed-version').innerText(), C.version);
});

test('047: another tab installs D while this one has an unsaved change: this tab does not reload', async () => {
  const other = await context.newPage();
  await other.goto(base);
  const banner = other.getByRole('status').filter({ hasText: 'An update is ready.' });
  await banner.waitFor({ timeout: 15_000 });
  await Promise.all([other.waitForEvent('load'), banner.getByRole('button', { name: 'Update now' }).click()]);
  await other.getByRole('status').filter({ hasText: `Updated to ${D.version}` }).waitFor({ timeout: 20_000 });
  await other.close();
  await page.waitForTimeout(3000);
  assert.equal(loads.length, 0, 'the unsaved tab was not reloaded');
  // In Chromium this tab shows no notice and keeps running C until it restarts: the cross-tab handler only acts
  // on an update it saw waiting, and that flag is cleared before the controller changes. If it does act, it goes
  // through the same reload gate as Restart, which refuses while anything is unsaved (unit tests).
  await warning().getByRole('button', { name: 'Try again' }).waitFor(); // still there, retry still possible
  assert.notEqual(await unitStored(), 'kg');
});

test('047: retry stores the change; nothing reloads by itself; one restart lands on D with the change kept', async () => {
  await allowSaves();
  await warning().getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved. Your last change is stored on this device.' }).waitFor();
  assert.equal(await unitStored(), 'kg');
  await page.waitForTimeout(2500);
  assert.equal(loads.length, 0, 'no automatic reload after the retry');
  await devMenu(page);
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Restart app' }).click()]);
  await page.waitForTimeout(1500);
  assert.equal(loads.length, 1, 'exactly one reload');
  await devMenu(page);
  assert.equal(await page.getByTestId('dev-installed-version').innerText(), D.version);
  await tab(page, 'Settings');
  assert.ok(await page.getByRole('radio', { name: 'kg', exact: true }).isChecked(), 'the change survived the update');
  assert.deepEqual(errors, []);
});
