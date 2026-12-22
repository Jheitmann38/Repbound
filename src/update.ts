// App updates: service-worker registration, update checks, and applying an update safely.
//
// Why this exists (hotfix 0.3.0-alpha.3): an installed iPhone app stayed on 0.2.0 after 0.3.0-alpha.2 shipped.
// - The old code checked for a new service worker only when the page loaded. An iOS home-screen app is usually
//   resumed from memory, not reloaded, so it could go days without checking.
// - "An update is ready" was a one-shot window event. If the new worker was found before the banner listened,
//   or was still installing when registration resolved, the announcement was lost.
// - The banner was hidden while any workout was in progress, with no other sign an update was waiting.
//
// Now the state lives here (a small store), checks run on launch, on return to the foreground and when the
// device comes back online, and the waiting worker is read from the registration rather than from an event.
//
// Never touches IndexedDB. The only storage written here is two small non-personal keys: the last update check
// (localStorage) and an in-flight update marker (sessionStorage), both wrapped in try/catch.
// App code makes no network requests itself: reg.update() is the browser's own check, and the server's
// version.json is fetched by the service worker on request (CSP connect-src 'self').

import { APP_VERSION } from './version.ts';
import { onUnsavedChange, requestUnsavedAttention, unsavedCount, waitForWrites, writesInFlight } from './data/writes.ts';
import { createReloadGate, type ReloadOutcome } from './reloadGate.ts';
import { classifyControllerChange, createCheckCoalescer, diagnose, restoreWithRetry, runRepair, waitBounded, type RepairBlock } from './updateLogic.ts';

export type CheckResult = 'up-to-date' | 'update-ready' | 'restart-needed' | 'server-newer' | 'install-failed' | 'offline' | 'timeout' | 'error' | 'unsupported';

export interface BuildInfo {
  version: string;
  build?: string;
}

export interface UpdateMessage {
  kind: 'success' | 'info' | 'error';
  text: string;
}

export interface UpdateState {
  supported: boolean;
  registered: boolean;
  /** Page is controlled by a service worker (offline shell active). */
  controlled: boolean;
  /** A new version has installed and is waiting to be applied. */
  waiting: boolean;
  installing: boolean;
  /** Version and build this page is running: read once, from the worker that served it. Not changed by a later controller change. */
  installed: BuildInfo;
  /** Version and build of the worker that controls the page now (another tab may have installed a newer one). */
  controller?: BuildInfo;
  server?: BuildInfo & { at: string };
  lastCheck?: { at: string; result: CheckResult; detail?: string };
  lastSuccessfulCheck?: string;
  busy?: 'checking' | 'applying';
  message?: UpdateMessage;
  /** An update (or restart) is ready but the reload was held back (a save still in flight, or a workout started). */
  restartPending?: boolean;
}

const LAST_CHECK_KEY = 'repbound.update.lastCheck';
const LAST_OK_KEY = 'repbound.update.lastSuccess';
const PENDING_KEY = 'repbound.update.pending';
const RELOAD_KEY = 'repbound.update.reloadAt';

export const TIMEOUTS = { update: 15_000, install: 30_000, message: 8_000, activate: 10_000, register: 10_000 };
/** Automatic checks on resume are skipped if one ran within this window. */
export const AUTO_CHECK_MIN_GAP = 60_000;

const store = {
  get: (k: string, s: Storage | undefined) => {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null, s: Storage | undefined) => {
    try {
      if (v === null) s?.removeItem(k);
      else s?.setItem(k, v);
    } catch {
      /* storage unavailable: nothing to persist */
    }
  },
};
const local = () => (typeof localStorage === 'undefined' ? undefined : localStorage);
const session = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);

function readJson<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

let state: UpdateState = {
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  registered: false,
  controlled: typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller,
  waiting: false,
  installing: false,
  installed: { version: APP_VERSION },
  ...(readJson<UpdateState['lastCheck']>(store.get(LAST_CHECK_KEY, local())) ? { lastCheck: readJson<UpdateState['lastCheck']>(store.get(LAST_CHECK_KEY, local())) } : {}),
  ...(store.get(LAST_OK_KEY, local()) ? { lastSuccessfulCheck: store.get(LAST_OK_KEY, local())! } : {}),
};
const listeners = new Set<() => void>();

