// In-flight save tracking and the reload gate used before app-initiated reloads (QA 016, QA 018).
// Deterministic: saves are promises the test resolves by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackWrite, waitForWrites, writesInFlight } from '../../src/data/writes.ts';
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
  const safeReload = createReloadGate({ waitForWrites, writesInFlight, guard: opts.workout ?? (() => false), reload: () => reloads++ }, 30);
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
  const safeReload = createReloadGate({ waitForWrites, writesInFlight, guard: () => false, reload: () => reloads++ }, 2_000);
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
