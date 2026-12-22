// Relay 051: update-check coalescing, bounded registration wait, force-update repair ordering and controller
// changes. Deterministic: every dependency is a fake controlled by the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyControllerChange, createCheckCoalescer, diagnose, runRepair, waitBounded, type RepairBlock, type RepairDeps } from '../../src/updateLogic.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// ---------------------------------------------------------------- coalescing

function harness() {
  const runs: ReturnType<typeof deferred<string>>[] = [];
  const shown: string[] = [];
  let starts = 0;
  const check = createCheckCoalescer<string>(
    () => {
      const d = deferred<string>();
      runs.push(d);
      return d.promise;
    },
    { manualStart: () => void starts++, announce: (r) => void shown.push(r) },
  );
  return { check, runs, shown, starts: () => starts };
}

test('051 check: a manual check joining a silent one shows the final result (no stale message)', async () => {
  const h = harness();
  const silent = h.check({ silent: true });
  const manual = h.check();
  assert.equal(h.runs.length, 1, 'one check, shared');
  assert.equal(h.starts(), 1, 'manual start clears the old message right away');
  h.runs[0]!.resolve('update-ready');
  assert.equal(await silent, 'update-ready');
  assert.equal(await manual, 'update-ready');
  assert.deepEqual(h.shown, ['update-ready']);
});

test('051 check: a silent check alone announces nothing', async () => {
  const h = harness();
  const p = h.check({ silent: true });
  h.runs[0]!.resolve('up-to-date');
  await p;
  assert.deepEqual(h.shown, []);
  assert.equal(h.starts(), 0);
});

test('051 check: overlapping manual checks run once and announce once', async () => {
  const h = harness();
  const a = h.check();
  const b = h.check();
  assert.equal(h.runs.length, 1);
  h.runs[0]!.resolve('up-to-date');
  await Promise.all([a, b]);
  assert.deepEqual(h.shown, ['up-to-date']);
});

test('051 check: after a run ends, a new check starts a new run; announce flag does not leak', async () => {
  const h = harness();
  const m = h.check();
  h.runs[0]!.resolve('error');
  await m;
  const s = h.check({ silent: true });
  assert.equal(h.runs.length, 2);
  h.runs[1]!.resolve('up-to-date');
  await s;
  assert.deepEqual(h.shown, ['error'], 'the later silent run does not announce');
  const m2 = h.check();
  h.runs[2]!.resolve('up-to-date');
  await m2;
  assert.deepEqual(h.shown, ['error', 'up-to-date'], 'a later manual check shows its own result (recovery)');
});

test('051 check: a run that throws still frees the slot', async () => {
  const h = harness();
  const p = h.check();
  h.runs[0]!.reject(new Error('boom'));
  await assert.rejects(p);
  const q = h.check();
  assert.equal(h.runs.length, 2);
  h.runs[1]!.resolve('up-to-date');
  assert.equal(await q, 'up-to-date');
});

test('051 registration wait: resolves with the registration, undefined on failure, undefined after the bound', async () => {
  assert.equal(await waitBounded(Promise.resolve('reg'), 50), 'reg');
  assert.equal(await waitBounded(Promise.reject(new Error('404')), 50), undefined);
  const never = new Promise<string>(() => {});
  const t0 = Date.now();
  assert.equal(await waitBounded(never, 30), undefined);
  assert.ok(Date.now() - t0 < 1000, 'bounded');
  const late = deferred<string>();
  const w = waitBounded(late.promise, 1000);
  setTimeout(() => late.resolve('reg-late'), 10);
  assert.equal(await w, 'reg-late', 'delayed registration is waited for');
});

// ---------------------------------------------------------------- repair

function repairFake(script: { blocked?: (step: number) => RepairBlock | null; settled?: boolean; reload?: 'reloaded' | 'saving' | 'unsaved' | 'workout' | 'skipped'; restoreFails?: boolean } = {}) {
  const log: string[] = [];
  let step = 0;
  const deps: RepairDeps = {
    blocked: () => {
      const b = script.blocked?.(step++) ?? null;
      log.push(`blocked:${b ?? 'no'}`);
      return b;
    },
    waitForWrites: async () => {
      log.push('wait');
      return script.settled ?? true;
    },
    unregister: async () => void log.push('unregister'),
    restore: async () => {
      log.push('restore');
      if (script.restoreFails) throw new Error('offline');
    },
    setMarker: () => void log.push('marker'),
    clearMarker: () => void log.push('clear-marker'),
    reload: async () => {
      log.push(`reload:${script.reload ?? 'reloaded'}`);
      return script.reload ?? 'reloaded';
    },
  };
  return { deps, log };
}

test('051 repair: nothing blocked → unregister, marker, one gated reload; no cache deletion step at all', async () => {
  const f = repairFake();
  assert.deepEqual(await runRepair(f.deps), { outcome: 'reloaded' });
  assert.deepEqual(f.log, ['wait', 'blocked:no', 'unregister', 'blocked:no', 'marker', 'reload:reloaded']);
});

for (const block of ['workout', 'unsaved', 'saving'] as const) {
  test(`051 repair: ${block} when the server check ends → zero side effects (no unregister, marker or reload)`, async () => {
    const f = repairFake({ blocked: () => block });
    assert.deepEqual(await runRepair(f.deps), { outcome: block, touched: false });
    assert.deepEqual(f.log, ['wait', `blocked:${block}`]);
  });
}

