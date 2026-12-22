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
 * Tap-burst guard (relay 067). The menu opens on the fifth quick tap on the version number, so a sixth tap can land
 * on this screen as it appears, maybe on Restart. After a tap entry, every tap and click anywhere is swallowed until
 * taps have stopped for DEV_QUIET_MS, wherever they land and however the page scrolls or moves. Then the screen works
 * normally. Opening the menu any other way (a link, the address) needs no pause.
 */
export const DEV_QUIET_MS = 800;
let tapEntryAt = 0;
/** Called by the version-number taps when they open this menu. */
export function noteDevTapEntry() {
  tapEntryAt = Date.now();
}
const BURST_EVENTS = ['pointerdown', 'touchstart', 'mousedown', 'click'] as const;
function useTapBurstGuard(): boolean {
  const [armed, setArmed] = useState(() => Date.now() - tapEntryAt >= DEV_QUIET_MS);
  useEffect(() => {
    if (armed) return;
    const arm = () => {
      tapEntryAt = 0;
      setArmed(true);
    };
    let timer = setTimeout(arm, Math.max(0, DEV_QUIET_MS - (Date.now() - tapEntryAt)));
    const onActivity = (e: Event) => {
      if (e.type === 'click') {
        e.preventDefault(); // no link navigation
        e.stopPropagation(); // no button handler
      }
      clearTimeout(timer);
      timer = setTimeout(arm, DEV_QUIET_MS);
    };
    for (const t of BURST_EVENTS) window.addEventListener(t, onActivity, { capture: true });
    return () => {
      clearTimeout(timer);
      for (const t of BURST_EVENTS) window.removeEventListener(t, onActivity, { capture: true });
    };
  }, [armed]);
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
