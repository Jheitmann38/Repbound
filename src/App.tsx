import { useEffect } from 'react';
import { useStore } from './data/store.tsx';
import { go, Icon, useRoute } from './ui/common.tsx';
import { TodayScreen } from './ui/Today.tsx';
import { TrainScreen } from './ui/Train.tsx';
import { ProgressScreen, SessionDetail } from './ui/Progress.tsx';
import { CharacterScreen } from './ui/Character.tsx';
import { EquipmentScreen, SettingsScreen } from './ui/Settings.tsx';
import { Onboarding } from './ui/Onboarding.tsx';
import { ExerciseDetail } from './ui/Exercises.tsx';
import * as S from './domain/session.ts';
import { applyUpdate, clearUpdateMessage, restartApp, setUpdateGuard } from './update.ts';
import { useUpdate } from './ui/useUpdate.ts';
import { DeveloperScreen } from './ui/Developer.tsx';

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'train', label: 'Train' },
  { id: 'progress', label: 'Progress' },
  { id: 'character', label: 'Character' },
  { id: 'settings', label: 'Settings' },
] as const;

export function App() {
  const { status, error, data, saveError, clearSaveError, retrySaves, savedNotice } = useStore();
  const route = useRoute();
  const update = useUpdate();
  const inSession = !!S.activeSession(data.sessions);
  // Updates and restarts are refused while a workout is in progress.
  setUpdateGuard(() => inSession);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = data.settings.theme;
    root.dataset.reduceMotion = String(data.settings.reduceMotion);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', data.settings.theme === 'light' ? '#f4efe4' : '#111113');
  }, [data.settings.theme, data.settings.reduceMotion]);

  // First run goes to onboarding once; skipping or finishing never forces it again.
  useEffect(() => {
    if (status === 'ready' && data.profile.onboarding.status === 'not_started' && data.sessions.length === 0 && route[0] !== 'onboarding') go('onboarding');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (status === 'loading') return <div className="boot" aria-busy="true">Loading…</div>;
  if (status === 'error')
    return (
      <div className="boot" role="alert">
        <h1>Storage unavailable</h1>
        <p>Repbound couldn't open on-device storage ({error}). Private browsing or a full disk can cause this. Your data has not been changed.</p>
      </div>
    );

  const [head, a1, a2] = route;
  let screen;
  if (head === 'onboarding') return <Onboarding />;
  else if (head === 'train') screen = <TrainScreen />;
  else if (head === 'progress' && a1 === 'session' && a2) screen = <SessionDetail id={a2} />;
  else if (head === 'progress') screen = <ProgressScreen />;
  else if (head === 'character') screen = <CharacterScreen />;
  else if (head === 'settings' && a1 === 'equipment' && a2) screen = <EquipmentScreen id={a2} />;
  else if (head === 'settings' && a1 === 'developer') screen = <DeveloperScreen />;
  else if (head === 'settings') screen = <SettingsScreen />;
  else if (head === 'exercise' && a1) screen = <ExerciseDetail id={a1} />;
  else screen = <TodayScreen />;

  const activeTab = head === 'exercise' ? 'train' : head;
  const onDevMenu = head === 'settings' && a1 === 'developer';

  return (
    <div className="app">
      {update.waiting && !inSession && !onDevMenu && (
        <div className="banner" role="status">
          <span>An update is ready.</span>
          <button className="btn primary sm" disabled={update.busy === 'applying'} onClick={() => void applyUpdate()}>
            {update.busy === 'applying' ? 'Updating…' : 'Update now'}
          </button>
        </div>
      )}
      {update.restartPending && !inSession && !onDevMenu && (
        <div className="banner" role="status">
          <span>{update.message?.text ?? 'Restart to finish the update.'}</span>
          <button className="btn primary sm" onClick={() => void restartApp()}>
            Restart
          </button>
        </div>
      )}
      {update.message && !onDevMenu && update.message.kind !== 'info' && (
        <div className={`banner ${update.message.kind === 'error' ? 'error' : ''}`} role={update.message.kind === 'error' ? 'alert' : 'status'}>
          <span>{update.message.text}</span>
          <button className="btn ghost sm" onClick={clearUpdateMessage}>
            OK
          </button>
        </div>
      )}
      {saveError && (
        <div className="banner error" role="alert">
          <span key={saveError.seq}>{saveError.text}</span>
          <button className="btn primary sm" onClick={() => void retrySaves()}>
            Try again
          </button>
          <button className="btn ghost sm" onClick={clearSaveError}>
            Hide
          </button>
        </div>
      )}
      <div role="status" className={savedNotice ? 'banner' : 'sr-only'}>
        {savedNotice ? 'Saved. Your last change is stored on this device.' : ''}
      </div>
      {screen}
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <a key={t.id} href={`#/${t.id}`} className={activeTab === t.id ? 'on' : ''} aria-current={activeTab === t.id ? 'page' : undefined}>
            <Icon name={t.id} />
            <span>{t.label}</span>
            {t.id === 'train' && inSession && <i className="dot" aria-label="workout in progress" />}
          </a>
        ))}
      </nav>
    </div>
  );
}
