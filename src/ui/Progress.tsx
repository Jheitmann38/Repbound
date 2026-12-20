import { useState } from 'react';
import { useStore } from '../data/store.tsx';
import { getExercise } from '../domain/exercises.ts';
import { weekStartKey } from '../domain/util.ts';
import type { Session } from '../domain/types.ts';
import { Card, Confirm, fmtDate, go, Icon, Screen } from './common.tsx';
import { summarizeSets } from './Train.tsx';

const STATUS_LABEL: Record<Session['status'], string> = {
  draft: 'Draft',
  in_progress: 'In progress',
  completed: 'Completed',
  partial: 'Ended early',
  abandoned: 'Stopped',
};

const byDateDesc = (a: Session, b: Session) => b.dateKey.localeCompare(a.dateKey) || (b.startedAt ?? b.createdAt).localeCompare(a.startedAt ?? a.createdAt);

export function ProgressScreen() {
  const { data } = useStore();
  const history = data.sessions.filter((s) => s.status !== 'draft' && s.status !== 'in_progress').sort(byDateDesc);
  const weeks = new Map<string, Session[]>();
  for (const s of history) {
    const k = weekStartKey(s.dateKey);
    weeks.set(k, [...(weeks.get(k) ?? []), s]);
  }
  return (
    <Screen title="Progress">
      <p className="mode-badge">History · PRs, trends and optional metrics arrive in later updates</p>
      {history.length === 0 ? (
        <Card className="empty">
          <p>No finished workouts yet. Your history appears here once you log a session.</p>
        </Card>
      ) : (
        Array.from(weeks.entries()).map(([week, list]) => (
          <section key={week} className="week">
            <h2 className="group-label">
              Week of {fmtDate(week)} · {list.filter((s) => s.status !== 'abandoned').length} session{list.length === 1 ? '' : 's'}
            </h2>
            <ul className="history">
              {list.map((s) => (
                <li key={s.id}>
                  <a className="history-item" href={`#/progress/session/${s.id}`}>
                    <span>
                      <strong>{s.title}</strong>
                      <small>
                        {fmtDate(s.dateKey)} · {s.exercises.length} exercises · {s.exercises.reduce((n, e) => n + e.sets.length, 0)} sets
                      </small>
                    </span>
                    <span className={`status s-${s.status}`}>{STATUS_LABEL[s.status]}</span>
                    <Icon name="chevron" size={18} />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </Screen>
  );
}

export function SessionDetail({ id }: { id: string }) {
  const { data, deleteSession } = useStore();
  const [confirm, setConfirm] = useState(false);
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return <Screen title="Workout" back="progress"><p>This workout no longer exists.</p></Screen>;
  const unit = data.settings.unit;
  return (
    <Screen title={s.title} back="progress">
      <p className="mode-badge">
        {fmtDate(s.dateKey)} · {STATUS_LABEL[s.status]}
        {s.startedAt && s.endedAt ? ` · ${Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60000))} min` : ''}
      </p>
      {s.endReason && <p className="muted">Note: {s.endReason}</p>}
      <div className="stack">
        {s.exercises.map((e) => {
          const def = getExercise(e.exerciseId);
          return (
            <Card key={e.id}>
              <h2 className="ex-title">{def?.name ?? e.exerciseId}</h2>
              {e.painStopped && (
                <p className="stop-note">
                  <Icon name="alert" size={16} /> Stopped for pain
                </p>
              )}
              {def && e.sets.length > 0 && <p>{summarizeSets(e.sets, def, unit)}</p>}
              {e.sets.some((x) => x.type === 'warmup') && <p className="hint">Includes warm-up sets.</p>}
            </Card>
          );
        })}
      </div>
      <button className="link danger" onClick={() => setConfirm(true)}>
        Delete this workout
      </button>
      <Confirm
        open={confirm}
        title="Delete this workout?"
        body="This permanently removes it from history on this device. It can only be recovered from a backup you exported earlier."
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          void deleteSession(s.id);
          setConfirm(false);
          go('progress');
        }}
      />
    </Screen>
  );
}
