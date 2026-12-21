// End-to-end tests in headless Chromium at phone size, against the production build served under /Repbound/.
// These are emulator tests, not real-iPhone tests (Q24 is a manual beta check).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
import { focusIndicators, pageProbe, unnamedControls } from './a11y.mjs';

const OUT = fileURLToPath(new URL('../../test-results/', import.meta.url));
mkdirSync(OUT, { recursive: true });
let server, browser, context, page, base;
const requests = [];

before(async () => {
  server = await startServer(0);
  base = `http://127.0.0.1:${server.address().port}/Repbound/`;
  browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {}); // e.g. REPBOUND_E2E_CHANNEL=msedge on Windows
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  page = await context.newPage();
  // App traffic = requests from the app's page or its service worker. Browser UI (e.g. Edge's download panel)
  // has neither and isn't app traffic (QA 2026-12-21).
  context.on('request', (r) => {
    let fromApp = !!r.serviceWorker();
    try {
      fromApp ||= r.frame().page() === page;
    } catch {
      /* no frame: not from the page */
    }
    if (fromApp) requests.push(r.url());
  });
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
  const { sw, cw, wide } = await page.evaluate(() => {
    const cw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right + scrollX > cw + 1 && !e.closest('.tabbar') && ![...e.children].some((c) => c.getBoundingClientRect().right + scrollX > cw + 1))
      .slice(0, 4)
      .map((e) => `${e.parentElement?.className ?? ''} > ${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} "${(e.textContent ?? '').trim().slice(0, 20)}" right=${Math.round(e.getBoundingClientRect().right + scrollX)}`);
    return { sw: document.documentElement.scrollWidth, cw, wide };
  });
  assert.ok(sw <= cw + 1, `${label}: horizontal overflow ${sw} > ${cw} (${wide.join('; ')})`);
};

/** Accessibility probe on the current screen (names, AA contrast, 24 px and 44 px targets). */
const probeScreen = async (label) => {
  const p = await page.evaluate(pageProbe);
  assert.deepEqual(await unnamedControls(page), [], `${label}: unnamed controls`);
  assert.deepEqual(p.contrast, [], `${label}: contrast`);
  assert.deepEqual(p.targets, [], `${label}: targets below 24 px`);
  assert.deepEqual(p.small44, [], `${label}: targets below 44 px`);
  assert.deepEqual(p.structure, [], `${label}: invalid ARIA table/list structure (F-07)`);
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
  await page.getByRole('heading', { name: 'Workouts per week' }).waitFor();
  assert.ok(await page.getByRole('radio', { name: /^2–3/ }).getByLabel('recommended').isVisible(), 'beginner recommendation marked');
  await page.getByRole('radio', { name: /^2–3/ }).click();
  await page.getByText('Flexible: aim for 2').waitFor();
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
  await page.getByRole('button', { name: 'Build my own' }).click();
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
  // F-03: 0 reps can't be logged as a completed set (list mode).
  await curl.getByLabel('Reps, set 1').fill('0');
  await curl.getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByText('Enter at least 1 rep or 1 second to log this set.').waitFor();
  assert.equal(await curl.getByRole('button', { name: /Set 1 done/ }).count(), 0);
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
  // F-11: logged sets are read-only after the stop (no edits, no undo).
  for (const name of ['Weight per dumbbell, set 1', 'Reps, set 1', 'Reps, set 2']) assert.equal(await curl.getByLabel(name).isDisabled(), true, name);
  assert.equal(await curl.getByRole('button', { name: /Set 1 done/ }).isDisabled(), true);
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
  // F-01: a skeleton profile or negative set values are refused too; the existing workout is untouched (checked below).
  for (const [name, mut, reason] of [
    ['skeleton-profile', (j) => { j.data.profile = { id: 'profile' }; }, 'profile.restrictions invalid'],
    ['negative-reps', (j) => { j.data.sessions[0].exercises[0].sets[0].reps = -10; }, 'has negative reps/seconds'],
  ]) {
    const j = JSON.parse(exported);
    mut(j);
    writeFileSync(`${OUT}${name}.json`, JSON.stringify(j));
    await page.getByTestId('import-input').setInputFiles(`${OUT}${name}.json`);
    await page.getByText(reason).waitFor();
    await page.getByText('Import failed. Nothing was changed.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Replace my data' }).count(), 0, `${name}: no replace offered`);
  }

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

