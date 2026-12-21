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

export type CheckResult = 'up-to-date' | 'update-ready' | 'server-newer' | 'offline' | 'timeout' | 'error' | 'unsupported';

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
  /** Running version, and the build ID of the shell cache that controls the page (when known). */
  installed: BuildInfo;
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

export const TIMEOUTS = { update: 15_000, install: 30_000, message: 8_000, activate: 10_000 };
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

/** Build ID of the shell that controls this page. Older service workers (0.2.0) don't answer, so fall back to the cache list. */
async function readInstalledBuild(): Promise<void> {
  const ctl = navigator.serviceWorker.controller;
  let info: BuildInfo | undefined;
  try {
    const r = await ask<{ cache?: string }>(ctl, { type: 'GET_VERSION' }, 2_000);
    if (r.cache) info = parseCacheName(r.cache);
  } catch {
    try {
      const names = (await caches.keys()).map(parseCacheName).filter((x): x is BuildInfo => !!x && x.version === APP_VERSION);
      if (names.length === 1) info = names[0];
    } catch {
      /* caches unavailable */
    }
  }
  setState({ installed: { version: APP_VERSION, ...(info?.version === APP_VERSION && info.build ? { build: info.build } : {}) } });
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

function watch(w: ServiceWorker | null) {
  w?.addEventListener('statechange', () => syncFromRegistration());
}

function waitForInstall(r: ServiceWorkerRegistration): Promise<void> {
  const w = r.installing;
  if (!w) return Promise.resolve();
  return withTimeout(
    new Promise<void>((resolve) => {
      const done = () => {
        if (w.state === 'installed' || w.state === 'activated' || w.state === 'redundant') {
          w.removeEventListener('statechange', done);
          resolve();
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
  'server-newer': { kind: 'info', text: 'A newer version is on the server but hasn\'t downloaded yet. Use "Force update and restart".' },
  offline: { kind: 'error', text: "You're offline. Connect to the internet and try again." },
  timeout: { kind: 'error', text: 'The update check timed out. Try again on a better connection.' },
  error: { kind: 'error', text: "The update check didn't work. Try again, or close and reopen the app." },
  unsupported: { kind: 'error', text: "This browser doesn't support app updates in the background." },
};

let lastAuto = 0;
let inFlight: Promise<CheckResult> | undefined;

/** Ask the browser for a new service worker, wait for it to install, and read the server's version. */
export function checkForUpdates(opts: { silent?: boolean } = {}): Promise<CheckResult> {
  if (inFlight) return inFlight;
  inFlight = (async (): Promise<CheckResult> => {
    let result: CheckResult;
    let detail: string | undefined;
    if (!state.supported) result = 'unsupported';
    else if (typeof navigator.onLine === 'boolean' && !navigator.onLine) result = 'offline';
    else if (!reg) result = 'error';
    else {
      setState({ busy: 'checking', ...(opts.silent ? {} : { message: undefined }) });
      try {
        await withTimeout(reg.update(), TIMEOUTS.update, 'update');
        syncFromRegistration();
        await waitForInstall(reg);
        syncFromRegistration();
        const server = await readServer().catch(() => undefined);
        if (reg.waiting && navigator.serviceWorker.controller) result = 'update-ready';
        else if (server && (server.version !== APP_VERSION || (state.installed.build && server.build !== state.installed.build))) result = 'server-newer';
        else result = 'up-to-date';
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        detail = msg.slice(0, 120);
        result = msg.startsWith('timeout') ? 'timeout' : !navigator.onLine ? 'offline' : 'error';
      } finally {
        setState({ busy: undefined });
      }
    }
    record(result, detail);
    if (!opts.silent) setState({ message: MESSAGES[result] });
    return result;
  })().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

function autoCheck() {
  if (Date.now() - lastAuto < AUTO_CHECK_MIN_GAP) return;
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

/**
 * Check, then apply whatever is available. If the server is newer but the browser never produced a new
 * service worker, re-register from scratch: only the app-shell caches ("repbound-*") are removed. IndexedDB
 * (all workouts, settings, XP sources) is never touched. Only done after the server answered, so the reload
 * is known to work online.
 */
export async function forceUpdate(): Promise<boolean> {
  if (guard()) {
    setState({ message: BLOCKED });
    return false;
  }
  if (refuseIfUnsaved()) return false;
  const r = await checkForUpdates();
  if (refuseIfUnsaved()) return false; // a save can fail while checking; checked again before anything is removed
  if (r === 'update-ready') return applyUpdate();
  if (r === 'server-newer' && reg && state.server) {
    const pending: Pending = { fromVersion: APP_VERSION, ...(state.installed.build ? { fromBuild: state.installed.build } : {}), at: Date.now(), mode: 'repair' };
    store.set(PENDING_KEY, JSON.stringify(pending), session());
    setState({ busy: 'applying', message: { kind: 'info', text: 'Downloading the new version…' } });
    try {
      await reg.unregister();
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('repbound-')).map((n) => caches.delete(n)));
    } catch {
      /* fall through to reload; registration runs again on load */
    }
    return (await reloadOnce(true)) === 'reloaded';
  }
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
async function reloadOnce(force = false): Promise<ReloadOutcome | 'skipped'> {
  if (reloaded) return 'skipped';
  const last = Number(store.get(RELOAD_KEY, session()) ?? 0);
  if (!force && Date.now() - last < 10_000) return 'skipped';
  const outcome = await gate();
  held(outcome);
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
  setState({
    message: changed
      ? { kind: 'success', text: `Updated to ${now.version}${now.build ? ` (${now.build})` : ''}. Your data is unchanged.` }
      : { kind: 'error', text: `Still on ${now.version}. The update didn't apply. Close the app completely, reopen it and try again.` },
  });
}

/** Registers the service worker and starts automatic checks (launch, foreground resume, back online). */
export function initUpdates(swUrl = './sw.js') {
  if (!state.supported || location.protocol === 'file:') return;
  const sw = navigator.serviceWorker;
  sw.addEventListener('controllerchange', () => {
    syncFromRegistration();
    // Only follow a controller change we asked for (or another tab's "Update now"), once.
    if (!applying && state.waiting) void reloadOnce();
  });
  const start = () => {
    sw.register(swUrl, { scope: './' })
      .then(async (r) => {
        reg = r;
        syncFromRegistration();
        watch(r.installing);
        watch(r.waiting);
        r.addEventListener('updatefound', () => {
          watch(r.installing);
          syncFromRegistration();
        });
        await readInstalledBuild();
        reportPending();
        lastAuto = Date.now();
        void checkForUpdates({ silent: true });
      })
      .catch((e) => {
        setState({ registered: false });
        record('error', e instanceof Error ? e.message.slice(0, 120) : 'register failed');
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
