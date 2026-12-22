// Relay 045: imports, storage failures and dialogs, in isolated browser contexts with fictional data only.
// Failures are injected into the page's own IndexedDB calls. Nothing fills a disk and no real data is used.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
import { waitUntil } from './wait.mjs';

const OUT = fileURLToPath(new URL('../../test-results/', import.meta.url));
mkdirSync(OUT, { recursive: true });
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

const at = '2026-03-02T12:00:00.000Z';
const curlSets = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, type: 'working', convention: 'per_dumbbell', completed: true, completedAt: at, load: { value: 12, unit: 'lb' }, reps: 10, rir: '2-3' }));
const workout = (id, title, over = {}) => ({
  id, title, source: 'manual', status: 'completed', dateKey: '2026-03-02', timezone: 'UTC', createdAt: at, updatedAt: at, startedAt: at, endedAt: at, restTimer: null,
  exercises: [{ id: `${id}-e`, exerciseId: 'db_curl', targetSets: 2, targetRepsMin: 8, targetRepsMax: 12, restSec: 60, sets: curlSets(2) }],
  ...over,
});
const backup = (sessions) => ({
  format: 'repbound-backup', schemaVersion: 6, appVersion: '0.3.0-alpha.4', libraryVersion: 1, createdAt: at,
  data: {
    profile: { id: 'profile', createdAt: at, updatedAt: at, onboarding: { status: 'complete', step: 5 }, experience: 'new', goals: [], priorityGroups: [], restrictions: [], weeklyTarget: { min: 2, max: 3 } },
    settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: true, defaultRestSec: 90 },
    equipment: [{ id: 'eq', name: 'Test kit', location: 'home', active: true, createdAt: at, updatedAt: at, items: [{ id: 'd', kind: 'dumbbell_fixed', unit: 'lb', weights: [10, 12, 15] }] }],
    sessions, measurements: [],
  },
});

const stored = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('repbound'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const out = {};
    for (const s of ['meta', 'equipment', 'sessions']) out[s] = await new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return out;
  });
/**
 * Makes the page's IndexedDB writes fail. 'throw': the call throws at once. 'quota' / 'generic': the browser accepts
 * the write, then the whole transaction aborts with that error, as a full disk does.
 */
const failWrites = (page, mode, after = 0, only) =>
  page.evaluate(([mode, after, only]) => {
    const P = IDBObjectStore.prototype;
    window.__put ??= P.put;
    window.__delete ??= P.delete;
    window.__clear ??= P.clear;
    let n = 0;
    const wrap = (orig) => function (...a) {
      if (only && this.name !== only) return orig.apply(this, a); // fail one object store only
      if (n++ < after) return orig.apply(this, a);
      const err = mode === 'quota' ? new DOMException('The quota has been exceeded.', 'QuotaExceededError') : new DOMException('Injected failure', 'UnknownError');
      if (mode === 'throw') throw err;
      const tx = this.transaction;
      const req = orig.apply(this, a);
      Object.defineProperty(tx, 'error', { get: () => err, configurable: true });
      req.addEventListener('success', () => { try { tx.abort(); } catch { /* already aborted */ } });
      return req;
    };
    P.put = wrap(window.__put);
    P.delete = wrap(window.__delete);
  }, [mode, after, only]);
/** Runs in the page: true when session `id` is no longer in IndexedDB. */
const sessionAbsent = async (id) => {
  const db = await new Promise((r) => { const q = indexedDB.open('repbound'); q.onsuccess = () => r(q.result); });
  const ids = await new Promise((r) => { const q = db.transaction('sessions').objectStore('sessions').getAllKeys(); q.onsuccess = () => r(q.result); });
  db.close();
  return !ids.includes(id);
};
const restoreWrites = (page) => page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; IDBObjectStore.prototype.delete = window.__delete; });
const tab = (page, name) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click(); // "Train workout in progress" during a workout
const importFile = async (page, json) => {
  await tab(page, 'Settings');
  await page.getByTestId('import-input').setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(typeof json === 'string' ? json : JSON.stringify(json)) });
};
const restoreDialog = (page) => page.getByRole('dialog', { name: 'Replace all data with this backup?' });
/** Fresh isolated install holding `sessions`. */
async function freshApp(sessions = [workout('old', 'Original workout')]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await importFile(page, backup(sessions));
  await restoreDialog(page).getByRole('button', { name: 'Replace my data' }).click();
  await page.getByText('Backup restored.').waitFor();
  return { context, page, errors };
}