test('coach: check-in, recommended plan, guided logging with effort, list switch, reload, finish (Q06/Q16/Q17/Q25)', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Today', exact: true }).click();
  const card = page.getByRole('region', { name: 'Recommended workout' });
  await card.getByRole('radio', { name: '45' }).click();
  await card.getByText(/About \d+ min/).waitFor();
  // The curl was stopped for pain earlier, so the coach never plans it (Q06/Q25).
  assert.ok(!(await card.textContent()).includes('Standing supinated dumbbell curl'));
  await shot('11-today-coach');
  await card.getByRole('button', { name: 'Start workout' }).click();
  const sheet = page.getByRole('dialog', { name: 'Quick check-in' });
  await page.waitForTimeout(300);
  await shot('12-checkin');
  await sheet.getByRole('button', { name: 'All good today' }).click();
  await page.getByRole('heading', { name: /^Workout [AB]$/ }).waitFor();
  await page.getByText('Why this plan').click();
  await page.getByText(/^Workout A: /).waitFor();
  assert.ok(!(await page.locator('main').textContent()).includes('Standing supinated dumbbell curl'));
  await shot('13-plan-preview');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByText(/^Exercise 1 of \d+$/).waitFor();
  assert.equal(await page.getByRole('radio', { name: 'Guided' }).getAttribute('aria-checked'), 'true');
  // Practice set → practice feedback → working sets → effort on the last set + "couldn't finish" icon.
  await page.getByText(/^Practice set/).waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await shot('14-guided-practice');
  // F-03: 0 reps is refused in guided mode too; the view stays on the same open set.
  const guidedReps = page.getByLabel('Reps', { exact: true });
  const prefilled = await guidedReps.inputValue();
  await guidedReps.fill('0');
  await page.getByRole('button', { name: 'Complete set', exact: true }).click();
  await page.getByText('Enter at least 1 rep or 1 second to log this set.').waitFor();
  assert.equal(await page.getByRole('group', { name: 'How did the practice set feel?' }).count(), 0);
  await guidedReps.fill(prefilled || '8');
  await page.getByRole('button', { name: 'Complete set', exact: true }).click();
  await page.getByRole('group', { name: 'How did the practice set feel?' }).getByRole('button', { name: 'Easy' }).click();
  await page.getByRole('button', { name: 'Next set' }).click();
  const first = (await page.locator('.guided-card .ex-title').textContent()).trim();
  let guard = 0;
  while (guard++ < 6 && (await page.getByRole('group', { name: 'Reps left in the tank on the last set' }).count()) === 0) {
    await page.getByRole('button', { name: 'Complete set', exact: true }).click();
  }
  const effort = page.getByRole('group', { name: 'Reps left in the tank on the last set' });
  await effort.getByRole('button', { name: '2 to 3 reps left' }).click();
  await effort.getByRole('button', { name: "Couldn't finish this set" }).click();
  assert.equal(await effort.getByRole('button', { name: "Couldn't finish this set" }).getAttribute('aria-pressed'), 'true');
  // Movement-level form report (relay 034): optional, three states, same control in guided and list.
  const formGroup = (root) => root.getByRole('radiogroup', { name: 'Form on every working set of this movement' });
  assert.equal(await formGroup(page).getByRole('radio', { name: 'Not reported' }).getAttribute('aria-checked'), 'true');
  await formGroup(page).getByRole('radio', { name: 'Broke down' }).click();
  assert.equal(await formGroup(page).getByRole('radio', { name: 'Broke down' }).getAttribute('aria-checked'), 'true');
  await page.getByText("These sets won't count as records.").waitFor();
  await shot('15-guided-effort');
  await noHorizontalOverflow('guided 390');
  await probeScreen('guided 390');
  await page.setViewportSize({ width: 320, height: 640 });
  await noHorizontalOverflow('guided 320');
  await probeScreen('guided 320');
  await formGroup(page).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot('15b-guided-form-320');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^Next: / }).click();
  await page.getByText(/^Exercise 2 of \d+$/).waitFor();
  // Switch to list: same sets, same completion (Q16).
  await page.getByRole('radio', { name: 'List' }).click();
  const region = page.getByRole('region', { name: first });
  const doneCount = await region.getByRole('button', { name: /done\. Tap to undo/ }).count();
  assert.ok(doneCount >= 2, `logged sets visible in list (${doneCount})`);
  assert.equal(await region.getByRole('button', { name: "Couldn't finish this set" }).getAttribute('aria-pressed'), 'true');
  assert.equal(await formGroup(region).getByRole('radio', { name: 'Broke down' }).getAttribute('aria-checked'), 'true', 'form report carried to list');
  await formGroup(region).getByRole('radio', { name: 'Clean' }).click();
  assert.equal(await formGroup(region).getByRole('radio', { name: 'Clean' }).getAttribute('aria-checked'), 'true');
  await shot('16-list-same-session');
  await probeScreen('list 390');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(200);
  await formGroup(region).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot('16b-list-form-320');
  await noHorizontalOverflow('list 320');
  await probeScreen('list 320');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('radio', { name: 'Guided' }).click();
  await page.getByText(/^Exercise 2 of \d+$/).waitFor();
  await page.waitForTimeout(300); // let the view-mode write land before the simulated app kill
  await page.reload();
  await page.getByText(/^Exercise 2 of \d+$/).waitFor(); // resumes where you left off (Q17)
  await page.getByRole('radio', { name: 'List' }).click();
  assert.equal(await formGroup(page.getByRole('region', { name: first })).getByRole('radio', { name: 'Clean' }).getAttribute('aria-checked'), 'true', 'form report survives reload');
  await page.getByRole('radio', { name: 'Guided' }).click();
  await page.getByText(/^Exercise 2 of \d+$/).waitFor();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: /Ended early/ }).click();
  await page.getByRole('heading', { name: 'Next time' }).waitFor();
  await shot('17-finish-next-time');
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByText('pain reported in a workout').waitFor();
});

test('coach: 10 minutes offers short/recovery; very low energy gives recovery; unwell means rest (Q07/Q09)', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Today', exact: true }).click();
  const card = page.getByRole('region', { name: 'Recommended workout' });
  await card.getByRole('radio', { name: '10' }).click();
  await card.getByRole('button', { name: 'Start short workout' }).waitFor();
  await card.getByText("there's nothing to make up").waitFor();
  await card.getByRole('button', { name: 'Start short workout' }).click();
  let sheet = page.getByRole('dialog', { name: 'Quick check-in' });
  await sheet.getByRole('checkbox', { name: /unwell/ }).check();
  await sheet.getByRole('button', { name: 'Build my workout' }).click();
  await page.getByRole('dialog', { name: 'Rest today' }).getByRole('button', { name: 'OK' }).click();
  await card.getByRole('button', { name: 'Start short workout' }).click();
  sheet = page.getByRole('dialog', { name: 'Quick check-in' });
  await sheet.getByRole('radio', { name: 'Very low' }).click();
  await sheet.getByRole('button', { name: 'Build my workout' }).click();
  await page.getByRole('heading', { name: 'Recovery session' }).waitFor();
  await shot('18-recovery');
  await page.getByRole('button', { name: 'Discard draft' }).click();
  await page.getByRole('dialog', { name: 'Discard this draft?' }).getByRole('button', { name: 'Discard' }).click();
});