function setState(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export const getUpdateState = (): UpdateState => state;
export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function clearUpdateMessage() {
  if (state.message) setState({ message: undefined });
}

/** True while something must not be interrupted (an active workout). Set by the app. */
let guard: () => boolean = () => false;
export function setUpdateGuard(fn: () => boolean) {
  guard = fn;
}
/** A change that couldn't be stored lives only in memory, so nothing may reload or replace the app (relay 047). */
const UNSAVED_UPDATE: UpdateMessage = { kind: 'error', text: "Your last change isn't saved on this device yet, so the update didn't start. Tap Try again on the warning, then update." };
function refuseIfUnsaved(): boolean {
  if (unsavedCount() === 0) return false;
  setState({ busy: undefined, message: UNSAVED_UPDATE });
  requestUnsavedAttention();
  return true;
}
const BLOCKED: UpdateMessage = { kind: 'info', text: 'A workout is in progress. Finish or end it first; the update will wait.' };

let reg: ServiceWorkerRegistration | undefined;

/** Parses a cache name like "repbound-0.3.0-alpha.3-0b9f2439fb0c" into version and build. */
export function parseCacheName(name: string): BuildInfo | undefined {
  const m = /^repbound-(.+)-([0-9a-f]{12})$/.exec(name);
  return m ? { version: m[1]!, build: m[2]! } : undefined;
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout:${label}`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function ask<T>(worker: ServiceWorker | null | undefined, msg: { type: string }, ms = TIMEOUTS.message): Promise<T> {
  if (!worker) return Promise.reject(new Error('no-worker'));
  return withTimeout(
    new Promise<T>((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => resolve(e.data as T);
      worker.postMessage(msg, [ch.port2]);
    }),
    ms,
    msg.type,
  );
}

/** Version and build of the worker that controls the page now. Older service workers (0.2.0) don't answer. */
async function readControllerBuild(fallbackToCaches = false): Promise<BuildInfo | undefined> {
  const ctl = navigator.serviceWorker.controller;
  if (!ctl) return undefined;
  try {
    const r = await ask<{ cache?: string }>(ctl, { type: 'GET_VERSION' }, 2_000);
    return r.cache ? parseCacheName(r.cache) : undefined;
  } catch {
    if (!fallbackToCaches) return undefined;
    try {
      const names = (await caches.keys()).map(parseCacheName).filter((x): x is BuildInfo => !!x && x.version === APP_VERSION);
      return names.length === 1 ? names[0] : undefined;
    } catch {
      return undefined; // caches unavailable
    }
  }
}

let installedRead = false;
/** The build this page runs, read once at start from the worker that served it. */
async function readInstalledBuild(): Promise<void> {
  installedRead = true;
  const info = await readControllerBuild(true);
  setState({
    installed: { version: APP_VERSION, ...(info?.version === APP_VERSION && info.build ? { build: info.build } : {}) },
    ...(info ? { controller: info } : {}),
  });
}

function syncFromRegistration() {
  if (!reg) return;
  setState({
    registered: true,
    controlled: !!navigator.serviceWorker.controller,
    waiting: !!reg.waiting && !!navigator.serviceWorker.controller,
    installing: !!reg.installing,
  });
}

/** When a worker last failed to install (any registration of this page), so a check can report it. */
let lastInstallFailure = 0;
/** A worker that became redundant without ever being kept (installed or activated) failed to install. */
const installFailed = (r: ServiceWorkerRegistration, w: ServiceWorker) => w.state === 'redundant' && r.waiting !== w && r.active !== w;

function watch(w: ServiceWorker | null, r: ServiceWorkerRegistration) {
  if (!w) return;
  let kept = false;
  w.addEventListener('statechange', () => {
    if (w.state === 'installed' || w.state === 'activated') kept = true;
    syncFromRegistration();
    // relay 057: a failed install (e.g. one shell file returned an error) must not leave a stale "registered"
    // claim. On a first install the browser drops the registration: verify it and say so honestly.
    if (!kept && installFailed(r, w)) {
      lastInstallFailure = Date.now();
      void navigator.serviceWorker.getRegistration().then(
        (live) => {
          if (!live && reg === r) forgetRegistration();
        },
        () => undefined,
      );
    }
  });
}

/** Waits for w to install. Rejects with "install-failed" if it becomes redundant instead (relay 057). */
function waitForInstall(r: ServiceWorkerRegistration, w: ServiceWorker | null): Promise<void> {
  if (!w) return Promise.resolve();
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      const done = () => {
        if (w.state === 'installed' || w.state === 'activated' || r.waiting === w || r.active === w) {
          w.removeEventListener('statechange', done);
          resolve();
        } else if (w.state === 'redundant') {
          w.removeEventListener('statechange', done);
          reject(new Error('install-failed'));
        }
      };
      w.addEventListener('statechange', done);
      done();
    }),
    TIMEOUTS.install,
    'install',
  );
}

function record(result: CheckResult, detail?: string) {
  const at = new Date().toISOString();
  const lastCheck = { at, result, ...(detail ? { detail } : {}) };
  store.set(LAST_CHECK_KEY, JSON.stringify(lastCheck), local());
  const ok = result === 'up-to-date' || result === 'update-ready' || result === 'server-newer';
  if (ok) store.set(LAST_OK_KEY, at, local());
  setState({ lastCheck, ...(ok ? { lastSuccessfulCheck: at } : {}) });
}

async function readServer(): Promise<BuildInfo | undefined> {
  const w = navigator.serviceWorker.controller ?? reg?.active ?? reg?.waiting;
  const r = await ask<{ ok: boolean; version?: string; build?: string }>(w, { type: 'CHECK_SERVER' });
  if (r.ok && r.version && r.build) {
    const server = { version: r.version, build: r.build, at: new Date().toISOString() };
    setState({ server });
    return server;
  }
  return undefined;
}

const MESSAGES: Record<CheckResult, UpdateMessage> = {
  'up-to-date': { kind: 'success', text: 'You have the latest version.' },
  'update-ready': { kind: 'info', text: 'An update is ready to install.' },
  'restart-needed': { kind: 'info', text: 'A newer version is already installed on this device. Tap Restart to use it.' },
  // Shared by a failed update and a failed first install, so it promises nothing about offline use (relay 059):
  // after a failed first install the app has no offline copy at all.
  'install-failed': { kind: 'error', text: "The download didn't finish, so nothing was installed. Stay online and tap Check for updates again later." },
  'server-newer': { kind: 'info', text: 'A newer version is on the server but hasn\'t downloaded yet. Use "Force update and restart".' },
  offline: { kind: 'error', text: "You're offline. Connect to the internet and try again." },
  timeout: { kind: 'error', text: 'The update check timed out. Try again on a better connection.' },
  error: { kind: 'error', text: "The update check didn't work. Try again, or close and reopen the app." },
  unsupported: { kind: 'error', text: "This browser doesn't support app updates in the background." },
};

let lastAuto = 0;

const CHECK_ERRORS: CheckResult[] = ['install-failed', 'offline', 'timeout', 'error', 'unsupported'];
const STALE_UI: UpdateMessage = { kind: 'info', text: 'A newer version was installed in another window. Tap Restart to use it. Nothing restarts by itself.' };

async function runCheck(): Promise<CheckResult> {
  let result: CheckResult;
  let detail: string | undefined;
  setState({ busy: 'checking' });
  try {
    if (!state.supported) result = 'unsupported';
    else if (typeof navigator.onLine === 'boolean' && !navigator.onLine) result = 'offline';
    else {
      const started = Date.now();
      // Registration may still be starting (or may have failed): wait for it, bounded, instead of reporting an error.
      const r = await ensureRegistration();
      if (!r) {
        result = lastInstallFailure >= started ? 'install-failed' : 'error';
        detail = 'service worker not registered';
      } else {
        try {
          // Catch the new worker even if its install fails before update() resolves (fast failures).
          let found: ServiceWorker | null = r.installing;
          const onFound = () => (found = r.installing ?? found);
          r.addEventListener('updatefound', onFound);
          try {
            await withTimeout(r.update(), TIMEOUTS.update, 'update');
            await new Promise((res) => setTimeout(res, 50)); // let a queued "updatefound" arrive
          } finally {
            r.removeEventListener('updatefound', onFound);
          }
          syncFromRegistration();
          await waitForInstall(r, found ?? r.installing);
          syncFromRegistration();
          const server = await readServer().catch(() => undefined);
          const controller = await readControllerBuild();
          if (controller) setState({ controller });
          result = diagnose({ waiting: !!r.waiting && !!navigator.serviceWorker.controller, page: state.installed, ...(controller ? { controller } : {}), ...(server ? { server } : {}) });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          detail = msg.slice(0, 120);
          // A first install that fails removes the registration, so update() itself may fail: still an install failure.
          result = msg === 'install-failed' || lastInstallFailure >= started ? 'install-failed' : msg.startsWith('timeout') ? 'timeout' : !navigator.onLine ? 'offline' : 'error';
        }
      }
    }
  } finally {
    setState({ busy: undefined });
  }
  record(result, detail);
  if (result === 'restart-needed') setState({ restartPending: true, ...(state.message ? {} : { message: STALE_UI }) });
  // A check that worked clears an earlier check's error, even when nobody is looking at the result.
  if (!CHECK_ERRORS.includes(result) && CHECK_ERRORS.some((k) => MESSAGES[k] === state.message)) setState({ message: undefined });
  return result;
}

/**
 * Ask the browser for a new service worker, wait for it to install, and read the server's version.
 * One check at a time: a manual check that joins a silent one clears stale messages and shows the final result.
 */
export const checkForUpdates = createCheckCoalescer<CheckResult>(runCheck, {
  manualStart: () => setState({ busy: 'checking', message: undefined }),
  // While the worker is still missing, a failed check keeps the offline warning instead of a generic error.
  announce: (result) => setState({ message: registrationLost && CHECK_ERRORS.includes(result) ? REGISTRATION_LOST : MESSAGES[result] }),
});

function autoCheck() {
  // After a failed restore, try again on every chance (back online, back in the foreground), not once a minute.
  if (!registrationLost && Date.now() - lastAuto < AUTO_CHECK_MIN_GAP) return;
  lastAuto = Date.now();
  void checkForUpdates({ silent: true });
}

interface Pending {
  fromVersion: string;
  fromBuild?: string;
  at: number;
  mode: 'apply' | 'repair';
}

let applying = false;

/** Activates the waiting version and reloads once. Refuses during a workout. */
export async function applyUpdate(): Promise<boolean> {
  if (guard()) {
    setState({ message: BLOCKED });
    return false;
  }
  if (refuseIfUnsaved()) return false; // checked before the new version is activated
  const w = reg?.waiting;
  if (!w) {
    setState({ message: { kind: 'info', text: 'No update is waiting. Check for updates first.' } });
    return false;
  }
  const pending: Pending = { fromVersion: APP_VERSION, ...(state.installed.build ? { fromBuild: state.installed.build } : {}), at: Date.now(), mode: 'apply' };
  store.set(PENDING_KEY, JSON.stringify(pending), session());
  applying = true;
  setState({ busy: 'applying', message: { kind: 'info', text: 'Installing the update…' } });
  const changed = new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
  w.postMessage({ type: 'SKIP_WAITING' });
  w.postMessage('SKIP_WAITING'); // understood by 0.1.0–0.3.0-alpha.2 workers too
  try {
    await withTimeout(changed, TIMEOUTS.activate, 'activate');
  } catch {
    applying = false;
    store.set(PENDING_KEY, null, session());
    setState({ busy: undefined, message: { kind: 'error', text: "The update didn't start. Close the app completely and reopen it, then try again." } });
    return false;
  }
  const outcome = await reloadOnce(true);
  if (outcome !== 'reloaded') applying = false; // held (unsaved change, workout): a later controller change is followed again
  return outcome === 'reloaded';
}

const REPAIR_HELD: Record<RepairBlock, UpdateMessage> = {
  workout: { kind: 'info', text: 'A workout started, so the update stopped. Nothing was removed and the app still opens offline. Try again after the workout.' },
  saving: { kind: 'info', text: 'Still saving your last change, so the update stopped. Nothing was removed and the app still opens offline. Try again in a moment.' },
  unsaved: UNSAVED_UPDATE,
};
const REPAIR_FAILED: UpdateMessage = { kind: 'error', text: "The update didn't start. Keep the app open while online and try again." };
/** Shown while the page has no service-worker registration after a stopped repair (relay 053). */
const REGISTRATION_LOST: UpdateMessage = { kind: 'error', text: 'The update stopped. The app may not reopen offline. Keep it open, reconnect and tap Check for updates.' };
/** True after a stopped repair couldn't register the worker again. Cleared only once a real registration is active. */
let registrationLost = false;

/** Live reasons not to remove or reload anything right now. */
function blockedNow(): RepairBlock | null {
  if (guard()) return 'workout';
  if (unsavedCount() > 0) return 'unsaved';
  if (writesInFlight() > 0) return 'saving';
  return null;
}

/**
 * Check, then apply whatever is available. If the server is newer but the browser never produced a new service
 * worker, unregister it and reload so the next load registers from scratch. IndexedDB (all workouts, settings,
 * XP sources) is never touched. Only done after the server answered, so the reload is known to work online.
 * Workout and saves are re-checked after the server check, after unregistering and in the reload gate; if anything
 * changed, the worker is registered again and nothing reloads (relay 051).
 */
export async function forceUpdate(): Promise<boolean> {
  if (guard()) {
    setState({ message: BLOCKED });
    return false;
  }
  if (refuseIfUnsaved()) return false;
  const r = await checkForUpdates();
  // The check can take seconds: a workout can start or a save can fail meanwhile.
  if (guard()) {
    setState({ busy: undefined, message: REPAIR_HELD.workout });
    return false;
  }
  if (refuseIfUnsaved()) return false;
  if (r === 'update-ready') return applyUpdate();
  if (r === 'restart-needed') return restartApp(); // already installed by another tab: a plain restart, no repair
  // relay 057: the new worker failed to install. A repair would remove the working worker and reload into a
  // version that can't install either, so nothing is removed; the check already said to try again later.
  if (r === 'install-failed') return false;
  if (r !== 'server-newer' || !reg || !state.server) return false;

  const registration = reg;
  setState({ busy: 'applying', message: { kind: 'info', text: 'Downloading the new version…' } });
  const res = await runRepair({
    blocked: blockedNow,
    waitForWrites,
    unregister: () => registration.unregister(),
    restore: () =>
      restoreWithRetry(async () => {
        forgetRegistration();
        const again = await register();
        if (!again) throw new Error('register failed');
        await waitForActive(again);
      }),
    setMarker: () => {
      const pending: Pending = { fromVersion: APP_VERSION, ...(state.installed.build ? { fromBuild: state.installed.build } : {}), at: Date.now(), mode: 'repair' };
      store.set(PENDING_KEY, JSON.stringify(pending), session());
    },
    clearMarker: () => store.set(PENDING_KEY, null, session()),
    reload: () => reloadRaw(true),
  });
  if (res.outcome === 'reloaded') return true;
  const block = res.outcome === 'workout' || res.outcome === 'saving' || res.outcome === 'unsaved' ? res.outcome : undefined;
  if (res.touched && !res.restored) {
    // The worker is gone and couldn't be put back: say so plainly, drop stale references, recover on the next
    // check, reconnect or return to the app. Nothing reloads; the workout and any save warning stay as they are.
    registrationLost = true;
    forgetRegistration();
    setState({ busy: undefined, message: REGISTRATION_LOST });
  } else setState({ busy: undefined, message: block ? REPAIR_HELD[block] : REPAIR_FAILED });
  if (block === 'unsaved') requestUnsavedAttention(); // the save warning comes back separately
  return false;
}

const SAVING: UpdateMessage = { kind: 'info', text: "Still saving your last change, so the app didn't restart yet. Nothing was lost. Tap Restart in a moment to finish." };
const UNSAVED_HOLD: UpdateMessage = { kind: 'info', text: "Your last change isn't saved on this device yet, so the app didn't restart. Keep the app open, tap Try again on the warning, then Restart." };
const SAVED_NOW: UpdateMessage = { kind: 'info', text: 'Your change is saved now. Tap Restart to finish.' };
const WORKOUT_HOLD: UpdateMessage = { kind: 'info', text: 'A workout started, so the restart is on hold. It finishes after you finish or end the workout.' };

/** One gate per page: waits for saves in flight, re-checks the workout guard and live saves, then reloads at most once. */
const gate = createReloadGate({
  waitForWrites,
  writesInFlight,
  unsaved: unsavedCount,
  guard: () => guard(),
  reload: () => {
    // Only now are the loop-guard flags consumed: a held-back reload can be retried.
    reloaded = true;
    store.set(RELOAD_KEY, String(Date.now()), session());
    location.reload();
  },
});

function held(outcome: ReloadOutcome) {
  if (outcome === 'saving') setState({ busy: undefined, restartPending: true, message: SAVING });
  if (outcome === 'workout') setState({ busy: undefined, restartPending: true, message: WORKOUT_HOLD });
  if (outcome === 'unsaved') {
    setState({ busy: undefined, restartPending: true, message: UNSAVED_HOLD });
    requestUnsavedAttention();
  }
}

// When a retry stores everything, say so, but never reload by itself: the person taps Restart (relay 047).
onUnsavedChange((count) => {
  if (count === 0 && (state.message === UNSAVED_HOLD || state.message === UNSAVED_UPDATE)) setState({ message: state.restartPending ? SAVED_NOW : undefined });
});

/** Plain reload (same version), also used to finish a held-back update. Refuses during a workout. */
export async function restartApp(): Promise<boolean> {
  if (guard()) {
    setState({ message: { kind: 'info', text: 'A workout is in progress. Finish or end it before restarting.' } });
    return false;
  }
  const outcome = await gate();
  held(outcome);
  return outcome === 'reloaded';
}

/** Reload at most once per page, and never twice within 10 seconds across reloads (no loops). */
let reloaded = false;
async function reloadRaw(force = false): Promise<ReloadOutcome | 'skipped'> {
  if (reloaded) return 'skipped';
  const last = Number(store.get(RELOAD_KEY, session()) ?? 0);
  if (!force && Date.now() - last < 10_000) return 'skipped';
  return gate();
}
async function reloadOnce(force = false): Promise<ReloadOutcome | 'skipped'> {
  const outcome = await reloadRaw(force);
  if (outcome !== 'skipped') held(outcome);
  return outcome;
}

/** After a reload started by an update, report whether the version actually changed. Never retries by itself. */
function reportPending() {
  const p = readJson<Pending>(store.get(PENDING_KEY, session()));
  if (!p) return;
  store.set(PENDING_KEY, null, session());
  if (Date.now() - p.at > 120_000) return;
  const now = state.installed;
  const changed = now.version !== p.fromVersion || (!!now.build && !!p.fromBuild && now.build !== p.fromBuild);
  const offlineReady = !!navigator.serviceWorker.controller;
  setState({
    message: changed
      ? offlineReady
        ? { kind: 'success', text: `Updated to ${now.version}${now.build ? ` (${now.build})` : ''}. Your data is unchanged.` }
        : { kind: 'info', text: `Updated to ${now.version}. Your data is unchanged. Offline use is still being set up: keep the app open while online, then tap Check for updates.` }
      : { kind: 'error', text: `Still on ${now.version}. The update didn't apply. Close the app completely, reopen it and try again.` },
  });
}

