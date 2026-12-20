import { useMemo, useState } from 'react';
import { useStore, useActiveEquipment } from '../data/store.tsx';
import * as S from '../domain/session.ts';
import { dateKey, localTimeZone } from '../domain/util.ts';
import { hasUnverifiedAdjustable } from '../domain/equipment.ts';
import { planSession, reasonText, targetLabel, weekStatus } from '../domain/coach/index.ts';
import { Card, go, Segmented, Screen } from './common.tsx';
import { exerciseName, ReadinessSheet, WeeklyTargetPicker } from './Coach.tsx';

const MINUTES = [10, 15, 20, 25, 30, 45];

export function TodayScreen() {
  const { data, saveSession } = useStore();
  const equipment = useActiveEquipment();
  const active = S.activeSession(data.sessions);
  const draft = data.sessions.filter((s) => s.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const finished = data.sessions
    .filter((s) => s.status === 'completed' || s.status === 'partial')
    .sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''));
  const last = finished[0];
  const tz = localTimeZone();
  const today = dateKey(new Date(), tz);
  const week = weekStatus(data.sessions, data.profile, today);
  const ob = data.profile.onboarding.status;
  const [minutes, setMinutes] = useState<number>(MINUTES.includes(data.profile.sessionMinutes ?? 0) ? data.profile.sessionMinutes! : 25);
  const [check, setCheck] = useState<{ minutes: number; recovery?: boolean } | null>(null);

  // Preview only (readiness is asked when starting). Same pure planner the session will use.
  const preview = useMemo(
    () => planSession({ profile: data.profile, equipment, sessions: data.sessions, unit: data.settings.unit, minutes, todayKey: today, readiness: { at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false } }),
    [data.profile, equipment, data.sessions, data.settings.unit, minutes, today],
  );
  const notes = preview.reasons.filter((r) => ['TRAINED_YESTERDAY', 'WEEKLY_TARGET_MET', 'RETURN_AFTER_BREAK', 'NO_MAKEUP', 'TIME_TOO_SHORT'].includes(r));
  const short = minutes <= 15;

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
      {!active && draft && (
        <Card className="hero">
          <p className="eyebrow">{draft.source === 'coach' ? 'Planned by your coach' : 'Manual mode'}</p>
          <h2>{draft.title}</h2>
          <p className="muted">{draft.exercises.length} exercises ready. Review and start when you are.</p>
          <button className="btn primary wide big" onClick={() => go('train')}>
            Continue “{draft.title}”
          </button>
        </Card>
      )}
      {!active && !draft && (
        <Card className="hero" aria-label="Recommended workout">
          <p className="eyebrow">Recommended</p>
          <h2>{preview.kind === 'return' ? 'Return session' : `Workout ${preview.template}`}</h2>
          <p className="muted">
            {preview.exercises.length
              ? preview.exercises
                  .slice(0, 5)
                  .map((p) => exerciseName(p.def.id))
                  .join(' · ')
              : 'Add equipment or check your movements-to-avoid list to get a plan.'}
          </p>
          <fieldset className="field">
            <legend>Time available</legend>
            <Segmented label="Minutes available" value={String(minutes)} onChange={(v) => setMinutes(Number(v))} options={MINUTES.map((m) => ({ id: String(m), label: `${m}` }))} />
          </fieldset>
          <p className="hint">
            About {preview.estimateMin} min{!preview.fits ? `, a little over your ${minutes}` : ''}, with full rest between sets. Timing is approximate.
          </p>
          {notes.map((r) => (
            <p key={r} className="hint">
              {reasonText(r)}
            </p>
          ))}
          <button className="btn primary wide big" disabled={!preview.exercises.length} onClick={() => setCheck({ minutes })}>
            {short ? `Start short workout` : 'Start workout'}
          </button>
          <div className="row-btns">
            <button className="btn ghost" onClick={() => setCheck({ minutes, recovery: true })}>
              Recovery instead
            </button>
            <button className="btn ghost" onClick={() => go('train')}>
              Build my own
            </button>
          </div>
          {short && <p className="hint">Not enough time today? Skipping is fine; there's nothing to make up.</p>}
          {last && (
            <button
              className="link"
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
      {!data.profile.weeklyTarget && !active && (
        <Card>
          <h2>How many workouts a week?</h2>
          <WeeklyTargetPicker />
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
          <span className="stat-num">
            {week.done}
            {week.target ? <small>/{week.target.min === week.target.max ? week.target.max : `${week.target.min}–${week.target.max}`}</small> : null}
          </span>
          <span className="stat-label">training days this week{week.target ? ` (target ${targetLabel(week.target)})` : ''}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{finished.length}</span>
          <span className="stat-label">sessions logged</span>
        </div>
      </div>
      <ReadinessSheet open={!!check} opts={check ?? { minutes }} onClose={() => setCheck(null)} />
    </Screen>
  );
}
