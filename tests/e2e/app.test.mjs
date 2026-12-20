// End-to-end tests in headless Chromium at phone size, against the production build served under /Repbound/.
// These are emulator tests, not real-iPhone tests (Q24 is a manual beta check).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';

const OUT = new URL('../../test-results/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let server, browser, context, page, base;
const requests = [];

before(async () => {
  server = await startServer(0);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  context.on('request', (r) => requests.push(r.url()));
  page = await context.newPage();
  page.on('pageerror', (e) => {
    throw e;
  });
});

after(async () => {
  await browser?.close();
  server?.close();
});

const shot = (name) => page.screenshot({ path: `${OUT}${name}.png`, fullPage: false });
const noHorizontalOverflow = async (label) => {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  assert.ok(sw <= cw + 1, `${label}: horizontal overflow ${sw} > ${cw}`);
};

test('first run: onboarding with equipment, autosaved', async () => {
  await page.goto(base);
  await page.getByRole('heading', { name: /Train for real/ }).waitFor();
  await shot('01-welcome');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('radio', { name: 'New' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Build muscle' }).click();
  await page.getByRole('button', { name: 'Chest' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: '25m' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /Fixed dumbbell pairs/ }).click();
  await page.getByLabel('Fixed dumbbell weights').fill('8, 12, 6');
  await page.getByLabel('Fixed dumbbell weights').blur();
  await page.getByRole('button', { name: /Adjustable dumbbells/ }).click();
  await page.getByRole('button', { name: /^Bench$/ }).click();
  await shot('02-equipment');
  // Reload mid-onboarding: answers and step persist.
  await page.reload();
  await page.getByRole('heading', { name: 'Your equipment' }).waitFor();
  assert.equal(await page.getByLabel('Fixed dumbbell weights').inputValue(), '6, 8, 12');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Build first workout' }).click();
  await page.getByRole('heading', { name: 'Build workout' }).waitFor();
});

test('build manual workout; unavailable equipment is filtered (Q10)', async () => {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add exercise' });
  await dialog.getByText('Needs equipment you haven').waitFor();
  assert.ok(await dialog.getByText('Needs a resistance band').first().isVisible());
  await page.waitForTimeout(400);
  await shot('03-picker');
  await dialog.getByRole('button', { name: /Standing supinated dumbbell curl/ }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: /Single-arm supported dumbbell row/ }).click();
  await page.getByRole('button', { name: 'Increase sets for Standing supinated dumbbell curl' }).click();
  await shot('04-builder');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor();
});

test('log sets; rest timer; reload restores session and timer (Q16/Q17)', async () => {
  const curl = page.getByRole('region', { name: 'Standing supinated dumbbell curl' });
  await curl.getByLabel('Weight per dumbbell, set 1').fill('12');
  await curl.getByLabel('Reps, set 1').fill('10');
  await curl.getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByRole('timer', { name: 'Rest timer' }).waitFor();
  // New set copies previous values: set 2 had no values, add one to verify copy.
  await curl.getByLabel('Weight per dumbbell, set 2').fill('13');
  await curl.getByText('Not one of your listed weights').waitFor();
  await curl.getByLabel('Weight per dumbbell, set 2').fill('12');
  await curl.getByLabel('Reps, set 2').fill('9');
  await curl.getByRole('button', { name: 'Complete set 2' }).click();
  const row = page.getByRole('region', { name: 'Single-arm supported dumbbell row' });
  await row.getByLabel('Reps, set 1').first().fill('10');
  await row.getByLabel('Weight per dumbbell, set 1').first().fill('8');
  await row.getByRole('button', { name: 'Complete set 1' }).first().click();
  await shot('05-logger');
  await noHorizontalOverflow('logger 390');

  const before = await page.getByRole('timer').textContent();
  await page.reload();
  await page.getByRole('heading', { name: 'Manual workout' }).waitFor();
  const curl2 = page.getByRole('region', { name: 'Standing supinated dumbbell curl' });
  assert.equal(await curl2.getByLabel('Weight per dumbbell, set 1').inputValue(), '12');
  assert.equal(await curl2.getByLabel('Reps, set 2').inputValue(), '9');
  assert.equal(await curl2.getByRole('button', { name: /Set 1 done/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('timer').waitFor();
  assert.ok(before && (await page.getByRole('timer').textContent()), 'rest timer survives reload');
  // Today shows resume above other actions.
  await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Resume workout' }).waitFor();
  await page.getByRole('button', { name: 'Resume workout' }).click();
});

test('pain stop removes remaining sets of that movement (Q06)', async () => {
  const curl = page.getByRole('region', { name: 'Standing supinated dumbbell curl' });
  await curl.getByRole('button', { name: 'Report pain' }).click();
  await page.getByRole('dialog', { name: 'Stop this movement?' }).getByRole('button', { name: 'Stop movement' }).click();
  await curl.getByText('Stopped for pain').waitFor();
  assert.equal(await curl.getByRole('button', { name: 'Complete set 3' }).count(), 0);
  assert.equal(await curl.getByRole('button', { name: /Set \d done/ }).count(), 2);
});

test('finish partial; history shows it', async () => {
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: /Ended early/ }).click();
  await page.getByText('Ended early').first().waitFor();
  await page.getByText('Stopped for pain').waitFor();
  await shot('06-session-detail');
  await page.getByRole('navigation').getByRole('link', { name: 'Progress' }).click();
  await page.getByRole('link', { name: /Manual workout/ }).waitFor();
  await shot('07-progress');
});

let exported;
test('export, malformed import leaves data untouched, valid import restores (Q18)', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
  exported = readFileSync(await download.path(), 'utf8');
  const json = JSON.parse(exported);
  assert.equal(json.format, 'repbound-backup');
  assert.equal(json.data.sessions.length, 1);
  await page.getByTestId('last-export').getByText('Last export').waitFor();

  writeFileSync(`${OUT}bad.json`, '{"format":"repbound-backup","schemaVersion":1,"createdAt":"x"');
  await page.getByTestId('import-input').setInputFiles(`${OUT}bad.json`);
  await page.getByText('Import failed. Nothing was changed.').waitFor();

  // Delete the session, then restore it from the valid backup.
  await page.getByRole('navigation').getByRole('link', { name: 'Progress' }).click();
  await page.getByRole('link', { name: /Manual workout/ }).click();
  await page.getByRole('button', { name: 'Delete this workout' }).click();
  await page.getByRole('dialog', { name: 'Delete this workout?' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByText('No finished workouts yet').waitFor();

  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  writeFileSync(`${OUT}good.json`, exported);
  await page.getByTestId('import-input').setInputFiles(`${OUT}good.json`);
  const dlg = page.getByRole('dialog', { name: 'Replace all data with this backup?' });
  await dlg.getByText('1 workout, 3 sets').waitFor();
  await page.waitForTimeout(400);
  await shot('08-import-preview');
  await dlg.getByRole('button', { name: 'Replace my data' }).click();
  await page.getByText('Backup restored.').waitFor();
  await page.getByRole('navigation').getByRole('link', { name: 'Progress' }).click();
  await page.getByRole('link', { name: /Manual workout/ }).waitFor();
});

test('installed shell works offline after first load (Q17/PWA)', async () => {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.active?.state;
  });
  await page.reload(); // ensure the page is controlled by the SW
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page controlled by service worker');
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'Progress' }).waitFor();
  await page.getByRole('link', { name: /Manual workout/ }).waitFor();
  await context.setOffline(false);
});

test('light theme, 320px width, no overflow (Q21 partial)', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Light' }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const tab of ['Today', 'Train', 'Progress', 'Character', 'Settings']) {
    await page.getByRole('navigation').getByRole('link', { name: tab, exact: true }).click();
    await page.waitForTimeout(100);
    await noHorizontalOverflow(`${tab} 320 light`);
  }
  await page.getByRole('navigation').getByRole('link', { name: 'Today', exact: true }).click();
  await shot('09-today-light-320');
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('navigation').getByRole('link', { name: 'Today', exact: true }).click();
  await shot('10-today-dark');
});

test('no request ever leaves the local origin (Q22)', () => {
  const origin = new URL(base).origin;
  const external = requests.filter((u) => !u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:'));
  assert.deepEqual(external, []);
});
