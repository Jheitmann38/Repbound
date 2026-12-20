import { useState } from 'react';
import { useStore } from '../data/store.tsx';
import { getExercise } from '../domain/exercises.ts';
import { weekStartKey } from '../domain/util.ts';
import type { Session } from '../domain/types.ts';
import { Card, Confirm, fmtDate, go, Icon, Screen } from './common.tsx';
import { summarizeSets } from './Train.tsx';
import { assessReadiness, newPRs, reasonText, recommend, type PrRecord } from '../domain/coach/index.ts';
import { formatLoad, convertLoad, trimNum } from '../domain/util.ts';
import { useActiveEquipment } from '../data/store.tsx';

function prText(p: PrRecord, unit: 'lb' | 'kg'): string {
  const name = getExercise(p.exerciseId)?.name ?? p.exerciseId;
  const side = p.side && p.side !== 'both' ? ` (${p.side})` : '';
  const kgCtx = p.context?.endsWith('kg') ? Number(p.context.slice(0, -2)) : undefined;
  const w = (kg: number) => `${trimNum(Math.round(convertLoad(kg, 'kg', unit) * 10) / 10)} ${unit}`;
  switch (p.kind) {
    case 'max_load':
      return `${name}${side}: heaviest weight, ${w(p.value)}`;
    case 'reps_at_load':
      return `${name}${side}: ${p.value} reps at ${kgCtx !== undefined ? w(kgCtx) : 'this weight'}`;
    case 'max_reps':
      return `${name}${side}: ${p.value} reps${p.context && p.context !== 'band' ? ` with ${p.context}` : ''}`;
    case 'max_seconds':
      return `${name}${side}: ${p.value}s${kgCtx !== undefined ? ` at ${w(kgCtx)}` : ''}`;
  }
}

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
      <p className="mode-badge">History · records show on each workout · charts and trends arrive in a later update</p>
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
  const prs = newPRs(s, data.sessions);
  const finished = data.sessions.filter((x) => x.status === 'completed' || x.status === 'partial');
  const latest = finished.sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))[0]?.id === s.id;
  return (
    <Screen title={s.title} back="progress">
      <p className="mode-badge">
        {fmtDate(s.dateKey)} · {STATUS_LABEL[s.status]}
        {s.startedAt && s.endedAt ? ` · ${Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60000))} min` : ''}
      </p>
      {s.endReason && <p className="muted">Note: {s.endReason}</p>}
      {prs.length > 0 && (
        <Card className="hero">
          <p className="eyebrow">New records</p>
          <ul>
            {prs.map((p) => (
              <li key={`${p.exerciseId}${p.kind}${p.side ?? ''}${p.context ?? ''}`}>
                {prText(p, unit)}
                {p.unverified ? <small className="muted"> · effort not recorded</small> : null}
              </li>
            ))}
          </ul>
          <p className="hint">Records compare only finished working sets of the same exercise. Warm-ups, practice sets and sets stopped for pain don't count.</p>
        </Card>
      )}
      {latest && s.status !== 'abandoned' && <NextTime session={s} />}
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
              {e.sets.some((x) => x.rir) && <p className="hint">Effort: {e.sets.filter((x) => x.rir).map((x) => (x.type === 'practice' ? `practice ${x.rir === '4+' ? 'easy' : x.rir === '0' ? 'very hard' : '2–3 left'}` : `${x.rir} reps left`)).join(', ')}{e.sets.some((x) => x.incomplete) ? ' · a set wasn\'t finished' : ''}</p>}
              {e.note && <p className="hint">Setup: {e.note}</p>}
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

/** What the coach would suggest next time for each movement, assuming you feel ready. */
function NextTime({ session }: { session: Session }) {
  const { data } = useStore();
  const equipment = useActiveEquipment();
  const unit = data.settings.unit;
  const a = assessReadiness({ at: '', skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false });
  const items = session.exercises.flatMap((e) => {
    const def = getExercise(e.exerciseId);
    if (!def || e.painStopped) return [];
    const r = recommend(def, { sessions: data.sessions, equipment, unit, assessment: a });
    const what = r.load ? formatLoad(r.load.value, r.load.unit, unit) + (def.convention === 'per_dumbbell' ? ' per dumbbell' : '') : r.bandLabel ?? (def.convention === 'bodyweight' ? 'bodyweight' : '');
    const amount = def.metric === 'time' ? `${r.seconds}s` : `${r.repsMin}–${r.repsMax} reps${r.repTotalTarget ? ` (aim ${r.repTotalTarget} total)` : ''}`;
    return [{ id: e.id, name: def.name, line: [what, amount].filter(Boolean).join(' · '), why: reasonText(r.reasons.find((c) => c !== 'UNILATERAL_CONSERVATIVE') ?? r.reasons[0] ?? '') }];
  });
  if (!items.length) return null;
  return (
    <Card>
      <h2>Next time</h2>
      <ul className="next-list">
        {items.map((i) => (
          <li key={i.id}>
            <strong>{i.name}</strong>: {i.line}
            <small className="muted"> {i.why}</small>
          </li>
        ))}
      </ul>
      <p className="hint">If you feel ready. The coach adjusts to your check-in on the day.</p>
    </Card>
  );
}
