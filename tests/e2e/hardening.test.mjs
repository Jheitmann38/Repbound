// Relay 045: imports, storage failures and dialogs, in isolated browser contexts with fictional data only.
// Failures are injected into the page's own IndexedDB calls. Nothing fills a disk and no real data is used.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';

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
const failWrites = (page, mode, after = 0) =>
  page.evaluate(([mode, after]) => {
    const P = IDBObjectStore.prototype;
    window.__put ??= P.put;
    window.__delete ??= P.delete;
    window.__clear ??= P.clear;
    let n = 0;
    const wrap = (orig) => function (...a) {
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
  }, [mode, after]);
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
