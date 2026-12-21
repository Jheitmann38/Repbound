// One-off check (not part of npm run check): backups exported by OLD published builds import into the current dist/
// unchanged. Each old build logs a finished workout and an open one (rest timer running) with its own UI, adds a
// band with a blank label, and exports. Fictional data, isolated browser contexts.
// Usage: node scripts/verify-legacy-backups.mjs <old-build-dir>...
// Get an old build with: git archive <gh-pages commit> | tar -x -C <dir>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const dirs = process.argv.slice(2);
if (!dirs.length) throw new Error('usage: verify-legacy-backups.mjs <old-build-dir>...');
const browser = await chromium.launch(process.env.REPBOUND_E2E_CHANNEL ? { channel: process.env.REPBOUND_E2E_CHANNEL } : {});
const open = async (dir) => {
  const server = await startServer(0, dir);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(`http://127.0.0.1:${server.address().port}/Repbound/`);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  return { page, close: async () => { await context.close(); server.close(); } };
};
const tab = (page, name) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click();

async function startPushups(page) {
  await tab(page, 'Train');
  await page.getByRole('heading', { name: 'Build workout' }).waitFor();
  await page.getByRole('button', { name: 'Add exercise' }).first().click();
  await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: /Elevated push-up/ }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  const list = page.getByRole('radio', { name: 'List' });
  if (await list.count()) await list.click();
  await page.getByLabel('Reps, set 1').fill('9');
  await page.getByRole('button', { name: 'Complete set 1' }).click();
  await page.getByRole('timer', { name: 'Rest timer' }).waitFor();
}

let failed = 0;
for (const dir of dirs) {
  const old = await open(dir);
  let step = 'start';
  try {
    step = 'finished workout';
    await startPushups(old.page);
    await old.page.getByRole('button', { name: 'Finish' }).click();
    await old.page.getByRole('button', { name: 'Ended early, save what I did' }).click();
    step = 'open workout';
    await startPushups(old.page);
    step = 'blank band';
    await tab(old.page, 'Settings');
    await old.page.getByRole('button', { name: /Add (equipment )?profile/i }).click();
    await old.page.getByRole('button', { name: /Resistance band/ }).click();
    await old.page.getByPlaceholder('e.g. Red, Medium').waitFor(); // the new band's label starts blank
    step = 'export';
    await tab(old.page, 'Settings');
    await old.page.waitForTimeout(500);
    const [dl] = await Promise.all([old.page.waitForEvent('download'), old.page.getByRole('button', { name: 'Export backup' }).click()]);
    const text = readFileSync(await dl.path(), 'utf8');
    const j = JSON.parse(text);
    const bands = j.data.equipment.flatMap((e) => e.items).filter((i) => i.kind === 'band' && i.label === '').length;

    step = 'import into the current build';
    const now = await open(undefined);
    await tab(now.page, 'Settings');
    await now.page.getByTestId('import-input').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await now.page.getByRole('button', { name: 'Replace my data' }).click();
    await now.page.getByText('Backup restored.').waitFor();
    const sessions = await now.page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('repbound'); q.onsuccess = () => r(q.result); });
      return new Promise((r) => { const q = db.transaction('sessions').objectStore('sessions').getAll(); q.onsuccess = () => r(q.result); });
    });
    const byId = (a) => [...a].sort((x, y) => x.id.localeCompare(y.id));
    // `source` is the one field migration adds (v1 had only manual workouts).
    assert.deepEqual(JSON.parse(JSON.stringify(byId(sessions))), byId(j.data.sessions.map((s) => ({ ...s, source: s.source ?? 'manual' }))));
    assert.equal(sessions.length, 2);
    console.log(`PASS ${j.appVersion} (schema v${j.schemaVersion}): ${sessions.length} workouts identical, open workout with rest timer: ${sessions.some((s) => s.status === 'in_progress' && s.restTimer)}, blank bands: ${bands}`);
    await now.close();
  } catch (e) {
    failed++;
    console.log(`FAIL ${dir} at "${step}": ${String(e.message).split('\n').slice(0, 6).join(' | ')}`);
    console.log((await old.page.locator('body').innerText()).slice(0, 700));
  }
  await old.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
