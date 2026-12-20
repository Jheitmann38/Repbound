import { useStore, useActiveEquipment } from '../data/store.tsx';
import * as S from '../domain/session.ts';
import { dateKey, localTimeZone, weekStartKey } from '../domain/util.ts';
import { hasUnverifiedAdjustable } from '../domain/equipment.ts';
import { Card, go, Screen } from './common.tsx';

export function TodayScreen() {
  const { data, saveSession } = useStore();
  const equipment = useActiveEquipment();
  const active = S.activeSession(data.sessions);
  const draft = data.sessions.find((s) => s.status === 'draft');
  const finished = data.sessions
    .filter((s) => s.status === 'completed' || s.status === 'partial')
    .sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''));
  const last = finished[0];
  const tz = localTimeZone();
  const thisWeek = weekStartKey(dateKey(new Date(), tz));
  const weekCount = finished.filter((s) => weekStartKey(s.dateKey) === thisWeek).length;
  const ob = data.profile.onboarding.status;

  return (
    <Screen title="Today">
      <p className="date-line">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      {active && (
        <Card className="hero resume">
          <p className="eyebrow">Workout in progress</p>
          <h2>{active.title}</h2>
          <p className="muted">
            {S.countSets(active).completed} of {S.countSets(active).planned} sets done. Everything is saved.
          </p>
          <button className="btn primary wide big" onClick={() => go('train')}>
            Resume workout
          </button>
        </Card>
      )}
      {(ob === 'not_started' || ob === 'in_progress') && !active && (
        <Card>
          <h2>Finish setup</h2>
          <p className="muted">Add your equipment so Repbound only offers movements you can do.</p>
          <button className="btn ghost" onClick={() => go('onboarding')}>
            Continue setup
          </button>
        </Card>
      )}
      {!active && (
        <Card className="hero">
          <p className="eyebrow">Manual mode</p>
          <h2>{draft ? 'Your planned workout' : 'Build a workout'}</h2>
          <p className="muted">
            Pick exercises and log every set. The adaptive coach (recommended sessions and progression) is coming in the next update. Nothing here is auto-generated.
          </p>
          <button className="btn primary wide big" onClick={() => go('train')}>
            {draft ? `Continue “${draft.title}”` : 'Start a workout'}
          </button>
          {last && !draft && (
            <button
              className="btn ghost wide"
              onClick={() => {
                void saveSession(S.repeatAsDraft(last, tz));
                go('train');
              }}
            >
              Repeat last: {last.title}
            </button>
          )}
        </Card>
      )}
      {hasUnverifiedAdjustable(equipment) && (
        <Card className="note">
          <p className="muted">
            Your adjustable dumbbell settings are marked “unsure.” Add the exact settings in <a href="#/settings">Settings → Equipment</a> so listed weights match what you own.
          </p>
        </Card>
      )}
      <div className="stat-row">
        <div className="stat">
          <span className="stat-num">{weekCount}</span>
          <span className="stat-label">sessions this week</span>
        </div>
        <div className="stat">
          <span className="stat-num">{finished.length}</span>
          <span className="stat-label">sessions logged</span>
        </div>
      </div>
    </Screen>
  );
}