let swUrl = './sw.js';
let regPromise: Promise<ServiceWorkerRegistration | undefined> | undefined;
const adopted = new WeakSet<ServiceWorkerRegistration>();

/** Makes r the page's registration and follows its workers (once per registration object). */
function adopt(r: ServiceWorkerRegistration) {
  reg = r;
  syncFromRegistration();
  if (adopted.has(r)) return;
  adopted.add(r);
  watch(r.installing, r);
  watch(r.waiting, r);
  r.addEventListener('updatefound', () => {
    watch(r.installing, r);
    syncFromRegistration();
  });
}

/** Starts registration if it hasn't started, or starts it again after a failure. Never rejects. */
function register(): Promise<ServiceWorkerRegistration | undefined> {
  if (regPromise) return regPromise;
  const p = navigator.serviceWorker.register(swUrl, { scope: './' }).then(
    (r) => {
      adopt(r);
      return r;
    },
    (e: unknown) => {
      if (regPromise === p) regPromise = undefined; // a later check may try again
      setState({ registered: false });
      record('error', e instanceof Error ? e.message.slice(0, 120) : 'register failed');
      return undefined;
    },
  );
  regPromise = p;
  return p;
}

/** Drops references to a registration that may no longer exist, so nothing reuses it. */
function forgetRegistration() {
  reg = undefined;
  regPromise = undefined;
  setState({ registered: false, waiting: false, installing: false });
}

