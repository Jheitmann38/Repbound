import { useState } from 'react';
import { useStore } from '../data/store.tsx';
import { getExercise } from '../domain/exercises.ts';
import { weekStartKey } from '../domain/util.ts';
import type { Session, SetRecord } from '../domain/types.ts';
import { Card, Confirm, fmtDate, go, Icon, Screen, Segmented } from './common.tsx';
import { consistency, exerciseRecords, rangeStart, repBandLabel, RANGE_WEEKS, type RangeWeeks, type RepBandRecord } from '../domain/progress/index.ts';
import { targetLabel } from '../domain/coach/schedule.ts';
import { WeekBars } from './Charts.tsx';
import { BodyMetricsCard, todayKeyNow } from './Metrics.tsx';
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

const RANGE_KEY = 'repbound.progressRange';
function readRange(): RangeWeeks {
  try {
    const v = Number(localStorage.getItem(RANGE_KEY));
    return (RANGE_WEEKS as readonly number[]).includes(v) ? (v as RangeWeeks) : 12;
  } catch {
    return 12;
  }
}

export function ProgressScreen() {
  const [weeks, setWeeks] = useState<RangeWeeks>(readRange);
  const todayKey = todayKeyNow();
  const fromKey = rangeStart(todayKey, weeks);
  const pick = (w: RangeWeeks) => {
    setWeeks(w);
    try {
      localStorage.setItem(RANGE_KEY, String(w)); // a viewing preference only; not personal data
    } catch {
      /* storage unavailable: keep it for this visit */
    }
  };
  return (
    <Screen title="Progress">
      <p className="mode-badge">Your training record · stays on this device</p>
      <Segmented options={RANGE_WEEKS.map((w) => ({ id: String(w) as `${RangeWeeks}`, label: `${w} weeks` }))} value={String(weeks) as `${RangeWeeks}`} onChange={(v) => pick(Number(v) as RangeWeeks)} label="Time range" />
      <div className="stack progress-stack">
        <ConsistencyCard weeks={weeks} todayKey={todayKey} />
        <RecordsCard />
        <BodyMetricsCard fromKey={fromKey} todayKey={todayKey} weeks={weeks} />
        <HistoryList />
      </div>
    </Screen>
  );
}

