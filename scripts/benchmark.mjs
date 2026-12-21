// Performance benchmark with fictional history (relay 045, spec §11 "1–2 years of workout logs"). Not part of
// `npm run check` and has no pass/fail time limit: it reports numbers. Run `npm run build` first.
// Usage: node scripts/benchmark.mjs [iterations=20]
//
// Data: complete Monday–Sunday weeks before this one; Mon/Tue/Thu/Sat; 6 exercises × 3 working sets.
// Each metric is taken inside the page with performance.now(), up to the frame after the result is on screen:
//   cold launch    navigation start → tab bar and Today rendered. The browser process is restarted for every sample;
//                  the app is already installed (service worker and storage on disk).
//   open Progress  tab tap → consistency chart, records and the full history list rendered
//   switch range   tap 4 ↔ 26 weeks → chart redrawn
//   tap to log     tap "Complete set" → set shown as done (paint) and → IndexedDB transaction complete (stored)
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const N = Number(process.argv[2]) || 20;
const EX = [['db_bench_press', 40], ['chest_supported_db_row', 35], ['goblet_squat', 45], ['db_romanian_deadlift', 50], ['db_curl', 15], ['hammer_curl', 20]];
const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString();
const monday = (() => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); return d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY; })();
const set = (id, w, reps, done, at) => ({ id, type: 'working', convention: 'per_dumbbell', completed: done, load: { value: w, unit: 'lb' }, reps, ...(done ? { completedAt: at, rir: '2-3' } : {}) });
const session = (id, t, status, done, load) => ({
  id, title: `Workout ${id}`, source: 'manual', status, dateKey: iso(t).slice(0, 10), timezone: 'UTC', createdAt: iso(t), updatedAt: iso(t), startedAt: iso(t), restTimer: null, mode: 'list',
  ...(status === 'completed' ? { endedAt: iso(t + 1_800_000) } : {}),
  exercises: EX.map(([ex, base], e) => ({ id: `${id}-e${e}`, exerciseId: ex, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, restSec: 60, form: 'clean', sets: [0, 1, 2].map((k) => set(`${id}-e${e}-s${k}`, base + load, 8 + ((e + k + load) % 5), done, iso(t))) })),
});
function history(weeks) {
  const out = [];
  for (let w = weeks; w >= 1; w--) for (const [i, d] of [0, 1, 3, 5].entries()) out.push(session(`w${w}d${i}`, monday - w * 7 * DAY + d * DAY, 'completed', true, Math.floor((weeks - w) / 8)));
  return out;
}
const backup = (sessions) => ({
  format: 'repbound-backup', schemaVersion: 6, appVersion: 'benchmark', libraryVersion: 1, createdAt: iso(Date.now()),
  data: {
    profile: { id: 'profile', createdAt: iso(monday), updatedAt: iso(monday), onboarding: { status: 'complete', step: 5 }, experience: 'some', goals: [], priorityGroups: [], restrictions: [], weeklyTarget: { min: 3, max: 4 } },
    settings: { id: 'settings', unit: 'lb', theme: 'dark', reduceMotion: true, defaultRestSec: 90 },
    equipment: [{ id: 'eq', name: 'Kit', location: 'home', active: true, createdAt: iso(monday), updatedAt: iso(monday), items: [{ id: 'd', kind: 'dumbbell_fixed', unit: 'lb', weights: Array.from({ length: 20 }, (_, i) => (i + 1) * 5) }, { id: 'b', kind: 'bench', adjustable: true, inclineAvailable: true }] }],
    sessions, measurements: [],
  },
});
const init = () => {
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(performance.now()), 0)));
  window.__until = async (ok) => { while (!ok()) await new Promise((r) => requestAnimationFrame(r)); return window.__frame(); };
  const seen = new MutationObserver(() => {
    if (!document.querySelector('nav.tabbar') || !document.querySelector('#screen-title')) return;
    seen.disconnect();
    window.__frame().then((t) => (window.__launch = t));
  });
  seen.observe(document, { subtree: true, childList: true });
};
const stat = (a) => { const s = [...a].sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; return `${q(0.5).toFixed(0)} / ${q(0.95).toFixed(0)}`; };
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/Repbound/`;
const launch = async (dir, slow) => {
  const context = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, ...(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {}) });
  await context.addInitScript(init);
  const page = await context.newPage();
  if (slow > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow });
  return { context, page };
};
const tab = (page, name) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click();
const rows = [];
let version;
for (const weeks of [0, 52, 104]) {
  const past = history(weeks);
  const dir = mkdtempSync(join(tmpdir(), 'repbound-bench-'));
  // Seed through the app's own import, then check the data the app shows against the plan.
  {
    const { context, page } = await launch(dir, 1);
    await page.goto(base);
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await tab(page, 'Settings');
    await page.getByTestId('import-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup(past))) });
    await page.getByRole('button', { name: 'Replace my data' }).click();
    await page.getByText('Backup restored.').waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready);
    assert.equal(past.length, weeks * 4);
    assert.equal(past.flatMap((s) => s.exercises.flatMap((e) => e.sets)).length, weeks * 72);
    if (weeks) {
      const from = iso(monday - 26 * 7 * DAY).slice(0, 10);
      assert.equal(new Set(past.map((s) => s.dateKey).filter((k) => k >= from)).size, 104, 'training days in the last 26 complete weeks');
      await tab(page, 'Progress');
      await page.getByRole('radio', { name: '26 weeks' }).click();
      // The app's range includes the current (empty) week, so it shows 25 complete weeks × 4 days.
      await page.getByTestId('consistency').getByText('100 training days in the last 26 weeks').waitFor();
      const links = await page.locator('a[href*="#/progress/session/"]').evaluateAll((a) => a.map((x) => decodeURIComponent(x.getAttribute('href').split('/').pop())));
      const ids = new Set(past.map((s) => s.id));
      assert.ok(links.every((id) => ids.has(id)), 'every record and history link points at a stored workout');
      assert.equal(new Set(links).size, past.length, 'history lists every workout');
      assert.ok(links.length > past.length, 'records link to their source workouts');
    }
    version = await page.evaluate(() => fetch('version.json').then((r) => r.json()));
    await context.close();
  }
  for (const slow of [1, 4]) {
    const cold = [];
    for (let i = 0; i < N; i++) {
      const { context, page } = await launch(dir, slow);
      await page.goto(base);
      await page.waitForFunction(() => window.__launch !== undefined);
      cold.push(await page.evaluate(() => window.__launch));
      await context.close();
    }
    const { context, page } = await launch(dir, slow);
    await page.goto(base);
    await page.waitForFunction(() => window.__launch !== undefined);
    const progress = [], range = [];
    for (let i = 0; i < N; i++) {
      await tab(page, 'Today');
      await page.waitForTimeout(100);
      progress.push(await page.evaluate(async (n) => {
        const t = performance.now();
        document.querySelector('nav a[href="#/progress"]').click();
        const end = await window.__until(() => document.querySelector('[data-testid=consistency]') && new Set([...document.querySelectorAll('a[href*="#/progress/session/"]')].map((a) => a.getAttribute('href'))).size >= n);
        return end - t;
      }, past.length));
      range.push(await page.evaluate(async (label) => {
        const b = [...document.querySelectorAll('[role=radio]')].find((x) => x.textContent === label);
        const t = performance.now();
        b.click();
        return (await window.__until(() => b.getAttribute('aria-checked') === 'true' && document.querySelector('[data-testid=consistency]').textContent.includes(`in the last ${label}`))) - t;
      }, i % 2 ? '26 weeks' : '4 weeks'));
    }
    await context.close();

    // Open workouts to log into: each has 18 open sets, so reload the app with a fresh one when they run out.
    const paint = [], stored = [];
    const log = await launch(dir, slow);
    for (let i = 0; i < N; i++) {
      if (i % 18 === 0) {
        await log.page.goto(base);
        await log.page.waitForFunction(() => window.__launch !== undefined);
        await log.page.evaluate(async (s) => {
          const db = await new Promise((r) => { const q = indexedDB.open('repbound'); q.onsuccess = () => r(q.result); });
          await new Promise((r) => { const tx = db.transaction('sessions', 'readwrite'); tx.objectStore('sessions').put(s); tx.oncomplete = r; });
          db.close();
        }, session('live', Date.now(), 'in_progress', false, 0));
        await log.page.reload();
        await log.page.waitForFunction(() => window.__launch !== undefined);
        await tab(log.page, 'Train');
        await log.page.getByRole('button', { name: /^Complete set/ }).first().waitFor();
        await log.page.evaluate(() => {
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...a) { this.transaction.addEventListener('complete', () => (window.__stored = performance.now())); return put.apply(this, a); };
        });
      }
      const r = await log.page.evaluate(async () => {
        const open = () => [...document.querySelectorAll('button')].filter((b) => /^Complete set/.test(b.getAttribute('aria-label') ?? ''));
        const left = open().length;
        window.__stored = undefined;
        const t = performance.now();
        open()[0].click();
        const painted = await window.__until(() => open().length < left);
        await window.__until(() => window.__stored !== undefined);
        return [painted - t, window.__stored - t];
      });
      paint.push(r[0]);
      stored.push(r[1]);
      await log.page.waitForTimeout(50);
    }
    await log.page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('repbound'); q.onsuccess = () => r(q.result); });
      await new Promise((r) => { const tx = db.transaction('sessions', 'readwrite'); tx.objectStore('sessions').delete('live'); tx.oncomplete = r; });
      db.close();
    });
    await log.context.close();
    rows.push([`${weeks} weeks (${past.length} workouts, ${weeks * 72} sets)`, `${slow}×`, stat(cold), stat(progress), stat(range), stat(paint), stat(stored)]);
    console.log(rows.at(-1).join(' | '));
  }
  rmSync(dir, { recursive: true, force: true });
}
server.close();
console.log(`\nBuild ${version.version} (${version.build}) · ${process.platform}, ${cpus().length} × ${cpus()[0].model.trim()} · ${N} samples · median / p95 in ms\n`);
console.log('| History | CPU slowdown | Cold launch | Open Progress | Switch range | Tap to log: shown | Tap to log: stored |\n|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