/** Resolves once r has an active worker (so the app can open offline), bounded. */
function waitForActive(r: ServiceWorkerRegistration): Promise<void> {
  if (r.active) return Promise.resolve();
  const w = r.installing ?? r.waiting;
  if (!w) return Promise.reject(new Error('no-worker'));
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      const done = () => {
        if (r.active || w.state === 'activated') resolve();
        else if (w.state === 'redundant') reject(new Error('worker-redundant'));
      };
      w.addEventListener('statechange', done);
      done();
    }),
    TIMEOUTS.install,
    'install',
  );
}

/**
 * The live registration, verified with the browser (a held reference may have been unregistered), waiting
 * (bounded) if it is still starting, and registering again if it is missing or the last attempt failed.
 */
async function ensureRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!initialized) return undefined;
  if (reg) {
    const live = await navigator.serviceWorker.getRegistration().catch(() => undefined);
    if (live) {
      if (live !== reg) adopt(live);
      if (!registrationLost) return live;
    } else forgetRegistration(); // stale: unregistered under us
  }
  const r = reg ?? (await waitBounded(register(), TIMEOUTS.register));
  if (!r) return undefined;
  if (registrationLost) {
    // Recovered only when a worker is active again, so the app really opens offline.
    try {
      await waitForActive(r);
    } catch {
      return undefined;
    }
    registrationLost = false;
    if (state.message === REGISTRATION_LOST) setState({ message: undefined });
  }
  if (!installedRead) await readInstalledBuild(); // registration recovered after an earlier failure
  return r;
}