function ConsistencyCard({ weeks, todayKey }: { weeks: RangeWeeks; todayKey: string }) {
  const { data } = useStore();
  const c = consistency(data.sessions, data.profile, todayKey, weeks);
  const label = `Training days per week for the last ${weeks} weeks: ${c.totalDays} training day${c.totalDays === 1 ? '' : 's'} in total, training in ${c.weeksWithTraining} of ${weeks} weeks, about ${trimNum(c.averagePerWeek)} a week.`;
  return (
    <Card aria-labelledby="consistency-h" data-testid="consistency">
      <h2 id="consistency-h">Training consistency</h2>
      <p>
        <strong>{c.totalDays}</strong> training day{c.totalDays === 1 ? '' : 's'} in the last {weeks} weeks · {c.weeksWithTraining} of {weeks} weeks with training · about {trimNum(c.averagePerWeek)} a week
      </p>
      <WeekBars weeks={c.weeks} label={label} />
      <p className="hint">
        Bars count days with a finished workout (completed or ended early). {c.weeks.some((w) => w.target) ? 'The dashed mark is the weekly target you had set that week. ' : ''}Rest weeks never cost anything.
      </p>
      <details className="sub">
        <summary>Week by week</summary>
        <ul className="week-rows">
          {[...c.weeks].reverse().map((w) => (
            <li key={w.weekKey}>
              Week of {fmtDate(w.weekKey)}: {w.trainingDays} training day{w.trainingDays === 1 ? '' : 's'}
              {w.endedEarly ? ` (${w.endedEarly} ended early)` : ''}
              {w.target ? <small className="muted"> · target {targetLabel(w.target)}</small> : null}
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

const convSuffix = (x: SetRecord) => (x.convention === 'per_dumbbell' ? ' per dumbbell' : x.convention === 'total' ? ' total' : '');

function recordLine(r: PrRecord, unit: 'lb' | 'kg'): string {
  const x = r.set;
  const load = x.load ? `${formatLoad(x.load.value, x.load.unit, unit)}${convSuffix(x)}` : '';
  switch (r.kind) {
    case 'max_load':
      return `Heaviest: ${load} × ${x.reps ?? 0}`;
    case 'reps_at_load':
      return `Most reps at ${load}: ${r.value}`;
    case 'max_reps':
      return `Most reps${x.bandLabel ? ` with ${x.bandLabel}` : r.context === 'band' ? ' (band)' : ''}: ${r.value}`;
    case 'max_seconds':
      return `Longest hold${load ? ` at ${load}` : ''}: ${r.value}s`;
  }
}

function bandLine(r: RepBandRecord, unit: 'lb' | 'kg'): string {
  const x = r.set;
  const load = x.load ? `${formatLoad(x.load.value, x.load.unit, unit)}${convSuffix(x)}` : '';
  return `Heaviest at ${repBandLabel(r.band)}: ${load} × ${x.reps ?? 0}`;
}

function RecordRow({ r, unit }: { r: PrRecord; unit: 'lb' | 'kg' }) {
  return (
    <li>
      <span>{'band' in r ? bandLine(r as RepBandRecord, unit) : recordLine(r, unit)}</span>
      <small className="muted">
        {' '}
        · <a href={`#/progress/session/${r.sessionId}`}>{fmtDate(r.dateKey)}</a>
        {r.unverified ? ' · effort not recorded' : ''}
      </small>
    </li>
  );
}

function RecordsCard() {
  const { data } = useStore();
  const unit = data.settings.unit;
  const groups = exerciseRecords(data.sessions);
  return (
    <Card aria-labelledby="records-h" data-testid="records">
      <h2 id="records-h">Exercise records</h2>
      {groups.length === 0 ? (
        <p className="muted">No records yet. They appear after you finish working sets.</p>
      ) : (
        <ul className="records">
          {groups.map((g) => {
            const headline = g.maxLoad ?? g.maxReps[0] ?? g.maxSeconds[0];
            return (
              <li key={`${g.exerciseId}${g.side ?? ''}`}>
                <details>
                  <summary>
                    <strong>
                      {g.name}
                      {g.side ? ` (${g.side})` : ''}
                    </strong>
                    {headline && <small className="muted">{recordLine(headline, unit)}</small>}
                  </summary>
                  <ul className="record-rows">
                    {g.maxLoad && <RecordRow r={g.maxLoad} unit={unit} />}
                    {g.loadByRepBand.length > 0 && <li className="group-label">By rep range</li>}
                    {g.loadByRepBand.map((r) => <RecordRow key={`b${r.context}`} r={r} unit={unit} />)}
                    {g.repsAtLoad.length > 0 && <li className="group-label">By load</li>}
                    {g.maxReps.map((r) => <RecordRow key={`r${r.context ?? ''}`} r={r} unit={unit} />)}
                    {g.maxSeconds.map((r) => <RecordRow key={`s${r.context ?? ''}`} r={r} unit={unit} />)}
                    {g.repsAtLoad.map((r) => <RecordRow key={`l${r.context ?? ''}`} r={r} unit={unit} />)}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">Best finished working sets of each exercise, all time. Warm-ups, practice sets, unfinished sets and movements stopped for pain don't count. Sides are kept separate. Rep ranges come from each exercise's own range (below, within, above); exercises without one use 1–5, 6–12 and 13+. No one-rep-max estimates.</p>
    </Card>
  );
}

function sessionCount(list: Session[]): string {
  const done = list.filter((s) => s.status !== 'abandoned').length;
  const stopped = list.length - done;
  return `${done} session${done === 1 ? '' : 's'}${stopped ? ` · ${stopped} stopped` : ''}`;
}

function HistoryList() {
  const { data } = useStore();
  const history = data.sessions.filter((s) => s.status !== 'draft' && s.status !== 'in_progress').sort(byDateDesc);
  const weeks = new Map<string, Session[]>();
  for (const s of history) {
    const k = weekStartKey(s.dateKey);
    weeks.set(k, [...(weeks.get(k) ?? []), s]);
  }
  return (
    <section aria-labelledby="history-h">
      <h2 id="history-h" className="section-title">History</h2>
      {history.length === 0 ? (
        <Card className="empty">
          <p>No finished workouts yet. Your history appears here once you log a session.</p>
        </Card>
      ) : (
        Array.from(weeks.entries()).map(([week, list]) => (
          <section key={week} className="week">
            <h3 className="group-label">
              Week of {fmtDate(week)} · {sessionCount(list)}
            </h3>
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
    </section>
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
