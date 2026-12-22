import { useEffect, useRef, useState } from 'react';
import { useStore } from '../data/store.tsx';
import { requestPersistence, storageEstimate } from '../data/db.ts';
import { backupFileName, makeBackup, parseBackup, serializeBackup, type BackupFile, type BackupCounts } from '../domain/backup.ts';
import { emptyEquipmentProfile } from '../domain/defaults.ts';
import { EXERCISES, getExercise } from '../domain/exercises.ts';
import { nowIso, uid } from '../domain/util.ts';
import type { EquipmentProfile } from '../domain/types.ts';
import { APP_VERSION } from '../version.ts';
import { Card, Confirm, go, Icon, NumField, Screen, Segmented } from './common.tsx';
import { EquipmentEditor } from './EquipmentEditor.tsx';
import { WeeklyTargetPicker } from './Coach.tsx';
import { painFlagged, RULES_VERSION } from '../domain/coach/index.ts';
import { activeSession } from '../domain/session.ts';
import { useUpdate } from './useUpdate.ts';
import { noteDevTapEntry } from './Developer.tsx';

export function SettingsScreen() {
  const { data, updateSettings, setActiveEquipment, saveEquipment } = useStore();
  const st = data.settings;
  return (
    <Screen title="Settings">
      <div className="stack">
        <Card>
          <h2>Preferences</h2>
          <div className="setting">
            <span>Units</span>
            <Segmented label="Units" value={st.unit} onChange={(unit) => void updateSettings({ unit })} options={[{ id: 'lb', label: 'lb' }, { id: 'kg', label: 'kg' }]} />
          </div>
          <p className="hint">Changing units changes how loads are shown. Logged weights and equipment are never rewritten.</p>
          <div className="setting">
            <span>Theme</span>
            <Segmented label="Theme" value={st.theme} onChange={(theme) => void updateSettings({ theme })} options={[{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }]} />
          </div>
          <label className="setting check">
            <span>Reduce motion</span>
            <input type="checkbox" checked={st.reduceMotion} onChange={(e) => void updateSettings({ reduceMotion: e.target.checked })} />
          </label>
          <div className="field">
            <span>Workouts per week</span>
            <WeeklyTargetPicker />
          </div>
          <label className="setting">
            <span>Default rest (seconds)</span>
            <NumField label="Default rest seconds" value={st.defaultRestSec} className="tiny" onCommit={(v) => v !== undefined && void updateSettings({ defaultRestSec: v })} />
          </label>
        </Card>

        <Card>
          <h2>Equipment profiles</h2>
          <ul className="history">
            {data.equipment.map((e) => (
              <li key={e.id} className="history-item">
                <a href={`#/settings/equipment/${e.id}`} className="grow">
                  <strong>{e.name}</strong>
                  <small>{e.items.length} items{e.active ? ' · active' : ''}</small>
                </a>
                {!e.active && (
                  <button className="btn ghost sm" onClick={() => void setActiveEquipment(e.id)}>
                    Use
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="row gap">
            <button
              className="btn ghost sm"
              onClick={() => {
                const p = { ...emptyEquipmentProfile(data.equipment.length ? 'Gym' : 'Home', data.equipment.length ? 'gym' : 'home'), active: data.equipment.length === 0 };
                void saveEquipment(p); // a failed save is reported by the app banner; the profile is still editable
                go(`settings/equipment/${p.id}`);
              }}
            >
              <Icon name="plus" size={16} /> Add profile
            </button>
          </div>
          <EquipmentConfirm />
        </Card>

        <Restrictions />
        <BackupCard />

        <Card>
          <h2>Setup</h2>
          <button className="btn ghost sm" onClick={() => go('onboarding')}>
            Review setup answers
          </button>
        </Card>

        <Card>
          <h2>About, evidence and limitations</h2>
          <p className="muted">
            <VersionTaps>Repbound {APP_VERSION}</VersionTaps> · <InstalledBuild /> · Phase 3 (XP and quests) · rules {RULES_VERSION}
          </p>
          <UpdateNote />
          <ul className="small-list">
            <li>Not a medical device or a substitute for professional assessment. Stop any movement that causes pain.</li>
            <li>Exercise instructions are original draft text pending expert review.</li>
            <li>The coach uses simple, conservative rules (not a prescription). Every suggestion shows why, and you can change anything. It never estimates a max, guesses weights you haven't listed, or trains through pain.</li>
            <li>Effort and form are self-reported. Nothing is measured by the camera or sensors.</li>
            <li>The avatar, cosmetics, charts and body metrics are not built yet.</li>
            <li>All data stays on this device. The app makes no network requests with your data and has no analytics.</li>
            <li>Browsers (especially iOS Safari) can clear website storage. Export backups to Files regularly.</li>
            <li>Background timers, notifications and vibration aren't guaranteed on iPhone. The rest timer recalculates from the clock when you return.</li>
          </ul>
        </Card>
        <DangerZone />
      </div>
    </Screen>
  );
}

function Restrictions() {
  const { data, updateProfile } = useStore();
  const [adding, setAdding] = useState('');
  const list = data.profile.restrictions;
  // Movements stopped for pain in a workout (e.g. before this update) that have no entry yet.
  const flagged = EXERCISES.filter((e) => !list.some((r) => r.exerciseId === e.id) && painFlagged(data.sessions, data.profile, e.id));
  const clear = (exerciseId?: string, restrictionId?: string) =>
    void updateProfile((p) => ({
      ...p,
      restrictions: restrictionId ? p.restrictions.filter((x) => x.id !== restrictionId) : p.restrictions,
      // Clearing records the review time, so the coach may plan it again (a new pain report flags it again).
      ...(exerciseId ? { painReviews: { ...(p.painReviews ?? {}), [exerciseId]: nowIso() } } : {}),
    }));
  return (
    <Card>
      <h2>Movements to avoid</h2>
      <p className="hint">You'll be warned before adding these, with safe alternatives. This is a neutral note, not a diagnosis.</p>
      {list.length === 0 && flagged.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="small-list">
          {list.map((r) => (
            <li key={r.id} className="row between">
              <span>
                {r.exerciseId ? getExercise(r.exerciseId)?.name ?? r.exerciseId : r.note}
                {r.source === 'pain' && <small className="muted"> · pain reported in a workout</small>}
              </span>
              <button className="icon-btn sm" aria-label={`Remove ${r.exerciseId ? getExercise(r.exerciseId)?.name ?? '' : 'entry'}`} onClick={() => clear(r.exerciseId, r.id)}>
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
          {flagged.map((e) => (
            <li key={e.id} className="row between">
              <span>
                {e.name}
                <small className="muted"> · stopped for pain, left out of plans</small>
              </span>
              <button className="icon-btn sm" aria-label={`Clear pain flag for ${e.name}`} onClick={() => clear(e.id)}>
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Only clear a pain-flagged movement once it's comfortable again or a professional has reviewed it.</p>
      <div className="row gap">
        <select className="text grow" aria-label="Movement to avoid" value={adding} onChange={(e) => setAdding(e.target.value)}>
          <option value="">Choose a movement…</option>
          {EXERCISES.filter((e) => !list.some((r) => r.exerciseId === e.id)).map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <button
          className="btn ghost sm"
          disabled={!adding}
          onClick={() => {
            void updateProfile((p) => ({ ...p, restrictions: [...p.restrictions, { id: uid(), exerciseId: adding, createdAt: nowIso() }] }));
            setAdding('');
          }}
        >
          Add
        </button>
      </div>
    </Card>
  );
}

async function deliverFile(text: string, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  // iPhone: the share sheet offers "Save to Files", which is the reliable path in standalone mode.
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: 'Repbound backup' });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

/** Export the current data as a backup file (download or share sheet). Shared by the backup card and Delete all data (F-12). */
function useExportBackup(setMsg: (m: string) => void) {
  const { data, updateSettings } = useStore();
  return async () => {
    const at = new Date();
    const backup = makeBackup({ ...data, settings: { ...data.settings, lastExportAt: at.toISOString() } }, APP_VERSION, at);
    const r = await deliverFile(serializeBackup(backup), backupFileName(at));
    if (r === 'cancelled') return setMsg('Export cancelled.');
    void updateSettings({ lastExportAt: at.toISOString() }); // the file is already delivered, even if this can't be stored
    setMsg(r === 'shared' ? 'Backup shared. Choose “Save to Files” to keep it.' : 'Backup downloaded.');
  };
}

function BackupCard() {
  const { data, updateSettings, replaceAll } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; counts: BackupCounts } | null>(null);
  const [persist, setPersist] = useState<string>('');

  useEffect(() => {
    void storageEstimate().then((e) => {
      if (e?.usage !== undefined) setPersist((p) => p || `Using about ${Math.max(1, Math.round(e.usage! / 1024))} KB on this device.`);
    });
  }, []);

  const doExport = useExportBackup(setMsg);

  const onFile = async (f: File | undefined) => {
    setMsg(null);
    setErrors(null);
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) return setErrors(['File is too large to be a Repbound backup.']);
    const r = parseBackup(await f.text());
    if (!r.ok) return setErrors(r.errors);
    setPending({ backup: r.backup, counts: r.counts });
  };

  return (
    <Card>
      <h2>Backup and restore</h2>
      <p className="hint">A backup contains your full training history. It is private health-related data. Save it somewhere only you can access.</p>
      <p className="muted" data-testid="last-export">
        {data.settings.lastExportAt ? `Last export: ${new Date(data.settings.lastExportAt).toLocaleString()}` : 'No backup exported yet.'}
      </p>
      <div className="row gap wrap">
        <button className="btn primary sm" onClick={() => void doExport()}>
          Export backup
        </button>
        <button className="btn ghost sm" onClick={() => fileRef.current?.click()}>
          Import backup…
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden data-testid="import-input" onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }} />
      </div>
      {msg && <p role="status" className="ok">{msg}</p>}
      {errors && (
        <div role="alert" className="error-box">
          <strong>Import failed. Nothing was changed.</strong>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="row gap wrap">
        <button
          className="btn ghost sm"
          onClick={() =>
            void requestPersistence().then((p) => {
              void updateSettings({ storagePersisted: p });
              setPersist(p === true ? 'Persistent storage granted. The browser will try not to clear data automatically.' : p === false ? 'Persistent storage not granted. Keep regular backups.' : 'This browser does not support persistent storage requests. Keep regular backups.');
            })
          }
        >
          Request persistent storage
        </button>
      </div>
      {persist && <p className="hint">{persist}</p>}
      <Confirm
        open={!!pending}
        title="Replace all data with this backup?"
        danger
        confirmLabel="Replace my data"
        onCancel={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          try {
            await replaceAll(pending.backup.data);
            setMsg('Backup restored.');
          } catch {
            setErrors(['Restore failed. Your existing data was not changed.']);
          }
          setPending(null);
        }}
        body={
          pending && (
            <>
              <p>
                Backup from <strong>{new Date(pending.backup.createdAt).toLocaleString()}</strong> (app {pending.backup.appVersion}):
              </p>
              <ul className="small-list">
                <li>{pending.counts.sessions} workout{pending.counts.sessions === 1 ? '' : 's'}, {pending.counts.sets} set{pending.counts.sets === 1 ? '' : 's'}</li>
                <li>{pending.counts.equipmentProfiles} equipment profile{pending.counts.equipmentProfiles === 1 ? '' : 's'}</li>
                {pending.counts.measurements > 0 && <li>{pending.counts.measurements} body measurement{pending.counts.measurements === 1 ? '' : 's'}</li>}
                {pending.counts.inProgress > 0 && <li>Includes a workout in progress</li>}
              </ul>
              <p>This replaces everything currently on this device. Export your current data first if you might need it.</p>
              <button className="btn ghost wide" onClick={() => void doExport()}>
                Export current data first
              </button>
            </>
          )
        }
      />
    </Card>
  );
}

function DangerZone() {
  const { clearAll } = useStore();
  const [step, setStep] = useState<0 | 1>(0);
  const [typed, setTyped] = useState('');
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const doExport = useExportBackup(setExportMsg);
  const confirmed = typed.trim().toUpperCase() === 'DELETE';
  return (
    <Card className="danger-card">
      <h2>Delete all data</h2>
      <p className="hint">Removes every workout, setting and equipment profile from this device. This cannot be undone without a backup.</p>
      <button className="btn danger sm" onClick={() => setStep(1)}>
        Delete all data…
      </button>
      <Confirm
        open={step === 1}
        title="Delete everything?"
        danger
        confirmLabel="Delete everything"
        confirmDisabled={!confirmed}
        onCancel={() => {
          setStep(0);
          setTyped('');
          setExportMsg(null);
          setFailed(false);
        }}
        onConfirm={async () => {
          if (!confirmed) return;
          setFailed(false);
          try {
            await clearAll();
          } catch {
            return setFailed(true); // the sheet stays open: the page behind it can't be read while it is
          }
          setStep(0);
          setTyped('');
          go('onboarding');
        }}
        body={
          <>
            <p>Export a backup first if you might want this data again.</p>
            <button className="btn ghost" onClick={() => void doExport()}>
              Export backup first
            </button>
            {exportMsg && <p className="hint" role="status">{exportMsg}</p>}
            <label className="field">
              <span>Type DELETE to confirm</span>
              <input className="text" aria-label="Type DELETE to confirm" aria-describedby="delete-hint" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
            {failed && <p role="alert" className="error-box">Delete failed. Nothing was deleted. Try again.</p>}
            {!confirmed && <p className="hint" id="delete-hint">The delete button turns on once you've typed DELETE.</p>}
          </>
        }
      />
    </Card>
  );
}

export function EquipmentScreen({ id }: { id: string }) {
  const { data, saveEquipment, deleteEquipment } = useStore();
  const p = data.equipment.find((e) => e.id === id);
  const [confirm, setConfirm] = useState(false);
  if (!p) return <Screen title="Equipment" back="settings"><p>Profile not found.</p></Screen>;
  const save = (next: EquipmentProfile) => void saveEquipment(next);
  return (
    <Screen title="Equipment" back="settings">
      <div className="stack">
        <label className="field">
          <span>Profile name</span>
          <input className="text" value={p.name} onChange={(e) => save({ ...p, name: e.target.value })} />
        </label>
        <Segmented label="Location" value={p.location} onChange={(location) => save({ ...p, location })} options={[{ id: 'home', label: 'Home' }, { id: 'gym', label: 'Gym' }, { id: 'other', label: 'Other' }]} />
        <EquipmentEditor profile={p} unit={data.settings.unit} onChange={save} />
        {data.equipment.length > 1 && (
          <button className="link danger" onClick={() => setConfirm(true)}>
            Delete this profile
          </button>
        )}
      </div>
      <Confirm
        open={confirm}
        title="Delete this equipment profile?"
        body="Workout history is kept. Only this equipment list is removed."
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          void deleteEquipment(p.id);
          setConfirm(false);
          go('settings');
        }}
      />
    </Screen>
  );
}

/** The user confirms their equipment list, or explicitly says they have none (quest "Pack Your Kit"). */
function EquipmentConfirm() {
  const { data, updateProfile } = useStore();
  const c = data.profile.equipmentConfirmation;
  const listed = data.equipment.some((e) => e.items.length > 0);
  const confirm = (noEquipment: boolean) => void updateProfile((p) => ({ ...p, equipmentConfirmation: { at: nowIso(), noEquipment } }));
  if (c) {
    return (
      <p className="hint">
        <Icon name="check" size={16} /> {c.noEquipment ? 'You told Repbound you have no equipment.' : 'You confirmed your equipment list.'}{' '}
        <button className="btn ghost sm" onClick={() => void updateProfile(({ equipmentConfirmation: _c, ...p }) => p)}>Undo</button>
      </p>
    );
  }
  return (
    <div className="stack sm">
      <p className="hint">Is this everything you can train with? Confirming helps the coach plan with what you really have.</p>
      <div className="row gap">
        <button className="btn ghost sm" disabled={!listed} onClick={() => confirm(false)}>
          <Icon name="check" size={16} /> Confirm my equipment
        </button>
        <button className="btn ghost sm" onClick={() => confirm(true)}>
          I have no equipment
        </button>
      </div>
    </div>
  );
}

/** Five taps on the version number within three seconds opens the developer menu. Not shown in navigation. */
export const DEV_TAPS = 5;
export const DEV_TAP_WINDOW_MS = 3000;
function VersionTaps({ children }: { children: React.ReactNode }) {
  const taps = useRef<{ n: number; timer?: ReturnType<typeof setTimeout> }>({ n: 0 });
  useEffect(() => () => clearTimeout(taps.current.timer), []);
  const onTap = () => {
    const t = taps.current;
    if (t.n === 0) t.timer = setTimeout(() => (t.n = 0), DEV_TAP_WINDOW_MS);
    t.n += 1;
    if (t.n >= DEV_TAPS) {
      clearTimeout(t.timer);
      t.n = 0;
      noteDevTapEntry(); // the menu ignores taps until this burst stops (relay 067)
      go('settings/developer');
    }
  };
  return (
    <span className="version-taps" data-testid="app-version" onClick={onTap}>
      {children}
    </span>
  );
}

/** The installed build, readable without opening the developer menu (relay 067). Never guessed. */
function InstalledBuild() {
  const build = useUpdate().installed.build;
  return <span data-testid="settings-build">{build ? `build ${build}` : 'build not known yet'}</span>;
}

function UpdateNote() {
  const u = useUpdate();
  const { data } = useStore();
  if (!u.waiting) return null;
  return activeSession(data.sessions) ? (
    <p className="hint">An update is waiting. It installs after you finish or end your workout.</p>
  ) : (
    <p className="hint">An update is ready. Tap "Update now" at the top of the screen.</p>
  );
}
