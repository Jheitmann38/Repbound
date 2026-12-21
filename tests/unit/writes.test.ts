// In-flight save tracking used before app-initiated reloads (QA 016).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackWrite, writesInFlight, writesSettled } from '../../src/data/writes.ts';

test('writesSettled waits for saves in flight, including failed ones, and is bounded by a timeout', async () => {
  let finish!: () => void;
  let fail!: (e: Error) => void;
  const a = trackWrite(new Promise<void>((r) => (finish = r)));
  const b = trackWrite(new Promise<void>((_, j) => (fail = j)));
  b.catch(() => undefined);
  assert.equal(writesInFlight(), 2);
  let done = false;
  const settled = writesSettled(5_000).then(() => (done = true));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(done, false, 'still waiting while saves are in flight');
  finish();
  fail(new Error('quota'));
  await settled;
  await a;
  assert.equal(done, true);
  assert.equal(writesInFlight(), 0);
  // A save that never finishes can't block a reload forever.
  trackWrite(new Promise<void>(() => undefined));
  const t = Date.now();
  await writesSettled(50);
  assert.ok(Date.now() - t < 1000);
});
