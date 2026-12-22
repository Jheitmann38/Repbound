import { useEffect, useState } from 'react';
import { useStore } from '../data/store.tsx';
import { activeSession } from '../domain/session.ts';
import { checkForUpdates, diagnostics, forceUpdate, restartApp, swStatusText } from '../update.ts';
import { Card, Screen } from './common.tsx';
import { useUpdate } from './useUpdate.ts';

// Hidden developer menu (five taps on the version number in Settings). Not linked from navigation.
// Update tools only. Nothing here deletes, resets or exports user data.

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : 'Never');

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older iOS: select a temporary text area and copy.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/**
 * Tap-burst guard (relay 067, hold fix 071). The menu opens on the fifth quick tap on the version number, so a sixth
 * tap can land on this screen as it appears, maybe on Restart. After a tap entry the menu is guarded: every tap and
 * click anywhere is swallowed, wherever it lands and however the page scrolls or moves. It arms only once no finger or
 * mouse button is down AND nothing has been pressed, released or clicked for DEV_QUIET_MS. Then the screen works
 * normally. Opening the menu any other way (a link, the address) needs no pause.
 *
 * 071 (Grok F-070-1): a press begun while guarded and held past the quiet time used to arm the menu mid-press, so its
 * release clicked the button under it. Now:
 * - The menu never arms while any press is down (several fingers included). Each release restarts the quiet time.
 * - A press that began while guarded can never act on release, even if the menu armed in between (after a lost
 *   release, lost focus or the app going to the background): its pointer click is swallowed. Only a press that
 *   begins after arming acts.
 * - No stuck menu: a cancelled press (pointercancel/touchcancel, e.g. the page scrolled), lost focus, the page being
 *   hidden, a mouse moving with no button down, or a new first touch clear presses whose release we never saw.
 * - Keyboard clicks (detail 0) are swallowed only while guarded; after arming they always work.
 */