test('character: XP ledger, learning checklist, equipment confirm; reload never duplicates awards (Q15)', async () => {
  await page.goto(base + '#/character');
  await page.getByRole('heading', { name: /Level \d+/ }).waitFor();
  const xp = async () => Number((await page.getByText(/XP total/).textContent()).match(/(\d+) XP total/)[1]);
  const start = await xp();
  assert.ok(start > 0, 'workouts from earlier tests earned XP');
  assert.equal(await page.locator('.skill-node').count(), 9);
  // The very-low-energy check-in happened on a day with credited workouts, so the recovery quest is not awarded.
  assert.equal(await page.locator('.skill-node.earned', { hasText: 'Room for Rest' }).count(), 0);
  await page.getByText('Game progress—not measured muscle size.', { exact: true }).waitFor(); // exact wording required by QA 020
  await shot('20-character');

  // Opening an exercise page alone doesn't count; ticking every item and confirming does.
  await page.goto(base + '#/exercise/goblet_squat');
  const mark = page.getByRole('button', { name: 'Mark as learned' });
  assert.ok(await mark.isDisabled());
  for (const box of await page.locator('.learn-list input').all()) await box.check();
  await mark.click();
  await page.getByText('You marked this movement as learned').waitFor();

  await page.goto(base + '#/settings');
  await page.getByRole('button', { name: 'Confirm my equipment' }).click();
  await page.getByText('You confirmed your equipment list.').waitFor();

  await page.goto(base + '#/character');
  await page.locator('.skill-node.earned', { hasText: 'First Look' }).waitFor();
  await page.locator('.skill-node.earned', { hasText: 'Pack Your Kit' }).waitFor();
  const after = await xp();
  assert.equal(after, start + 20 + 50 + 50);
  // Restart: the ledger is rebuilt from stored records and nothing is awarded twice.
  await page.reload();
  await page.getByRole('heading', { name: /Level \d+/ }).waitFor();
  assert.equal(await xp(), after);
  await noHorizontalOverflow('character');
});

test('skill tree: fresh profile all locked; a qualifying completion earns one achievement; reload keeps XP; fits 320 and 390 px (Part 2A)', async () => {
  // Separate, empty browser profile so the fresh state is real.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => {
    throw e;
  });
  const fits = async (label) => {
    const { sw, cw } = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(sw <= cw + 1, `${label}: horizontal overflow ${sw} > ${cw}`);
  };
  const xp = async () => Number((await p.getByText(/XP total/).textContent()).match(/(\d+) XP total/)[1]);
  const treeShot = async (name) => p.locator('.card', { has: p.getByRole('heading', { name: 'Skill tree' }) }).screenshot({ path: `${OUT}${name}.png`, style: '.tabbar { visibility: hidden !important; }' });
  try {
    await p.goto(base);
    await p.getByRole('button', { name: 'Skip setup' }).click();
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Skill tree' }).waitFor();
    for (const b of ['Technique', 'Consistency', 'Recovery', 'Personal Progress']) await p.getByRole('heading', { name: new RegExp(`^${b}`) }).waitFor();
    assert.equal(await p.locator('.skill-node').count(), 9);
    assert.equal(await p.locator('.skill-node.locked').count(), 9);
    const ids = await p.locator('.skill-node').evaluateAll((els) => els.map((e) => e.getAttribute('data-quest')));
    assert.equal(new Set(ids).size, 9, 'each quest exactly once');
    assert.equal(await p.getByText('To unlock').count(), 9);
    assert.equal(await p.getByText('0 of 9 achievements earned').count(), 1);
    assert.equal(await xp(), 0);
    await fits('skill tree locked 390');
    await treeShot('30-skill-tree-locked-390');

    await p.goto(base + '#/settings');
    await p.getByRole('button', { name: 'I have no equipment' }).click();
    await p.getByText('You told Repbound you have no equipment.').waitFor();
    await p.goto(base + '#/character');
    const kit = p.locator('.skill-node.earned', { hasText: 'Pack Your Kit' });
    await kit.waitFor();
    await kit.locator('.skill-state', { hasText: /Earned \w/ }).waitFor();
    await kit.getByText('Unlocked by').waitFor();
    assert.equal(await p.locator('.skill-node.earned').count(), 1);
    assert.equal(await xp(), 50);
    // Restart: same earned state, XP not duplicated.
    await p.reload();
    await p.getByRole('heading', { name: 'Skill tree' }).waitFor();
    assert.equal(await p.locator('.skill-node.earned').count(), 1);
    assert.equal(await p.getByText('1 of 9 achievements earned').count(), 1);
    assert.equal(await xp(), 50);
    await fits('skill tree earned 390');
    await treeShot('31-skill-tree-earned-390');

    await p.setViewportSize({ width: 320, height: 640 });
    await fits('skill tree earned 320');
    await treeShot('32-skill-tree-earned-320');
  } finally {
    await ctx.close();
  }
});

// Fictional backup: `days` completed workouts on consecutive past days, rotating through a fixed set of exercises.
function fictionalBackup(days, schemaVersion = 3) {
  const plan = [
    ['db_bench_press', 'chest_supported_db_row', 'goblet_squat'],
    ['standing_db_shoulder_press', 'db_romanian_deadlift', 'db_curl'],
    ['incline_db_press', 'band_row', 'standing_calf_raise', 'incline_plank'],
  ];
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString();
  const key = (t) => iso(t).slice(0, 10);
  const sessions = Array.from({ length: days }, (_, i) => {
    const t = now - (days - i) * 86_400_000;
    return {
      id: `fx-${i}`, title: 'Fixture workout', source: 'manual', status: 'completed', dateKey: key(t), timezone: 'UTC',
      createdAt: iso(t), updatedAt: iso(t + 3_600_000), startedAt: iso(t), endedAt: iso(t + 3_000_000),
      exercises: plan[i % 3].map((exerciseId, j) => ({
        id: `fx-${i}-${j}`, exerciseId, targetSets: 2, restSec: 90,
        sets: [0, 1].map((k) => ({ id: `fx-${i}-${j}-${k}`, type: 'working', convention: 'per_dumbbell', completed: true, completedAt: iso(t + 600_000), reps: 10, load: { value: 15, unit: 'lb' } })),
      })),
    };
  });
  const t0 = iso(now - (days + 1) * 86_400_000);
  return JSON.stringify({
    format: 'repbound-backup', schemaVersion, appVersion: '0.3.0-alpha.3', createdAt: iso(now),
    data: {
      profile: { id: 'profile', createdAt: t0, updatedAt: t0, onboarding: { status: 'skipped', step: 0 }, experience: 'some', goals: [], priorityGroups: [], restrictions: [] },
      settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 },
      equipment: [],
      sessions,
    },
  });
}

