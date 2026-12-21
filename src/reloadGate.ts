// Decides whether an app-initiated reload may happen now (QA 018). Pure apart from the injected dependencies,
// so it is unit-tested without a browser.
// Order: workout? unsaved? → wait (bounded) for saves in flight → re-check workout, saves in flight and unsaved
// (a save can fail during the wait) → reload.
// A reload that doesn't happen consumes nothing, so the user can retry.

export type ReloadOutcome = 'reloaded' | 'saving' | 'unsaved' | 'workout' | 'busy' | 'done';

export interface ReloadDeps {
  waitForWrites: (timeoutMs: number) => Promise<boolean>;
  writesInFlight: () => number;
  /** Records whose last save failed (relay 047). Read live, never from what the UI shows. */
  unsaved: () => number;
  /** True while a workout is in progress. */
  guard: () => boolean;
  /** Performs the reload. Called at most once per gate. */
  reload: () => void;
}

export function createReloadGate(deps: ReloadDeps, timeoutMs = 2000) {
  let waiting = false;
  let done = false;
  return async function safeReload(): Promise<ReloadOutcome> {
    if (done) return 'done';
    if (waiting) return 'busy';
    if (deps.guard()) return 'workout';
    if (deps.unsaved() > 0) return 'unsaved';
    waiting = true;
    try {
      const clear = await deps.waitForWrites(timeoutMs);
      if (deps.guard()) return 'workout';
      if (!clear || deps.writesInFlight() > 0) return 'saving';
      if (deps.unsaved() > 0) return 'unsaved';
      done = true;
      deps.reload();
      return 'reloaded';
    } finally {
      waiting = false;
    }
  };
}
