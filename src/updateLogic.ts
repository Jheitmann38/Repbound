// Pure decision logic for app updates (relay 051). No DOM, no service worker: every side effect is injected,
// so each race is unit-tested deterministically (tests/unit/update-logic.test.ts).
//  - createCheckCoalescer: one update check at a time; a manual check that joins a silent one still shows its result.
//  - waitBounded: waits for something (the service-worker registration) for at most a fixed time.
//  - runRepair: "Force update" repair path. Re-checks workout and saves before and after every step that has a side
//    effect, and puts the service worker back if anything changed, so offline launch keeps working.
//  - classifyControllerChange: what a controller change means for the page that is already running.

import type { ReloadOutcome } from './reloadGate.ts';

// ---------------------------------------------------------------- check coalescing

export interface CheckHooks<R> {
  /** A manual check was asked for: clear any stale message and show "Checking…" right away. */
  manualStart: () => void;
  /** Show the final result. Called once per run, and only if at least one manual caller joined it. */
  announce: (result: R) => void;
}

/**
 * At most one check runs. Every caller gets the same promise. If any caller is manual (not silent), the final result
 * is shown even when the run was started by a silent check, so the screen never keeps a stale message.
 */
export function createCheckCoalescer<R>(run: () => Promise<R>, hooks: CheckHooks<R>) {
  let inFlight: Promise<R> | undefined;
  let announce = false;
  return function check(opts: { silent?: boolean } = {}): Promise<R> {
    if (!opts.silent) {
      announce = true;
      hooks.manualStart();
    }
    if (inFlight) return inFlight;
    const p = (async () => {
      try {
        const result = await run();
        if (announce) hooks.announce(result);
        return result;
      } finally {
        announce = false;
        inFlight = undefined;
      }
    })();
    inFlight = p;
    return p;
  };
}

/** Resolves with the promise's value, or undefined after ms (never rejects). */
export function waitBounded<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(undefined), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(undefined);
      },
    );
  });
}

// ---------------------------------------------------------------- force-update repair

export type RepairBlock = 'workout' | 'saving' | 'unsaved';

export interface RepairDeps {
  /** Live reasons not to go on: workout in progress, a save in flight, or a record whose save failed. */
  blocked: () => RepairBlock | null;
  waitForWrites: (ms: number) => Promise<boolean>;
  /** Removes the service-worker registration so the next load fetches everything fresh. */
  unregister: () => Promise<unknown>;
  /** Registers the service worker again: the page keeps a worker, so the app still opens offline. */
  restore: () => Promise<unknown>;
  /** sessionStorage marker read after the reload to report whether the version changed. */
  setMarker: () => void;
  clearMarker: () => void;
  /** The page's reload gate (waits for saves, re-checks workout and failed saves, reloads at most once). */
  reload: () => Promise<ReloadOutcome | 'skipped'>;
}

export type RepairResult =
  | { outcome: 'reloaded' }
  /** Nothing was changed: no unregister, no marker, no reload. */
  | { outcome: RepairBlock; touched: false }
  /** Something changed after the worker was removed; it was registered again. */
  | { outcome: RepairBlock | 'busy' | 'done' | 'skipped'; touched: true; restored: boolean };

/**
 * Order: settle saves → check → unregister → check → marker → gated reload.
 * App-shell caches are not deleted here: the new worker's activate step removes old "repbound-*" caches once the
 * new version is installed, so a repair that is stopped part-way never leaves the app without its offline files.
 */
export async function runRepair(d: RepairDeps, writeWaitMs = 2000): Promise<RepairResult> {
  const settled = await d.waitForWrites(writeWaitMs);
  const first = d.blocked() ?? (settled ? null : 'saving');
  if (first) return { outcome: first, touched: false };

  try {
    await d.unregister();
  } catch {
    /* nothing removed; the reload below registers again anyway */
  }
  const restore = async () => {
    try {
      await d.restore();
      return true;
    } catch {
      return false;
    }
  };
  const mid = d.blocked();
  if (mid) return { outcome: mid, touched: true, restored: await restore() };

  d.setMarker();
  const out = await d.reload();
  if (out === 'reloaded') return { outcome: 'reloaded' };
  d.clearMarker();
  return { outcome: out, touched: true, restored: await restore() };
}

/** Runs fn up to `attempts` times, pausing between tries. Rejects with the last error. */
export async function restoreWithRetry(fn: () => Promise<unknown>, attempts = 2, pauseMs = 500): Promise<void> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      await fn();
      return;
    } catch (e) {
      last = e;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, pauseMs));
    }
  }
  throw last;
}

// ---------------------------------------------------------------- controller changes

export interface Build {
  version: string;
  build?: string;
}

export type ControllerChange =
  /** First time this page is controlled (first visit). Not an update. */
  | 'initial'
  /** Same version and build as the running page (or not enough information to tell otherwise). */
  | 'same'
  /** Same version string, different build: a re-published release. The page runs older files. */
  | 'newer-build'
  /** A different version now controls the page. The page runs older files. */
  | 'newer-version'
  /** The new controller didn't say what it is (an old worker). */
  | 'unknown';

export function classifyControllerChange(hadController: boolean, page: Build, controller: Build | undefined): ControllerChange {
  if (!controller) return hadController ? 'unknown' : 'initial';
  if (controller.version !== page.version) return 'newer-version';
  if (!hadController) return 'initial';
  if (page.build && controller.build && page.build !== controller.build) return 'newer-build';
  return 'same';
}

/** Result of comparing the running page, the controlling worker and the server's version.json. */
export type Diagnosis = 'update-ready' | 'restart-needed' | 'server-newer' | 'up-to-date';

export function diagnose(args: { waiting: boolean; page: Build; controller?: Build; server?: Build }): Diagnosis {
  const { waiting, page, controller, server } = args;
  if (waiting) return 'update-ready';
  const differs = (a: Build, b: Build) => a.version !== b.version || (!!a.build && !!b.build && a.build !== b.build);
  // Another tab already installed a newer version: this page only needs a plain restart, never a repair.
  if (controller && differs(page, controller) && (!server || !differs(controller, server))) return 'restart-needed';
  if (server && differs(page, server)) return 'server-newer';
  return 'up-to-date';
}