test('051 repair: saves still in flight after the bounded wait → held as "saving", nothing touched', async () => {
  const f = repairFake({ settled: false });
  assert.deepEqual(await runRepair(f.deps), { outcome: 'saving', touched: false });
  assert.ok(!f.log.includes('unregister'));
});

test('051 repair: a workout starts while unregistering → worker registered again, no marker, no reload', async () => {
  const f = repairFake({ blocked: (i) => (i === 1 ? 'workout' : null) });
  assert.deepEqual(await runRepair(f.deps), { outcome: 'workout', touched: true, restored: true });
  assert.deepEqual(f.log, ['wait', 'blocked:no', 'unregister', 'blocked:workout', 'restore']);
});

test('051 repair: a save fails while unregistering → restored; then a retry runs the repair cleanly', async () => {
  let unsaved = false;
  const f = repairFake({ blocked: (i) => (i === 1 ? ((unsaved = true), 'unsaved') : unsaved ? 'unsaved' : null) });
  assert.equal((await runRepair(f.deps)).outcome, 'unsaved');
  assert.ok(f.log.includes('restore') && !f.log.includes('marker'));
  unsaved = false; // Try again stored the change
  const g = repairFake();
  assert.deepEqual(await runRepair(g.deps), { outcome: 'reloaded' });
});

test('051 repair: the reload gate holds (state changed at the last moment) → marker cleared, worker restored', async () => {
  for (const r of ['workout', 'unsaved', 'saving', 'skipped'] as const) {
    const f = repairFake({ reload: r });
    const res = await runRepair(f.deps);
    assert.deepEqual(res, { outcome: r, touched: true, restored: true });
    assert.deepEqual(f.log.slice(-3), [`reload:${r}`, 'clear-marker', 'restore']);
  }
});

test('051 repair: restore failure is reported (restored: false), never hidden', async () => {
  const f = repairFake({ blocked: (i) => (i === 1 ? 'workout' : null), restoreFails: true });
  assert.deepEqual(await runRepair(f.deps), { outcome: 'workout', touched: true, restored: false });
});

// ---------------------------------------------------------------- controller changes

const C = { version: '1.0.0', build: 'aaaaaaaaaaaa' };

test('051 controller change: first control is not an update', () => {
  assert.equal(classifyControllerChange(false, { version: '1.0.0' }, C), 'initial');
  assert.equal(classifyControllerChange(false, C, undefined), 'initial');
});

test('051 controller change: same version and build → nothing; same version, new build → restart offered', () => {
  assert.equal(classifyControllerChange(true, C, { ...C }), 'same');
  assert.equal(classifyControllerChange(true, C, { version: '1.0.0', build: 'bbbbbbbbbbbb' }), 'newer-build');
  assert.equal(classifyControllerChange(true, { version: '1.0.0' }, { version: '1.0.0', build: 'bbbbbbbbbbbb' }), 'same', 'unknown page build: not guessed');
});

test('051 controller change: different version → restart offered, also on a first control by another version', () => {
  assert.equal(classifyControllerChange(true, C, { version: '1.1.0', build: 'cccccccccccc' }), 'newer-version');
  assert.equal(classifyControllerChange(false, C, { version: '1.1.0', build: 'cccccccccccc' }), 'newer-version');
  assert.equal(classifyControllerChange(true, C, undefined), 'unknown');
});

test('051 diagnosis: installed by another tab → plain restart, not "server newer" (no Force update advice)', () => {
  const D = { version: '1.1.0', build: 'dddddddddddd' };
  assert.equal(diagnose({ waiting: false, page: C, controller: D, server: D }), 'restart-needed');
  assert.equal(diagnose({ waiting: false, page: C, controller: D }), 'restart-needed', 'server unreachable: still a restart');
  assert.equal(diagnose({ waiting: false, page: C, controller: { version: '1.0.0', build: 'eeeeeeeeeeee' }, server: { version: '1.0.0', build: 'eeeeeeeeeeee' } }), 'restart-needed', 'same version, new build');
});

test('051 diagnosis: server-only update (worker unchanged) → server-newer; waiting → update-ready; else up to date', () => {
  const D = { version: '1.1.0', build: 'dddddddddddd' };
  assert.equal(diagnose({ waiting: false, page: C, controller: C, server: D }), 'server-newer');
  assert.equal(diagnose({ waiting: false, page: C, controller: { version: '1.0.5', build: 'ffffffffffff' }, server: D }), 'server-newer', 'controller differs from server too');
  assert.equal(diagnose({ waiting: true, page: C, controller: C, server: D }), 'update-ready');
  assert.equal(diagnose({ waiting: false, page: C, controller: C, server: C }), 'up-to-date');
  assert.equal(diagnose({ waiting: false, page: C }), 'up-to-date');
});

test('053 restore: retried once after a failure; both failing rejects (reported as not restored)', async () => {
  const { restoreWithRetry } = await import('../../src/updateLogic.ts');
  let calls = 0;
  await restoreWithRetry(async () => {
    if (++calls === 1) throw new Error('first register rejected');
  }, 2, 1);
  assert.equal(calls, 2, 'second attempt succeeded');
  calls = 0;
  await assert.rejects(
    restoreWithRetry(async () => {
      calls++;
      throw new Error('rejected');
    }, 2, 1),
  );
  assert.equal(calls, 2, 'bounded: no endless retries');
});