let initialized = false;

/** A controller change this page didn't ask for: another tab updated, or this page was controlled for the first time. */
async function followControllerChange(hadController: boolean) {
  const controller = await readControllerBuild();
  if (controller) setState({ controller });
  const kind = classifyControllerChange(hadController, state.installed, controller);
  if (kind === 'initial' && controller?.version === APP_VERSION && !state.installed.build && controller.build) {
    setState({ installed: { version: APP_VERSION, build: controller.build } });
  }
  // The page keeps running older files: offer a plain Restart (through the reload gate). Never navigate by itself,
  // and never suggest "Force update": the newer version is already installed.
  if (kind === 'newer-build' || kind === 'newer-version') setState({ restartPending: true, message: STALE_UI });
}

/** Registers the service worker and starts automatic checks (launch, foreground resume, back online). */
export function initUpdates(url = './sw.js') {
  if (!state.supported || location.protocol === 'file:') return;
  swUrl = url;
  initialized = true;
  const sw = navigator.serviceWorker;
  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    const before = hadController;
    hadController = !!sw.controller;
    syncFromRegistration();
    // Our own "Update now" reloads through applyUpdate. Anything else only shows a notice (relay 051).
    if (!applying) void followControllerChange(before);
  });
  const start = () => {
    void register().then(async (r) => {
      if (!r) return;
      await readInstalledBuild();
      reportPending();
      lastAuto = Date.now();
      void checkForUpdates({ silent: true });
    });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoCheck();
  });
  window.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) autoCheck();
  });
  window.addEventListener('online', () => autoCheck());
}