export const DEV_QUIET_MS = 800;
let tapEntryAt = 0;
/** Called by the version-number taps when they open this menu. */
export function noteDevTapEntry() {
  tapEntryAt = Date.now();
}
const GUARD_EVENTS = [
  'pointerdown',
  'pointerup',
  'pointercancel',
  'pointermove',
  'touchstart',
  'touchend',
  'touchcancel',
  'mousedown',
  'mouseup',
  'mousemove',
  'click',
  'dblclick',
  'contextmenu',
] as const;
function useTapBurstGuard(): boolean {
  // The clock is read once, here. The effect starts from this same decision (Grok G-074-1): reading the clock again
  // could see the quiet time end between render and effect, leave the guard off and the "locked" hint and
  // aria-disabled stuck. If the quiet time ran out in that gap, the guard below arms at once (timer 0), still only
  // once no press is down.
  const [armed, setArmed] = useState(() => Date.now() - tapEntryAt >= DEV_QUIET_MS);
  useEffect(() => {
    let isArmed = armed; // the first render's decision; the effect runs once, on mount
    if (isArmed) return; // opened by link or address: nothing to guard
    // Presses down now, for arming (any press holds the guard).
    const down = new Map<number, string>(); // pointer id -> pointer type
    let touches = 0;
    let mouseDown = false;
    // Presses that began while guarded and are not released yet: their release must never act.
    const tainted = new Map<number, string>();
    let mouseTainted = false;
    let swallowClick = false; // the next pointer click is the release of a press begun while guarded
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pressed = () => down.size > 0 || touches > 0 || mouseDown;
    const arm = () => {
      if (isArmed || pressed()) return; // still pressed: its release restarts the quiet time
      isArmed = true;
      tapEntryAt = 0;
      setArmed(true);
    };
    const restart = (ms = DEV_QUIET_MS) => {
      if (isArmed) return;
      clearTimeout(timer);
      timer = setTimeout(arm, ms);
    };
    const dropType = (m: Map<number, string>, keep: (type: string) => boolean) => {
      for (const [id, type] of m) if (!keep(type)) m.delete(id);
    };
    /** Forget presses whose release we never saw (for arming only; their release is still swallowed). */
    const clearDown = () => {
      down.clear();
      touches = 0;
      mouseDown = false;
      restart();
    };
    const swallow = (e: Event) => {
      e.preventDefault(); // no link navigation or context menu
      e.stopPropagation(); // no button handler
    };
    const onEvent = (e: Event) => {
      switch (e.type) {
        case 'click':
        case 'dblclick':
        case 'contextmenu': {
          if (!isArmed) {
            swallow(e);
            restart();
          } else if (swallowClick && (e as MouseEvent).detail !== 0) {
            swallow(e); // the release of a press begun while guarded
          } else if (e.type === 'contextmenu' && (tainted.size > 0 || mouseTainted)) {
            swallow(e); // a long press begun while guarded
          }
          return;
        }
        case 'pointerdown': {
          const pe = e as PointerEvent;
          // A primary pointer is a first contact: an earlier pointer of that type still held is a lost release.
          if (pe.isPrimary) {
            dropType(down, (t) => t !== pe.pointerType);
            dropType(tainted, (t) => t !== pe.pointerType);
          }
          down.set(pe.pointerId, pe.pointerType);
          if (!isArmed) tainted.set(pe.pointerId, pe.pointerType);
          if (isArmed && tainted.size === 0 && !mouseTainted) swallowClick = false; // a deliberate new press
          break;
        }
        case 'pointerup':
        case 'pointercancel': {
          const id = (e as PointerEvent).pointerId;
          down.delete(id);
          if (tainted.delete(id) && e.type === 'pointerup') swallowClick = true;
          break;
        }
        case 'touchstart':
        case 'touchend':
        case 'touchcancel':
          touches = (e as TouchEvent).touches.length;
          if (touches === 0) dropType(down, (t) => t === 'mouse'); // no finger is down
          break;
        case 'mousedown':
          mouseDown = true;
          if (!isArmed) mouseTainted = true;
          break;
        case 'mouseup':
          mouseDown = false;
          if (mouseTainted) {
            mouseTainted = false;
            swallowClick = true;
          }
          break;
        case 'pointermove':
        case 'mousemove': {
          // Only a mouse moving with no button down tells us anything: it recovers a release we never saw.
          const pe = e as PointerEvent;
          const isMouse = e.type === 'mousemove' || pe.pointerType === 'mouse';
          if (isMouse && pe.buttons === 0 && (mouseDown || mouseTainted || [...down.values(), ...tainted.values()].includes('mouse'))) {
            mouseDown = false;
            mouseTainted = false;
            dropType(down, (t) => t !== 'mouse');
            dropType(tainted, (t) => t !== 'mouse');
            restart();
          }
          return; // movement alone doesn't extend the quiet time
        }
      }
      restart();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') clearDown();
    };
    restart(Math.max(0, DEV_QUIET_MS - (Date.now() - tapEntryAt)));
    for (const t of GUARD_EVENTS) window.addEventListener(t, onEvent, { capture: true });
    window.addEventListener('blur', clearDown);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      clearTimeout(timer);
      for (const t of GUARD_EVENTS) window.removeEventListener(t, onEvent, { capture: true });
      window.removeEventListener('blur', clearDown);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);
  return armed;
}

export function DeveloperScreen() {
  const armed = useTapBurstGuard();
  const u = useUpdate();
  const { data } = useStore();
  const inSession = !!activeSession(data.sessions);
  const [copied, setCopied] = useState<string | null>(null);
  const busy = !!u.busy;
  const rows: [string, string][] = [
    ['Installed version', u.installed.version],
    ['Installed build', u.installed.build ?? 'Unknown'],
    ['Controlling worker', u.controller ? `${u.controller.version} (${u.controller.build ?? 'unknown'})` : 'Unknown'],
    ['Latest on server', u.server ? `${u.server.version} (${u.server.build})` : 'Not checked yet'],
    ['Service worker', swStatusText(u)],
    ['Last check', u.lastCheck ? `${fmt(u.lastCheck.at)} · ${u.lastCheck.result}` : 'Never'],
    ['Last successful check', fmt(u.lastSuccessfulCheck)],
  ];
  return (
    <Screen title="Developer" back="settings">
      <div className="stack" data-testid="dev-menu" data-armed={armed ? 'yes' : 'no'}>
        {!armed && (
          <p className="hint" role="status">
            Buttons turn on once you stop tapping.
          </p>
        )}
        <Card>
          <h2>App version</h2>
          <dl className="kv">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd data-testid={`dev-${k.toLowerCase().replace(/\s+/g, '-')}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {u.message && (
            <p className={`dev-msg ${u.message.kind}`} role={u.message.kind === 'error' ? 'alert' : 'status'}>
              {u.message.text}
            </p>
          )}
          {inSession && <p className="hint">A workout is in progress. Update and restart are paused until you finish or end it.</p>}
        </Card>

        <Card>
          <h2>Updates</h2>
          <div className="stack sm">
            <button className="btn" disabled={busy} aria-disabled={!armed || undefined} onClick={() => void checkForUpdates()}>
              {u.busy === 'checking' ? 'Checking…' : 'Check for updates'}
            </button>
            <button className="btn primary" disabled={busy || inSession} aria-disabled={!armed || undefined} onClick={() => void forceUpdate()}>
              {u.busy === 'applying' ? 'Updating…' : 'Force update and restart'}
            </button>
            <button className="btn ghost" disabled={busy || inSession} aria-disabled={!armed || undefined} onClick={() => void restartApp()}>
              Restart app
            </button>
          </div>
          <p className="hint">Updating replaces only the app files. Your workouts, settings, XP and backups stay on this device untouched.</p>
        </Card>

        <Card>
          <h2>Diagnostics</h2>
          <p className="muted">Versions, update status and browser type only. No workouts, names or settings.</p>
          <button
            className="btn ghost"
            aria-disabled={!armed || undefined}
            onClick={async () => {
              const ok = await copyText(diagnostics({ 'Workout in progress': inSession ? 'yes' : 'no' }));
              setCopied(ok ? 'Diagnostics copied.' : "Couldn't copy. Take a screenshot of this screen instead.");
            }}
          >
            Copy diagnostics
          </button>
          {copied && (
            <p className="hint" role="status">
              {copied}
            </p>
          )}
        </Card>
      </div>
    </Screen>
  );
}