test('import: each malformed field is refused before replacement and stored data is byte-for-byte unchanged (Q18)', async () => {
  const { context, page, errors } = await freshApp();
  const before = await stored(page);
  const s = (j) => j.data.sessions[0];
  for (const [reason, mut] of [
    ['restTimer invalid', (j) => { s(j).restTimer = { endsAt: 'soon', durationSec: 60 }; }],
    ['side invalid', (j) => { s(j).exercises[0].sets[0].side = 'middle'; }],
    ['convention invalid', (j) => { delete s(j).exercises[0].sets[0].convention; }],
    ['kind unknown', (j) => { j.data.equipment[0].items[0].kind = 'mystery'; }],
    ['endedAt invalid', (j) => { s(j).endedAt = 'not a date'; }],
    ['has non-numeric reps', (j) => { s(j).exercises[0].sets[0].reps = 1e308; }],
  ]) {
    const j = backup([workout('new', 'Replacement')]);
    mut(j);
    await importFile(page, j);
    const alert = page.getByRole('alert').filter({ hasText: 'Import failed. Nothing was changed.' });
    await alert.getByText(reason).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Replace my data' }).count(), 0, `${reason}: no replace offered`);
    assert.deepEqual(await stored(page), before, `${reason}: storage unchanged`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('restore: a write that fails part-way rolls back completely, for immediate, quota and generic failures', async () => {
  const { context, page, errors } = await freshApp();
  const before = await stored(page);
  for (const mode of ['throw', 'quota', 'generic']) {
    await failWrites(page, mode, 2); // the clears and two writes are accepted first
    await importFile(page, backup([workout('new', 'Replacement')]));
    await restoreDialog(page).getByRole('button', { name: 'Replace my data' }).click();
    await page.getByRole('alert').filter({ hasText: 'Restore failed. Your existing data was not changed.' }).waitFor();
    assert.equal(await page.getByText('Backup restored.').count(), 0, `${mode}: no false confirmation`);
    await restoreWrites(page);
    assert.deepEqual(await stored(page), before, `${mode}: rolled back`);
    await page.reload();
    await tab(page, 'Progress');
    await page.getByRole('link', { name: /Original workout/ }).waitFor();
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('unknown historical exercise: imported, shown as recorded in history and in an open workout, never guessed at', async () => {
  const past = workout('past', 'Old movement day');
  past.exercises[0].exerciseId = 'retired_movement';
  const live = workout('live', 'Open workout', { status: 'in_progress', endedAt: undefined, mode: 'guided' });
  live.exercises[0] = { ...live.exercises[0], exerciseId: 'retired_movement', sets: curlSets(2).map((x, i) => (i ? { ...x, completed: false } : x)) };
  const { context, page, errors } = await freshApp([past, live]);
  await tab(page, 'Train');
  await page.getByText("This version of Repbound doesn't know this movement").waitFor(); // guided
  await page.getByText('12 lb × 10', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Finish workout' }).waitFor();
  await page.getByRole('radio', { name: 'List' }).click();
  await page.getByText("This version of Repbound doesn't know this movement").waitFor(); // list
  for (const name of ['Character', 'Today', 'Progress']) await tab(page, name);
  await page.getByRole('link', { name: /Old movement day/ }).click();
  await page.getByRole('heading', { name: 'retired_movement' }).waitFor();
  await page.getByText('12 lb × 10, 12 lb × 10').waitFor();
  assert.deepEqual((await stored(page)).sessions.find((x) => x.id === 'past'), past, 'record unchanged');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---------------------------------------------------------------- failed saves

const curlCard = (page) => page.getByRole('region', { name: 'Standing supinated dumbbell curl' });
const liveWorkout = () => workout('live', 'Open workout', { status: 'in_progress', endedAt: undefined, mode: 'list', exercises: [{ id: 'live-e', exerciseId: 'db_curl', targetSets: 2, targetRepsMin: 8, targetRepsMax: 12, restSec: 60, sets: curlSets(2).map((x) => ({ ...x, completed: false, completedAt: undefined, rir: undefined })) }] });
const liveSets = async (page) => (await stored(page)).sessions.find((s) => s.id === 'live').exercises[0].sets;

for (const [mode, copy] of [['quota', /^Not saved: storage is full\./], ['generic', /^Not saved: your last change couldn't be stored/]]) {
  test(`failed save (${mode}): announced, never confirmed, stored records intact, exported, then retried exactly once`, async () => {
    const { context, page, errors } = await freshApp([workout('old', 'Original workout'), liveWorkout()]);
    await tab(page, 'Train');
    const before = await stored(page);
    await failWrites(page, mode);
    await curlCard(page).getByRole('button', { name: 'Complete set 1' }).click();
    const alert = page.getByRole('alert').filter({ hasText: 'Not saved' });
    await alert.getByText(copy).waitFor();
    assert.equal(await page.getByText('Saved. Your last change').count(), 0, 'no false confirmation');
    assert.deepEqual(await stored(page), before, 'storage still holds the previous version');

    // A failed retry stays honest and is announced again (the message node is replaced).
    const node = await alert.locator('span').first().elementHandle();
    await alert.getByRole('button', { name: 'Try again' }).click();
    await page.waitForFunction((n) => !n.isConnected, node);
    await alert.getByText(copy).waitFor();
    assert.deepEqual(await stored(page), before);

    // The export holds what is on screen: every stored record plus the change that couldn't be stored.
    await tab(page, 'Settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
    const { readFileSync } = await import('node:fs');
    const exported = JSON.parse(readFileSync(await dl.path(), 'utf8')).data.sessions;
    assert.deepEqual(exported.find((s) => s.id === 'old'), before.sessions.find((s) => s.id === 'old'));
    assert.equal(exported.find((s) => s.id === 'live').exercises[0].sets[0].completed, true);

    await restoreWrites(page);
    await alert.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('status').filter({ hasText: 'Saved. Your last change is stored on this device.' }).waitFor();
    assert.equal(await alert.count(), 0);
    const after = await stored(page);
    assert.equal(after.sessions.length, before.sessions.length, 'no duplicate record');
    assert.deepEqual((await liveSets(page)).map((x) => x.completed), [true, false], 'one persisted change');
    assert.deepEqual(after.sessions.find((s) => s.id === 'old'), before.sessions.find((s) => s.id === 'old'));
    await page.reload();
    await tab(page, 'Train');
    await curlCard(page).getByRole('button', { name: /Set 1 done/ }).waitFor();
    assert.deepEqual(errors, [], 'no unhandled errors');
    await context.close();
  });
}

test('failed save, then reload without retrying: the previous records load intact', async () => {
  const { context, page } = await freshApp([workout('old', 'Original workout'), liveWorkout()]);
  await tab(page, 'Train');
  const before = await stored(page);
  await failWrites(page, 'quota');
  await curlCard(page).getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByRole('alert').filter({ hasText: 'Not saved' }).waitFor();
  await page.reload();
  await tab(page, 'Train');
  await curlCard(page).getByRole('button', { name: 'Complete set 1' }).waitFor();
  assert.deepEqual(await stored(page), before);
  await context.close();
});

test('failed save, then a later save of the same workout succeeds: nothing is lost and no old version comes back', async () => {
  const { context, page } = await freshApp([liveWorkout()]);
  await tab(page, 'Train');
  await failWrites(page, 'generic');
  await curlCard(page).getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByRole('alert').filter({ hasText: 'Not saved' }).waitFor();
  await restoreWrites(page);
  await curlCard(page).getByRole('button', { name: 'Complete set 2' }).click();
  await page.getByRole('alert').filter({ hasText: 'Not saved' }).waitFor({ state: 'detached' });
  assert.deepEqual((await liveSets(page)).map((x) => x.completed), [true, true]);
  await context.close();
});

test('delete all: a failure is announced inside the open sheet and nothing is deleted', async () => {
  const { context, page, errors } = await freshApp();
  const before = await stored(page);
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  const sheet = page.getByRole('dialog', { name: 'Delete everything?' });
  await sheet.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.evaluate(() => {
    window.__clear = IDBObjectStore.prototype.clear;
    let n = 0;
    IDBObjectStore.prototype.clear = function () { if (n++ === 2) throw new DOMException('Injected failure', 'UnknownError'); return window.__clear.call(this); };
  });
  await sheet.getByRole('button', { name: 'Delete everything' }).click();
  await sheet.getByRole('alert').filter({ hasText: 'Delete failed. Nothing was deleted.' }).waitFor();
  assert.deepEqual(await stored(page), before);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---------------------------------------------------------------- dialogs and announcements

const active = (page) => page.evaluate(() => { const a = document.activeElement; return a?.getAttribute('aria-label') || a?.textContent?.trim() || a?.tagName; });
const inDialog = (page) => page.evaluate(() => !!document.activeElement?.closest('dialog[open]'));

test('dialogs by keyboard: focus moves in, Tab and Shift+Tab wrap, Escape dismisses and returns focus (Q21)', async () => {
  const { context, page, errors } = await freshApp([workout('old', 'Original workout')]);
  const cases = [
    ['Settings', () => page.getByRole('button', { name: 'Delete all data…' }), 'Delete everything?'],
    ['Train', () => page.getByRole('button', { name: 'Add exercise' }), 'Add exercise'],
    ['Progress', () => page.getByRole('button', { name: /Add body weight/i }), /body weight/i],
  ];
  for (const [where, opener, name] of cases) {
    await tab(page, where);
    await opener().focus();
    const label = await active(page);
    await page.keyboard.press('Enter');
    const dlg = page.getByRole('dialog', { name });
    await dlg.waitFor();
    assert.equal(await inDialog(page), true, `${where}: focus moved in`);
    // Close is the first control; Shift+Tab goes to the last and Tab comes back.
    await dlg.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('Shift+Tab');
    assert.equal(await inDialog(page), true, `${where}: Shift+Tab stays inside`);
    assert.notEqual(await active(page), 'Close', `${where}: Shift+Tab reached the last control`);
    await page.keyboard.press('Tab');
    assert.equal(await active(page), 'Close', `${where}: Tab wraps to the first control`);
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await inDialog(page), true, `${where}: Tab ${i} stays inside`);
    }
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });
    assert.equal(await active(page), label, `${where}: focus back on the opener`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('dialogs: focus is kept when content is swapped, and lands on the screen title when the opener is gone', async () => {
  const { context, page } = await freshApp([liveWorkout()]);
  await tab(page, 'Progress');
  await page.getByRole('button', { name: /Add body weight/i }).click();
  const add = page.getByRole('dialog', { name: /body weight/i });
  await add.getByLabel('Body weight value').fill('150');
  await add.getByRole('button', { name: 'Save' }).click();
  await add.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /^Edit .*150/ }).first().focus();
  await page.keyboard.press('Enter');
  const edit = page.getByRole('dialog', { name: /edit body weight/i });
  await edit.getByRole('button', { name: 'Remove this entry' }).focus();
  await page.keyboard.press('Enter');
  await edit.getByRole('button', { name: 'Remove', exact: true }).waitFor();
  assert.equal(await inDialog(page), true, 'focus kept inside after the content changed');
  await edit.getByRole('button', { name: 'Remove', exact: true }).focus();
  await page.keyboard.press('Enter');
  await edit.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.id === 'screen-title');
  await context.close();
});

test('rest timer: the end is announced once and the countdown is never announced (Q21)', async () => {
  const { context, page } = await freshApp([liveWorkout()]);
  await tab(page, 'Train');
  await page.evaluate(() => {
    window.__said = [];
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        const live = el?.closest('[role=status], [role=alert], [aria-live=polite], [aria-live=assertive]');
        const text = live?.textContent?.trim();
        if (text) window.__said.push(text);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await curlCard(page).getByRole('button', { name: 'Complete set 1' }).click();
  const timer = page.getByRole('timer', { name: 'Rest timer' });
  await timer.waitFor();
  for (let i = 0; i < 4; i++) await timer.getByRole('button', { name: 'Subtract 15 seconds' }).click({ timeout: 2000 }).catch(() => undefined);
  await timer.getByText('Rest done').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(1500); // several clock ticks after the end
  const said = await page.evaluate(() => window.__said);
  assert.equal(said.filter((t) => t === 'Rest is over.').length, 1, JSON.stringify(said));
  assert.deepEqual(said.filter((t) => /^\d+:\d\d$/.test(t)), [], 'no per-second speech');
  await context.close();
});

test('runtime CSP blocks external images and frames, separately from the static scan (Q22)', async () => {
  const { context, page } = await freshApp();
  const external = [];
  await context.route(/example\.(com|org)/, (r) => { external.push(r.request().url()); return r.abort(); });
  const blocked = await page.evaluate(async () => {
    const out = [];
    document.addEventListener('securitypolicyviolation', (e) => out.push(`${e.effectiveDirective} ${new URL(e.blockedURI).host}`));
    const img = document.createElement('img');
    img.src = 'https://example.com/x.png';
    const set = document.createElement('img');
    set.srcset = '//example.org/x.png 1x';
    const frame = document.createElement('iframe');
    frame.src = 'https://example.com/frame';
    document.body.append(img, set, frame);
    await new Promise((r) => setTimeout(r, 1000));
    [img, set, frame].forEach((x) => x.remove());
    return out.sort();
  });
  assert.deepEqual(blocked, ['frame-src example.com', 'img-src example.com', 'img-src example.org']);
  assert.deepEqual(external, [], 'nothing was requested');
  await context.close();
});

// ---------------------------------------------------------------- relay 047: no restart or update discards an unsaved change

/** Counts real page loads after this point. */
const countLoads = (page) => {
  const n = { loads: 0 };
  page.on('load', () => n.loads++);
  return n;
};
const devMenu = async (page) => {
  await page.evaluate(() => (location.hash = '#/settings/developer'));
  await page.getByRole('heading', { name: 'Developer' }).waitFor();
};
const unitStored = async (page) => (await stored(page)).meta.find((m) => m.id === 'settings').unit;

test('047: failed save, warning hidden: restart and force update refuse; retry; no automatic reload; then exactly one restart', async () => {
  const { context, page, errors } = await freshApp();
  const n = countLoads(page);
  await tab(page, 'Settings');
  await failWrites(page, 'quota');
  await page.getByRole('radio', { name: 'kg', exact: true }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'Not saved' });
  await warning.waitFor();
  await warning.getByRole('button', { name: 'Hide' }).click();
  await warning.waitFor({ state: 'detached' });
  assert.equal(await unitStored(page), 'lb', 'storage still has the previous value');

  await devMenu(page);
  await page.getByRole('button', { name: 'Restart app' }).click();
  await page.getByText("Your last change isn't saved on this device yet, so the app didn't restart.").waitFor();
  await warning.waitFor(); // shown again, with Try again, although it was hidden
  await page.getByRole('button', { name: 'Force update and restart' }).click();
  await page.getByText("Your last change isn't saved on this device yet, so the update didn't start.").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(n.loads, 0, 'no reload while the change is unsaved');
  assert.equal(await page.getByText('Saved. Your last change').count(), 0, 'no false success');

  // Export still works while the change is unsaved, and includes it.
  await tab(page, 'Settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
  const { readFileSync } = await import('node:fs');
  assert.equal(JSON.parse(readFileSync(await dl.path(), 'utf8')).data.settings.unit, 'kg');

  await restoreWrites(page);
  await warning.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved. Your last change is stored on this device.' }).waitFor();
  assert.equal(await unitStored(page), 'kg');
  await page.waitForTimeout(2500);
  assert.equal(n.loads, 0, 'a successful retry never reloads by itself');

  await devMenu(page);
  await page.getByText('Your change is saved now. Tap Restart to finish.').waitFor();
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Restart app' }).click()]);
  await page.waitForTimeout(1500);
  assert.equal(n.loads, 1, 'exactly one reload');
  await tab(page, 'Settings');
  assert.ok(await page.getByRole('radio', { name: 'kg', exact: true }).isChecked(), 'the retried change survived the restart');
  assert.equal(await unitStored(page), 'kg');
  await tab(page, 'Progress');
  await page.getByRole('link', { name: /Original workout/ }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('047: A and B fail, only B is stored on retry: A still blocks restart; B kept, A not lost', async () => {
  const { context, page, errors } = await freshApp([workout('old', 'Original workout'), workout('other', 'Second workout')]);
  const n = countLoads(page);
  await failWrites(page, 'generic');
  await tab(page, 'Settings');
  await page.getByRole('radio', { name: 'kg', exact: true }).click(); // A: settings
  const warning = page.getByRole('alert').filter({ hasText: 'Not saved' });
  await warning.waitFor();
  await tab(page, 'Progress');
  await page.getByRole('link', { name: /Second workout/ }).click();
  await page.getByRole('button', { name: 'Delete this workout' }).click();
  await page.getByRole('dialog', { name: 'Delete this workout?' }).getByRole('button', { name: 'Delete' }).click(); // B: a workout
  await restoreWrites(page);
  await failWrites(page, 'generic', 0, 'meta'); // settings keep failing; workouts can be stored
  await warning.getByRole('button', { name: 'Try again' }).click();
  // The partial retry deletes B now, while A keeps failing (polled and awaited; relay 063).
  await waitUntil(page, sessionAbsent, 10_000, 'other');
  await warning.waitFor(); // A still unsaved
  assert.ok(await page.evaluate(sessionAbsent, 'other'), 'B is gone from IndexedDB before writes are restored');
  assert.equal(await unitStored(page), 'lb', 'A still failing, not stored');
  await devMenu(page);
  await page.getByRole('button', { name: 'Restart app' }).click();
  await page.getByText("so the app didn't restart").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(n.loads, 0, 'A still blocks');
  await restoreWrites(page);
  await warning.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved. Your last change' }).waitFor();
  assert.equal(await unitStored(page), 'kg', 'A stored once the retry worked');
  assert.deepEqual((await stored(page)).sessions.map((x) => x.id), ['old'], 'B stays deleted, nothing came back');
  assert.equal(n.loads, 0);
  assert.deepEqual(errors, []);
  await context.close();
});