/** Plain-text diagnostics without personal data: versions, worker state, check times, display mode, browser. */
export function diagnostics(extra: Record<string, string> = {}): string {
  const s = state;
  const standalone =
    (typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const lines = [
    'Repbound diagnostics',
    `Installed: ${s.installed.version} (build ${s.installed.build ?? 'unknown'})`,
    `Controlling worker: ${s.controller ? `${s.controller.version} (build ${s.controller.build ?? 'unknown'})` : 'unknown'}`,
    `Server: ${s.server ? `${s.server.version} (build ${s.server.build}) at ${s.server.at}` : 'not checked'}`,
    `Service worker: ${swStatusText(s)}`,
    `Controlled: ${s.controlled ? 'yes' : 'no'} · waiting: ${s.waiting ? 'yes' : 'no'} · installing: ${s.installing ? 'yes' : 'no'}`,
    `Last check: ${s.lastCheck ? `${s.lastCheck.at} ${s.lastCheck.result}${s.lastCheck.detail ? ` (${s.lastCheck.detail})` : ''}` : 'never'}`,
    `Last successful check: ${s.lastSuccessfulCheck ?? 'never'}`,
    `Display: ${standalone ? 'home-screen app' : 'browser tab'} · online: ${navigator.onLine ? 'yes' : 'no'}`,
    ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
    `Browser: ${navigator.userAgent}`,
    `Generated: ${new Date().toISOString()}`,
  ];
  return lines.join('\n');
}

export function swStatusText(s: UpdateState): string {
  if (!s.supported) return 'not supported';
  if (!s.registered) return 'not registered';
  if (s.waiting) return 'update waiting';
  if (s.installing) return 'installing update';
  return s.controlled ? 'active' : 'registered, not controlling yet';
}