test('avatar and gear: early and advanced characters, tier locks, selection survives reload, older backup, themes, reduced motion, 320/390 px, supplied art layers, offline (Part 2B)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => {
    throw e;
  });
  const fits = async (label) => {
    const { sw, cw } = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(sw <= cw + 1, `${label}: horizontal overflow ${sw} > ${cw}`);
  };
  const full = (name) => p.screenshot({ path: `${OUT}${name}.png`, fullPage: true, style: '.tabbar { visibility: hidden !important; }' });
  const unlocked = () => p.locator('.cosmetic.unlocked').count();
  // Stored avatar choices (IndexedDB, not the UI). Reload only after the save committed, as in the QA 016 fix.
  const storedHidden = () =>
    p.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('repbound');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const get = db.transaction('meta', 'readonly').objectStore('meta').get('profile');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => {
              db.close();
              resolve(get.result?.avatar?.hidden ?? []);
            };
          };
        }),
    );
  const waitStored = async (expected) => {
    const until = Date.now() + 5000;
    let got;
    while (Date.now() < until) {
      got = await storedHidden();
      if (JSON.stringify(got) === JSON.stringify(expected)) return;
      await p.waitForTimeout(50);
    }
    assert.fail(`stored hidden tiers ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
  };
  // Close phone preview of the avatar card (QA 022).
  const hero = (name) => p.locator('.character-card').screenshot({ path: `${OUT}${name}.png`, style: '.tabbar { visibility: hidden !important; }' });
  // Supplied artwork (relay 025): DOM layer order and each art layer actually painted (non-empty box).
  const STACK = ['wings-back', 'circlet-back', 'mantle-back', 'hood-back', 'body', 'boots', 'mantle-collar', 'shoulders', 'emblem', 'gauntlets', 'eyes', 'mask', 'hood', 'helm', 'circlet'];
  const layers = () => p.locator('svg.avatar [data-layer]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layer')));
  const painted = () =>
    p.locator('svg.avatar [data-layer]').evaluateAll((els) =>
      els.map((e) => { const b = e.getBBox(); return { layer: e.getAttribute('data-layer'), part: e.getAttribute('data-part'), w: b.width, h: b.height, x: b.x, y: b.y, kids: e.childElementCount }; }),
    );
  const checkPainted = async (label) => {
    for (const l of await painted()) {
      assert.ok(l.kids > 0 && l.w > 0 && l.h > 0, `${label}: ${l.layer} not painted`);
      assert.ok(l.x >= 0 && l.x + l.w <= 200 && l.y >= 0 && l.y + l.h <= 240, `${label}: ${l.layer} outside the canvas ${JSON.stringify(l)}`);
    }
  };
  const importBackup = async (name, text) => {
    writeFileSync(`${OUT}${name}.json`, text);
    await p.goto(base + '#/settings');
    await p.getByTestId('import-input').setInputFiles(`${OUT}${name}.json`);
    await p.getByRole('dialog', { name: 'Replace all data with this backup?' }).getByRole('button', { name: 'Replace my data' }).click();
    await p.getByText('Backup restored.').waitFor();
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
  };
  try {
    await p.goto(base);
    await p.getByRole('button', { name: 'Skip setup' }).click();
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Gear' }).waitFor();

    // Fresh: level 1, Ash Mantle only, nine locked tiers with their unlock level.
    const avatar = p.getByRole('img', { name: /^Recruit, level 1\. Faint ember aura\. Wearing Ash Mantle\.$/ });
    await avatar.waitFor();
    assert.equal(await p.locator('.cosmetic').count(), 10);
    assert.equal(await unlocked(), 1);
    await p.locator('.cosmetic.locked[data-tier="2"]', { hasText: 'Locked · unlocks at level 2 · 500 XP to go' }).waitFor();
    await p.locator('.cosmetic.locked[data-tier="10"]', { hasText: 'Star Circlet' }).getByText('unlocks at level 50').waitFor();
    assert.equal(await p.locator('.cosmetic.locked input').count(), 0, 'locked tiers have no control');
    assert.equal(await p.getByText('Game progress—not measured muscle size.').count() >= 1, true);
    await p.getByText('No counted sets yet.', { exact: false }).waitFor();
    assert.equal(await p.locator('.effort-row[data-stage="0"]').count(), 12);
    await fits('character fresh 390');
    await full('40-character-fresh-390');
    await hero('45-avatar-level-1');

    // Selection persists across reload.
    const mantle = p.getByRole('checkbox', { name: 'Show Ash Mantle on avatar' });
    await mantle.uncheck();
    await p.getByRole('img', { name: /No gear shown\.$/ }).waitFor();
    await waitStored([1]);
    await p.reload();
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    assert.equal(await p.getByRole('checkbox', { name: 'Show Ash Mantle on avatar' }).isChecked(), false);
    assert.equal(await p.locator('svg.avatar').getAttribute('data-worn'), '');
    await p.getByRole('checkbox', { name: 'Show Ash Mantle on avatar' }).check();
    await waitStored([]);

    // Early trained character from an older (schema v3) backup: 12 workouts → level 3, tiers 1–3.
    await importBackup('early-v3', fictionalBackup(12, 3));
    await p.getByRole('img', { name: /^Recruit, level 3\. Faint ember aura\. Wearing Ash Mantle, Cinder Mask, Coal Veil\.$/ }).waitFor();
    assert.equal(await unlocked(), 3);
    // XP to go = level 5 threshold (2000) minus total XP (workouts plus the 10-session milestone quest).
    const early = Number((await p.getByText(/XP total/).textContent()).match(/(\d+) XP total/)[1]);
    assert.ok(early >= 1000 && early < 2000, `early XP ${early}`);
    await p.locator('.cosmetic.locked[data-tier="4"]', { hasText: `unlocks at level 5 · ${2000 - early} XP to go` }).waitFor();
    assert.equal(await p.locator('.effort-row[data-group="chest"]').getAttribute('data-stage'), '2'); // 8 bench/incline sessions × 2 sets = 16 pts → Ember
    await fits('character early 390');
    await full('41-character-early-390');

    // Level 8 (Scale Armor) and level 18 (Iron Gauntlets) close previews.
    await importBackup('level8-v3', fictionalBackup(35, 3));
    await p.getByRole('img', { name: /^Apprentice, level 8\. Amber aura\. Wearing .*Scale Armor\.$/ }).waitFor();
    assert.equal(await unlocked(), 5);
    await hero('46-avatar-level-8');
    await importBackup('level18-v3', fictionalBackup(85, 3));
    await p.getByRole('img', { name: /^Iron Adept, level 18\. Steel-blue aura\. Wearing .*Iron Gauntlets\.$/ }).waitFor();
    assert.equal(await unlocked(), 7);
    await hero('47-avatar-level-18');

    // Advanced: 250 workouts (25,000 workout XP plus milestone quests) → level 51+, Ascendant, all ten tiers.
    await importBackup('advanced-v3', fictionalBackup(250, 3));
    await p.getByRole('img', { name: /^Ascendant, level 5\d\. Radiant gold aura\. Wearing Ash Mantle, .*Star Circlet\.$/ }).waitFor();
    assert.equal(await unlocked(), 10);
    assert.equal(await p.locator('svg.avatar').getAttribute('data-tier'), '10');
    await hero('48-avatar-level-51');
    // All ten pieces: full 024 stack in order, crown on the helm, every layer painted within the canvas.
    assert.deepEqual(await layers(), STACK);
    assert.equal(await p.locator('svg.avatar [data-layer="circlet"]').getAttribute('data-part'), 't10-star-circlet-on-helm');
    await checkPainted('level 51 all gear');
    const eyes = await p.locator('svg.avatar .av-eyes rect').evaluateAll((els) => els.map((e) => { const b = e.getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height]; }));
    assert.deepEqual(eyes, [[89, 46, 97, 49], [103, 46, 111, 49]]);
    // Crown without the helm: the on-head variant, and the helm layer leaves the drawing.
    await p.getByRole('checkbox', { name: 'Show Sunburst Helm on avatar' }).uncheck();
    await p.locator('svg.avatar [data-layer="helm"]').waitFor({ state: 'detached' });
    assert.equal(await p.locator('svg.avatar [data-layer="circlet"]').getAttribute('data-part'), 't10-star-circlet-on-head');
    assert.deepEqual(await layers(), STACK.filter((l) => l !== 'helm'));
    await checkPainted('crown without helm');
    await hero('51-avatar-level-51-crown-no-helm');
    await p.getByRole('checkbox', { name: 'Show Sunburst Helm on avatar' }).check();
    await p.locator('svg.avatar [data-layer="helm"]').waitFor();
    await waitStored([]);
    // Hide one unlocked piece; it stays hidden after reload and in a fresh backup export.
    await p.getByRole('checkbox', { name: 'Show Cinder Mask on avatar' }).uncheck();
    await waitStored([2]);
    await p.reload();
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    assert.equal(await p.getByRole('checkbox', { name: 'Show Cinder Mask on avatar' }).isChecked(), false);
    assert.doesNotMatch(await p.locator('svg.avatar').getAttribute('aria-label'), /Cinder Mask/);
    assert.match(await p.locator('svg.avatar').getAttribute('aria-label'), /Star Circlet/);
    // Hidden-gear check: hide the wings too; both layers leave the drawing, the rest stays.
    await p.getByRole('checkbox', { name: 'Show Steel Wings on avatar' }).uncheck();
    await p.locator('svg.avatar [data-layer="wings-back"]').waitFor({ state: 'detached' });
    assert.equal(await p.locator('svg.avatar [data-layer="mask"]').count(), 0);
    assert.equal(await p.locator('svg.avatar [data-layer="circlet"]').count(), 1);
    await hero('49-avatar-level-51-mask-wings-hidden');
    await p.getByRole('checkbox', { name: 'Show Steel Wings on avatar' }).check();
    assert.ok(Number(await p.locator('.effort-row[data-group="chest"]').getAttribute('data-stage')) >= 4);
    await p.getByText('How this is calculated').click();
    await p.getByText('Weight, reps and volume don\'t change points: a set is a set.').waitFor();
    await fits('character advanced 390');
    await full('42-character-advanced-390');

    // Light theme at 390 and 320 px.
    await p.goto(base + '#/settings');
    await p.getByRole('radio', { name: 'Light' }).click();
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    await fits('character advanced light 390');
    await full('43-character-advanced-light-390');
    await hero('52-avatar-light-390');
    await p.setViewportSize({ width: 320, height: 640 });
    await fits('character advanced light 320');
    await full('44-character-advanced-light-320');
    await hero('50-avatar-light-320');
    await checkPainted('light 320');
    await p.setViewportSize({ width: 390, height: 844 });

    // Reduced motion (app setting): the aura doesn't animate.
    const anim = () => p.locator('svg.avatar .av-aura').evaluate((el) => getComputedStyle(el).animationName);
    assert.equal(await anim(), 'aura-pulse');
    await p.goto(base + '#/settings');
    await p.getByRole('checkbox', { name: 'Reduce motion' }).check();
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    assert.equal(await anim(), 'none');
    // OS-level reduced motion as well (app setting back off).
    await p.goto(base + '#/settings');
    await p.getByRole('checkbox', { name: 'Reduce motion' }).uncheck();
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(base + '#/character');
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    assert.equal(await anim(), 'none');
    await p.emulateMedia({ reducedMotion: 'no-preference' });

    // Offline: the art is inlined in the bundle, so the full avatar renders from the service-worker cache.
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'page controlled by service worker');
    await ctx.setOffline(true);
    await p.reload();
    await p.getByRole('heading', { name: 'Gear' }).waitFor();
    assert.deepEqual(await layers(), STACK.filter((l) => l !== 'mask'), 'offline: everything except the hidden Cinder Mask');
    await checkPainted('offline');
    await ctx.setOffline(false);
  } finally {
    await ctx.close();
  }
});

// Fictional dashboard backup (schema v4, i.e. written by the previous app version): workouts over ~9 weeks,
// including an ended-early and a stopped session, one-arm rows per side, a weekly target, and no measurements.
function dashboardBackup() {
  const now = new Date();
  const local = (daysAgo, h = 12) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h);
    const p = (x) => String(x).padStart(2, '0');
    return { key: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, iso: d.toISOString(), end: new Date(d.getTime() + 2_700_000).toISOString() };
  };
  let n = 0;
  const set = (o) => ({ id: `dx-${n++}`, type: 'working', convention: 'per_dumbbell', completed: true, rir: '2-3', ...o });
  const session = (daysAgo, status, exercises) => {
    const t = local(daysAgo);
    return { id: `dash-${daysAgo}-${status}`, title: status === 'abandoned' ? 'Stopped workout' : 'Fixture workout', source: 'manual', status, dateKey: t.key, timezone: 'UTC', createdAt: t.iso, updatedAt: t.end, startedAt: t.iso, endedAt: t.end, exercises };
  };
  const bench = (load, reps) => ({ id: `de-${n++}`, exerciseId: 'db_bench_press', targetSets: 2, restSec: 90, sets: [set({ load: { value: load, unit: 'lb' }, reps }), set({ load: { value: load, unit: 'lb' }, reps })] });
  const row = (l, r) => ({ id: `de-${n++}`, exerciseId: 'single_arm_db_row', targetSets: 1, restSec: 60, sets: [set({ side: 'left', load: { value: 20, unit: 'lb' }, reps: l }), set({ side: 'right', load: { value: 20, unit: 'lb' }, reps: r })] });
  const sessions = [
    session(120, 'completed', [bench(12, 10)]),
    session(60, 'completed', [bench(15, 10)]),
    session(45, 'completed', [bench(15, 12), row(8, 9)]),
    session(30, 'completed', [bench(20, 8)]),
    session(16, 'partial', [bench(20, 9), row(10, 12)]),
    session(9, 'abandoned', [bench(40, 10)]),
    session(8, 'completed', [bench(20, 10)]),
    session(2, 'completed', [bench(20, 10)]),
  ];
  const t0 = local(70).iso;
  return JSON.stringify({
    format: 'repbound-backup', schemaVersion: 4, appVersion: '0.3.0-alpha.3', createdAt: now.toISOString(),
    data: {
      profile: { id: 'profile', createdAt: t0, updatedAt: t0, onboarding: { status: 'skipped', step: 0 }, experience: 'new', goals: [], priorityGroups: [], restrictions: [], weeklyTarget: { min: 2, max: 3 }, weeklyTargetHistory: [{ fromDateKey: local(70).key, target: { min: 2, max: 3 } }] },
      settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: false, defaultRestSec: 90 },
      equipment: [],
      sessions,
    },
  });
}

test('progress dashboard: empty states, records with dates/units/sources, consistency ranges, optional body metrics (add, validate, correct, remove), reload, offline, backup round-trip, XP unchanged, themes, 320/390 px', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const offOrigin = [];
  p.on('request', (r) => {
    if (/^(https?|wss?):/i.test(r.url()) && !r.url().startsWith(new URL(base).origin)) offOrigin.push(r.url());
  });
  p.on('pageerror', (e) => {
    throw e;
  });
  const fits = async (label) => {
    const { sw, cw } = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(sw <= cw + 1, `${label}: horizontal overflow ${sw} > ${cw}`);
  };
  const full = (name) => p.screenshot({ path: `${OUT}${name}.png`, fullPage: true, style: '.tabbar { visibility: hidden !important; }' });
  const stored = () =>
    p.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('repbound');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const get = db.transaction('meta', 'readonly').objectStore('meta').get('measurements');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => {
              db.close();
              resolve((get.result?.entries ?? []).map((m) => `${m.kind}:${m.value}${m.unit}:${m.method}${m.note ? ':' + m.note : ''}`).sort());
            };
          };
        }),
    );
  const waitStored = async (expected) => {
    const until = Date.now() + 5000;
    let got;
    while (Date.now() < until) {
      got = await stored();
      if (JSON.stringify(got) === JSON.stringify([...expected].sort())) return;
      await p.waitForTimeout(50);
    }
    assert.fail(`stored measurements ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
  };
  const progress = async () => {
    await p.goto(base + '#/progress');
    await p.getByRole('heading', { name: 'Training consistency' }).waitFor();
  };
  const xp = async () => {
    await p.goto(base + '#/character');
    return Number((await p.getByText(/XP total/).textContent()).match(/(\d+) XP total/)[1]);
  };
  const importText = async (name, text) => {
    writeFileSync(`${OUT}${name}.json`, text);
    await p.goto(base + '#/settings');
    await p.getByTestId('import-input').setInputFiles(`${OUT}${name}.json`);
    const dlg = p.getByRole('dialog', { name: 'Replace all data with this backup?' });
    await dlg.getByRole('button', { name: 'Replace my data' }).waitFor();
    const preview = await dlg.textContent();
    await dlg.getByRole('button', { name: 'Replace my data' }).click();
    await p.getByText('Backup restored.').waitFor();
    return preview;
  };
  const metric = (kind) => p.getByTestId(`metric-${kind}`);
  const sheet = (name) => p.getByRole('dialog', { name });
  try {
    await p.goto(base);
    await p.getByRole('button', { name: 'Skip setup' }).click();

    // Empty: every section explains itself; no pressure to log.
    await progress();
    await p.getByText('0 training days in the last 12 weeks').waitFor();
    await p.getByText('No records yet.').waitFor();
    await p.getByText('No measurements yet.').waitFor();
    await p.getByText('No finished workouts yet').waitFor();
    await p.getByText('Nothing here changes your coach, XP, quests or avatar, and there are no reminders.').waitFor();
    await fits('empty 390');
    await full('53-progress-empty');

    // Older (v4) backup with workouts and no measurements.
    const preview = await importText('dashboard-v4', dashboardBackup());
    assert.match(preview, /8 workouts/);
    const xpBefore = await xp();
    await progress();
    // Consistency: 12 weeks; stopped session not counted; target from history shown per week.
    const cons = p.getByTestId('consistency');
    await cons.getByText(/^6 training days in the last 12 weeks/).waitFor();
    assert.match(await cons.getByRole('img').getAttribute('aria-label'), /6 training days in total/);
    await cons.getByText('Week by week').click();
    await cons.getByText(/target 2–3 a week/).first().waitFor();
    await cons.getByText(/1 ended early/).waitFor();
    await p.getByRole('radio', { name: '4 weeks' }).click();
    await cons.getByText(/^3 training days in the last 4 weeks/).waitFor();
    await p.getByRole('radio', { name: '26 weeks' }).click();
    await cons.getByText(/^7 training days in the last 26 weeks/).waitFor();
    await p.getByRole('radio', { name: '12 weeks' }).click();

    // Records: heaviest bench 20 lb, first reached × 8 (the 40 lb set was in a stopped workout); best reps at 20 lb is 10. Sides separate, source links.
    const rec = p.getByTestId('records');
    const benchRow = rec.locator('li', { has: p.getByText('Dumbbell bench press', { exact: true }) }).first();
    await benchRow.locator('summary').getByText('Heaviest: 20 lb per dumbbell × 8').waitFor();
    await benchRow.locator('summary').click();
    await benchRow.getByText('Most reps at 20 lb per dumbbell: 10').waitFor();
    await benchRow.getByText('Most reps at 15 lb per dumbbell: 12').waitFor();
    await benchRow.getByText('Most reps at 12 lb per dumbbell: 10').waitFor();
    // Heaviest per rep range (spec §9): 20 × 8 was first, the later 20 × 10 tie does not move it.
    await benchRow.getByText('By rep range').waitFor();
    const band = benchRow.locator('.record-rows li', { hasText: 'Heaviest at 8–12 reps (exercise range): 20 lb per dumbbell × 8' });
    await band.waitFor();
    assert.match(await band.locator('a').getAttribute('href'), /#\/progress\/session\/dash-30-completed$/);
    assert.equal(await rec.getByText(/40 lb/).count(), 0, 'stopped workout never counts');
    await rec.getByText('Single-arm supported dumbbell row (left)').waitFor();
    await rec.getByText('Single-arm supported dumbbell row (right)').waitFor();
    await full('54-progress-records');
    // Source session link opens that workout; back keeps history access.
    assert.match(await benchRow.locator('.record-rows li', { hasText: 'Heaviest: ' }).locator('a').getAttribute('href'), /#\/progress\/session\/dash-30-completed$/);
    const src = benchRow.locator('.record-rows li', { hasText: 'Most reps at 20 lb' }).locator('a');
    assert.match(await src.getAttribute('href'), /#\/progress\/session\/dash-8-completed$/, '20 × 10 first done 8 days ago');
    await src.click();
    await p.getByRole('heading', { name: 'Fixture workout' }).waitFor();
    await p.getByRole('button', { name: 'Back' }).click();
    await p.getByRole('heading', { name: 'History' }).waitFor();
    assert.equal(await p.locator('.history-item').count(), 8, 'history keeps every finished or stopped workout');

    // Body metrics: invalid entry is refused and nothing is stored.
    await metric('body_weight').getByRole('button', { name: 'Add body weight' }).click();
    let dlg = sheet('Add body weight');
    await dlg.getByLabel('Body weight value').fill('1800');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await dlg.getByRole('alert').getByText('Enter a value between 40 and 1000 lb.').waitFor();
    await dlg.getByLabel('Date measured').fill('2999-01-01');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await dlg.getByText("The date can't be in the future.").waitFor();
    await dlg.getByRole('button', { name: 'Close' }).click();
    await waitStored([]);
    // Valid entries: weight in lb and in kg, BIA body fat with a note, DEXA lean mass.
    const today = await p.evaluate(() => { const d = new Date(); const q = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}`; });
    const daysAgo = async (n) => p.evaluate((n) => { const d = new Date(); d.setDate(d.getDate() - n); const q = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}`; }, n);
    const add = async (kind, label, value, opts = {}) => {
      await metric(kind).getByRole('button', { name: `Add ${label}` }).click();
      const d = sheet(`Add ${label}`);
      await d.getByLabel(`${label[0].toUpperCase()}${label.slice(1)} value`).fill(String(value));
      if (opts.unit) await d.getByRole('radio', { name: opts.unit }).click();
      if (opts.date) await d.getByLabel('Date measured').fill(opts.date);
      if (opts.method) await d.getByLabel('How it was measured').selectOption({ label: opts.method });
      if (opts.note) await d.getByLabel('Note').fill(opts.note);
      await d.getByRole('button', { name: 'Save' }).click();
      await d.waitFor({ state: 'hidden' });
    };
    assert.equal(await metric('body_weight').getByLabel('How it was measured').count(), 0);
    await add('body_weight', 'body weight', 181.2, { date: await daysAgo(20) });
    await add('body_weight', 'body weight', 82, { unit: 'kg', date: await daysAgo(6) });
    await add('body_weight', 'body weight', 180.4);
    await add('body_fat', 'estimated body fat', 21.5, { method: 'Smart scale (BIA)', note: 'morning' });
    await add('lean_mass', 'estimated lean mass', 140, { method: 'DEXA scan' });
    await waitStored(['body_weight:181.2lb:scale', 'body_weight:82kg:scale', 'body_weight:180.4lb:scale', 'body_fat:21.5%:smart_scale_bia:morning', 'lean_mass:140lb:dexa']);
    // Raw entries list: value as entered, date, method, source, note; chart has a text summary.
    const bw = metric('body_weight');
    assert.equal(await bw.getByRole('list', { name: 'Body weight entries' }).getByRole('listitem').count(), 3);
    await bw.locator('.entries').getByText('82 kg', { exact: true }).waitFor();
    assert.match(await bw.getByRole('img').getAttribute('aria-label'), /^Body weight, 3 entries in the last 12 weeks, .* First 181\.2 lb, latest 180\.4 lb, lowest 180\.4 lb, highest 181\.2 lb\.$/);
    await metric('body_fat').getByText(/Smart scale \(BIA\) · entered by you · morning/).waitFor();
    await metric('lean_mass').getByText('Lean (fat-free) mass includes water, bone and organs. It is not a measurement of muscle.').waitFor();
    // Correct an entry, then remove another.
    await bw.getByRole('button', { name: /^Edit body weight 180\.4 lb/ }).click();
    dlg = sheet('Edit body weight');
    await dlg.getByLabel('Body weight value').fill('180.6');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await dlg.waitFor({ state: 'hidden' });
    await bw.getByRole('button', { name: /^Edit body weight 82 kg/ }).click();
    dlg = sheet('Edit body weight');
    await dlg.getByRole('button', { name: 'Remove this entry' }).click();
    await dlg.getByRole('button', { name: 'Remove' }).click();
    await dlg.waitFor({ state: 'hidden' });
    const expected = ['body_weight:181.2lb:scale', 'body_weight:180.6lb:scale', 'body_fat:21.5%:smart_scale_bia:morning', 'lean_mass:140lb:dexa'];
    await waitStored(expected);
    assert.equal(await bw.getByRole('listitem').count(), 2);
    // Within 4 weeks both remaining weigh-ins (today and 20 days ago) stay listed.
    await p.getByRole('radio', { name: '4 weeks' }).click();
    assert.equal(await bw.getByRole('listitem').count(), 2);
    await p.getByRole('radio', { name: '12 weeks' }).click();
    await fits('populated 390 dark');
    await full('55-progress-populated-dark');
    await p.locator('[data-testid="metric-body_weight"]').screenshot({ path: `${OUT}56-progress-weight-chart.png` });

    // Measurements never change XP.
    assert.equal(await xp(), xpBefore, 'XP unchanged by measurements');

    // Reload keeps everything; offline reload from the service worker too.
    await progress();
    await p.reload();
    await metric('body_weight').locator('.entries').getByText('180.6 lb', { exact: true }).waitFor();
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'controlled by the service worker');
    await ctx.setOffline(true);
    await p.reload();
    await metric('lean_mass').locator('.entries').getByText('140 lb', { exact: true }).waitFor();
    await p.getByTestId('records').getByText('Dumbbell bench press', { exact: true }).waitFor();
    await ctx.setOffline(false);

    // Backup round-trip: export carries schema 5 and the measurements; an older backup replaces them (none);
    // re-importing the export restores them exactly.
    await p.goto(base + '#/settings');
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export backup' }).click()]);
    const exportedV5 = readFileSync(await download.path(), 'utf8');
    const j = JSON.parse(exportedV5);
    assert.equal(j.schemaVersion, 6);
    assert.equal(j.data.measurements.length, 4);
    await importText('dashboard-v4-again', dashboardBackup());
    await waitStored([]);
    await progress();
    await p.getByText('No measurements yet.').waitFor();
    const pv = await importText('dashboard-v5', exportedV5);
    assert.match(pv, /4 body measurements/);
    await waitStored(expected);
    await progress();
    await metric('body_fat').locator('.entries').getByText('21.5%', { exact: true }).waitFor();

    // Light theme and narrow screens.
    for (const [w, h] of [[320, 640], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      await fits(`populated ${w} dark`);
    }
    await p.goto(base + '#/settings');
    await p.getByRole('radio', { name: 'Light' }).click();
    await progress();
    await p.getByTestId('records').locator('summary').first().click();
    for (const [w, h] of [[320, 640], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      await fits(`populated ${w} light`);
      await full(`${w === 320 ? '57' : '58'}-progress-light-${w}`);
    }
    await p.setViewportSize({ width: 320, height: 640 });
    await metric('body_weight').getByRole('button', { name: 'Add body weight' }).click();
    await fits('sheet 320 light');
    await p.screenshot({ path: `${OUT}59-progress-add-weight-320.png` });
    assert.deepEqual(offOrigin, []);
  } finally {
    await ctx.close();
  }
});

test('accessibility probe: names, contrast, targets, focus, lang, overflow; 320/390/430 px, light/dark, every tab (Q21, Phase 4)', async () => {
  const report = [];
  const tabs = ['Today', 'Train', 'Progress', 'Character', 'Settings'];
  for (const theme of ['Dark', 'Light']) {
    await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('radio', { name: theme }).click();
    for (const [width, height] of [[320, 640], [390, 844], [430, 932]]) {
      await page.setViewportSize({ width, height });
      for (const tab of tabs) {
        await page.getByRole('navigation').getByRole('link', { name: tab, exact: true }).click();
        await page.waitForTimeout(150);
        await noHorizontalOverflow(`${tab} ${width} ${theme}`);
        const p = await page.evaluate(pageProbe);
        const unnamed = await unnamedControls(page);
        const focus = width === 390 ? await focusIndicators(page) : { count: null, missing: [] };
        report.push({ theme, width, tab, ...p, unnamed, focus });
      }
    }
  }
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  writeFileSync(`${OUT}a11y-report.json`, JSON.stringify(report, null, 2));
  for (const r of report) {
    const at = `${r.theme} ${r.width}px ${r.tab}`;
    assert.equal(r.lang, 'en', `${at}: html lang`);
    assert.equal(r.h1, 1, `${at}: one h1`);
    assert.deepEqual(r.unnamed, [], `${at}: controls without an accessible name`);
    assert.deepEqual(r.contrast, [], `${at}: text below WCAG AA contrast`);
    assert.deepEqual(r.targets, [], `${at}: targets below 24×24 px (WCAG 2.5.8)`);
    assert.deepEqual(r.structure, [], `${at}: invalid ARIA table/list structure (F-07)`);
    assert.deepEqual(r.small44, [], `${at}: targets below 44×44 CSS px (relay 034 goal; exceptions in docs/QA-AUDIT.md)`);
    assert.deepEqual(r.focus.missing, [], `${at}: focus without a visible indicator`);
    if (r.focus.count !== null) assert.ok(r.focus.count > 3, `${at}: keyboard focus reached controls`);
  }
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

test('delete all data: disabled until DELETE is typed; backup offered inside the confirmation (F-12, §10)', async () => {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  const sheet = page.getByRole('dialog', { name: 'Delete everything?' });
  const del = sheet.getByRole('button', { name: 'Delete everything' });
  assert.equal(await del.isDisabled(), true, 'disabled before typing');
  await sheet.getByText("The delete button turns on once you've typed DELETE.").waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Export backup first' }).click()]);
  assert.equal(JSON.parse(readFileSync(await download.path(), 'utf8')).format, 'repbound-backup');
  await sheet.getByText('Backup downloaded.').waitFor();
  await sheet.getByLabel('Type DELETE to confirm').fill('delet');
  assert.equal(await del.isDisabled(), true);
  await sheet.getByLabel('Type DELETE to confirm').fill('delete');
  assert.equal(await del.isDisabled(), false, 'enabled once typed (case-insensitive)');
  await sheet.getByRole('button', { name: 'Cancel' }).click(); // nothing deleted: later tests keep their data
  await page.getByRole('button', { name: 'Delete all data…' }).waitFor();
});

test('no request ever leaves the local origin (Q22)', () => {
  const origin = new URL(base).origin;
  // Network requests only (http, https, ws, wss); blob:, data: and browser-internal schemes aren't network traffic.
  const external = requests.filter((u) => /^(https?|wss?):/i.test(u) && !u.startsWith(origin));
  assert.deepEqual(external, []);
});
