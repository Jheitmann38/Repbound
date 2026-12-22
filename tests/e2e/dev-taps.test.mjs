// Relay 067: the hidden developer menu opens on the fifth quick tap on the version number. A burst that keeps going
// (the owner's sixth tap restarted the app on a real iPhone) must not press anything on the menu: no restart, force
// update, check, copy or navigation, wherever the taps land and however the page scrolls. Deliberate use afterwards,
// by touch or keyboard, still works. Real touch input (Playwright touchscreen) at phone sizes, fictional data only.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
import { unnamedControls } from './a11y.mjs';
import { waitUntil } from './wait.mjs';

let server, browser, base;
before(async () => {
  server = await startServer(0);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {});
});
after(async () => {
  await browser?.close();
  server?.close();
});

const PHONES = [
  { name: 'iPhone 6.1"', viewport: { width: 390, height: 844 } },
  { name: 'iPhone SE', viewport: { width: 375, height: 667 } },
];
const GAP = 120; // ms between taps: a quick burst

async function phone(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const n = { loads: 0 };
  page.on('load', () => n.loads++);
  await page.goto(base);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  n.loads = 0;
  return { context, page, errors, n };
}
const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
async function versionPoint(page) {
  await page.getByRole('navigation').getByRole('link', { name: /^Settings/ }).click();
  const v = page.getByTestId('app-version');
  await v.scrollIntoViewIfNeeded();
  return center(await v.boundingBox());
}
async function tapAt(page, { x, y }, times) {
  for (let i = 0; i < times; i++) {
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(GAP);
  }
}
const armed = (page) => page.getByTestId('dev-menu').getAttribute('data-armed');
/** Nothing happened: no reload, no navigation away, no update message, no copy. */
async function nothingHappened(page, n, label) {
  assert.equal(n.loads, 0, `${label}: no reload or restart`);
  assert.equal(await page.evaluate(() => location.hash), '#/settings/developer', `${label}: no navigation`);
  assert.deepEqual(await page.locator('.dev-msg').allInnerTexts(), [], `${label}: no check, update or restart message`);
  assert.equal(await page.getByText(/Diagnostics copied|Couldn't copy/).count(), 0, `${label}: nothing copied`);
}

for (const { name, viewport } of PHONES) {
  test(`067 ${name}: a tap burst at the version number goes on through the screen change and presses nothing`, async () => {
    const { context, page, errors, n } = await phone(viewport);
    const p = await versionPoint(page);
    await tapAt(page, p, 5);
    await page.getByRole('heading', { name: 'Developer' }).waitFor();
    // Extra rapid taps at the same coordinates, as the owner's sixth tap did.
    await tapAt(page, p, 8);
    const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button, a')?.textContent?.trim() ?? null, p);
    console.log(`# ${name}: control under the version-number point on Developer: ${JSON.stringify(under)}`);
    assert.equal(await armed(page), 'no', 'still guarded while the burst goes on');
    await page.waitForTimeout(400);
    await nothingHappened(page, n, 'after the burst');
    await waitUntil(page, () => document.querySelector('[data-testid="dev-menu"]')?.dataset.armed === 'yes', 3000);
    await page.waitForTimeout(1500);
    await nothingHappened(page, n, 'after arming');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test(`067 ${name}: burst taps landing on Restart, Force update, Check, Copy and Back, with a scroll between, press nothing; deliberate taps then work`, async () => {
    const { context, page, errors, n } = await phone(viewport);
    const p = await versionPoint(page);
    await tapAt(page, p, 5);
    await page.getByRole('heading', { name: 'Developer' }).waitFor();
    // While guarded: the controls say so to assistive tech, and a status explains it.
    assert.equal(await page.getByRole('button', { name: 'Restart app' }).getAttribute('aria-disabled'), 'true');
    await page.getByRole('status').filter({ hasText: 'Buttons turn on once you stop tapping.' }).waitFor();
    const names = ['Restart app', 'Force update and restart', 'Check for updates', 'Copy diagnostics', 'Back'];
    for (const [i, label] of names.entries()) {
      const b = page.getByRole('button', { name: label });
      if (i === 2) await page.evaluate(() => window.scrollBy(0, 120)); // the layout moves mid-burst
      await b.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.touchscreen.tap(...Object.values(center(await b.boundingBox())));
      await page.waitForTimeout(GAP);
    }
    await nothingHappened(page, n, 'burst on the controls');
    // The burst has stopped: deliberate taps work.
    await waitUntil(page, () => document.querySelector('[data-testid="dev-menu"]')?.dataset.armed === 'yes', 3000);
    assert.equal(await page.getByRole('button', { name: 'Restart app' }).getAttribute('aria-disabled'), null);
    assert.equal(await page.getByText('Buttons turn on once you stop tapping.').count(), 0);
    const check = page.getByRole('button', { name: 'Check for updates' });
    await check.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.touchscreen.tap(...Object.values(center(await check.boundingBox())));
    await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
    const restart = page.getByRole('button', { name: 'Restart app' });
    await restart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await Promise.all([page.waitForEvent('load'), page.touchscreen.tap(...Object.values(center(await restart.boundingBox())))]);
    await page.waitForTimeout(1500);
    assert.equal(n.loads, 1, 'a deliberate Restart restarts exactly once');
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('067: a menu opened by link needs no pause; keyboard use works; every control is named; build shown in Settings', async () => {
  const { context, page, errors, n } = await phone(PHONES[0].viewport);
  await page.getByRole('navigation').getByRole('link', { name: /^Settings/ }).click();
  assert.match(await page.getByTestId('settings-build').innerText(), /^build ([0-9a-f]{12}|not known yet)$/);
  await waitUntil(page, () => /^build [0-9a-f]{12}$/.test(document.querySelector('[data-testid="settings-build"]')?.textContent ?? ''), 10_000);
  const shown = (await page.getByTestId('settings-build').innerText()).replace('build ', '');
  await page.evaluate(() => (location.hash = '#/settings/developer'));
  await page.getByRole('heading', { name: 'Developer' }).waitFor();
  assert.equal(await armed(page), 'yes', 'no pause without a tap burst');
  assert.equal(await page.getByTestId('dev-installed-build').innerText(), shown, 'Settings shows the same build as the menu');
  assert.deepEqual(await unnamedControls(page), [], 'every control named');
  await page.getByRole('button', { name: 'Check for updates' }).focus();
  await page.keyboard.press('Enter');
  await page.getByText('You have the latest version.').waitFor({ timeout: 20_000 });
  assert.equal(n.loads, 0);
  assert.deepEqual(errors, []);
  await context.close();
});
