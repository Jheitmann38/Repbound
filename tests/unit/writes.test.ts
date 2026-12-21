// In-flight save tracking and the reload gate used before app-initiated reloads (QA 016, QA 018).
// Deterministic: saves are promises the test resolves by hand.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearUnsaved, markSaved, markUnsaved, onUnsavedChange, trackWrite, unsavedCount, waitForWrites, writesInFlight } from '../../src/data/writes.ts';
import { createReloadGate } from '../../src/reloadGate.ts';

/** A save the test controls. */
function slowSave() {
  let finish!: () => void;
  let fail!: (e: Error) => void;
  const p = trackWrite(new Promise<void>((res, rej) => ((finish = res), (fail = rej))));
  p.catch(() => undefined);
  return { finish, fail };
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

test('waitForWrites: false at the deadline while a slow save is still pending; the save stays tracked', async () => {
  const s = slowSave();
  assert.equal(writesInFlight(), 1);
  assert.equal(await waitForWrites(30), false);
  assert.equal(writesInFlight(), 1, 'still in flight after the timeout');
  s.finish();
  await tick();
  assert.equal(writesInFlight(), 0);
  assert.equal(await waitForWrites(30), true);
});

test('waitForWrites: waits for a second save queued while waiting, and for failed saves', async () => {
  const a = slowSave();
  let result: boolean | undefined;
  const waiting = waitForWrites(2_000).then((r) => (result = r));
  await tick(5);
  const b = slowSave(); // queued during the wait
  a.finish();
  await tick(5);
  assert.equal(result, undefined, 'still waiting: the second save is live');
  assert.equal(writesInFlight(), 1);
  b.fail(new Error('quota'));
  await waiting;
  assert.equal(result, true);
  assert.equal(writesInFlight(), 0);
});

test('tracking keeps no growing chain: settled saves leave the live set', async () => {
  for (let i = 0; i < 1000; i++) trackWrite(Promise.resolve(i));
  await tick();
  assert.equal(writesInFlight(), 0);
});

function gateWith(opts: { workout?: () => boolean } = {}) {
  let reloads = 0;
  const safeReload = createReloadGate({ waitForWrites, writesInFlight, unsaved: unsavedCount, guard: opts.workout ?? (() => false), reload: () => reloads++ }, 30);
  return { safeReload, reloads: () => reloads };
}

test('reload gate: a slow save holds the reload back without consuming it; retry after the save reloads exactly once', async () => {
  const g = gateWith();
  const s = slowSave();
  assert.equal(await g.safeReload(), 'saving');
  assert.equal(g.reloads(), 0, 'no reload while a save is in flight');
  s.finish();
  await tick();
  assert.equal(await g.safeReload(), 'reloaded');
  assert.equal(g.reloads(), 1);
  assert.equal(await g.safeReload(), 'done');
  assert.equal(g.reloads(), 1, 'exactly one reload');
});

test('reload gate: a save queued during the wait is waited for, then exactly one reload', async () => {
  let reloads = 0;
  const safeReload = createReloadGate({ waitForWrites, writesInFlight, unsaved: unsavedCount, guard: () => false, reload: () => reloads++ }, 2_000);
  const a = slowSave();
  const pending = safeReload();
  await tick(5);
  const b = slowSave();
  a.finish();
  await tick(5);
  assert.equal(reloads, 0);
  b.finish();
  assert.equal(await pending, 'reloaded');
  assert.equal(reloads, 1);
});

test('reload gate: a workout that starts during the wait holds the reload; overlapping calls do not double it', async () => {
  let workout = false;
  const g = gateWith({ workout: () => workout });
  const s = slowSave();
  const first = g.safeReload();
  assert.equal(await g.safeReload(), 'busy', 'second call while waiting');
  workout = true;
  s.finish();
  assert.equal(await first, 'workout');
  assert.equal(g.reloads(), 0);
  assert.equal(await g.safeReload(), 'workout', 'still refused during the workout');
  workout = false;
  assert.equal(await g.safeReload(), 'reloaded');
  assert.equal(g.reloads(), 1);
});

// ---------------------------------------------------------------- relay 047: failed saves block every app-initiated reload

beforeEach(() => clearUnsaved());

/** A save the test controls. If it fails, it marks its record unsaved before settling, as the store does. */
function keyedSave(key: string) {
  let finish!: () => void;
  let fail!: () => void;
  const p = trackWrite(
    new Promise<void>((res, rej) => ((finish = res), (fail = () => rej(new Error('quota'))))).catch((e: unknown) => {
      markUnsaved(key);
      throw e;
    }),
  );
  p.catch(() => undefined);
  return { finish, fail };
}

test('047: a write that fails during the update wait: zero reloads, and the hold consumes nothing', async () => {
  const g = gateWith();
  const s = keyedSave('session:a');
  const pending = g.safeReload();
  await tick(5);
  s.fail();
  assert.equal(await pending, 'unsaved');
  assert.equal(g.reloads(), 0);
  assert.equal(await g.safeReload(), 'unsaved', 'still held on the next request');
  markSaved('session:a'); // retry stored it
  assert.equal(g.reloads(), 0, 'a successful retry never reloads by itself');
  assert.equal(await g.safeReload(), 'reloaded', 'the hold did not use up the one reload');
  assert.equal(g.reloads(), 1);
});

test('047: a failure whose warning was dismissed still blocks: the gate reads the live set, not the banner', async () => {
  const g = gateWith();
  const s = keyedSave('settings');
  s.fail();
  await tick();
  assert.equal(writesInFlight(), 0, 'nothing in flight: the old gate would have reloaded here');
  // "Hide" only changes what is on screen; the record stays in the set.
  assert.equal(await g.safeReload(), 'unsaved');
  assert.equal(g.reloads(), 0);
});

test('047: A and B failed, only B retried successfully: A still blocks', async () => {
  const g = gateWith();
  markUnsaved('settings');
  markUnsaved('session:b');
  markSaved('session:b');
  assert.equal(unsavedCount(), 1);
  assert.equal(await g.safeReload(), 'unsaved');
  assert.equal(g.reloads(), 0);
});

test('047: the retry succeeds but a workout starts (before or during the wait): zero reloads', async () => {
  let workout = false;
  const g = gateWith({ workout: () => workout });
  markUnsaved('session:a');
  assert.equal(await g.safeReload(), 'unsaved');
  markSaved('session:a');
  workout = true;
  assert.equal(await g.safeReload(), 'workout');
  workout = false;
  const s = keyedSave('session:a');
  const pending = g.safeReload();
  workout = true;
  s.finish();
  assert.equal(await pending, 'workout');
  assert.equal(g.reloads(), 0);
});

test('047: after a successful retry with no workout, two concurrent restart requests give exactly one reload', async () => {
  const g = gateWith();
  markUnsaved('settings');
  assert.equal(await g.safeReload(), 'unsaved');
  markSaved('settings');
  const results = await Promise.all([g.safeReload(), g.safeReload()]);
  assert.deepEqual(results.sort(), ['busy', 'reloaded']);
  assert.equal(await g.safeReload(), 'done');
  assert.equal(g.reloads(), 1);
});

test('047: change notices fire once per change, so the update banner can say "saved" without reloading', () => {
  const seen: number[] = [];
  const off = onUnsavedChange((n) => seen.push(n));
  markUnsaved('a');
  markUnsaved('a'); // same record again: no change
  markUnsaved('b');
  markSaved('a');
  markSaved('a'); // already saved: no change
  clearUnsaved();
  off();
  markUnsaved('c');
  assert.deepEqual(seen, [1, 2, 1, 0]);
});
