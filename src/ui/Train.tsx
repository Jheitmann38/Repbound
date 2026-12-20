import { useEffect, useMemo, useState } from 'react';
import { useActiveEquipment, useStore } from '../data/store.tsx';
import type { EquipmentProfile, ExerciseInstance, Session, SetRecord, SetType } from '../domain/types.ts';
import { getExercise, type ExerciseDefinition } from '../domain/exercises.ts';
import * as S from '../domain/session.ts';
import { bandLabels, hasUnverifiedAdjustable, isKnownLoad, knownDumbbellLoads } from '../domain/equipment.ts';
import { formatLoad, localTimeZone, restRemainingSec, trimNum } from '../domain/util.ts';
import { Card, Confirm, fmtClock, fmtDate, go, Icon, NumField, Screen, Sheet, Stepper } from './common.tsx';
import { ExercisePicker } from './Exercises.tsx';

export function TrainScreen() {
  const { data } = useStore();
  const active = S.activeSession(data.sessions);
  const draft = data.sessions.filter((s) => s.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (active) return <Logger session={active} />;
  return <Builder draft={draft} />;
}

// ------------------------------------------------------------------ Builder

function Builder({ draft }: { draft?: Session }) {
  const { saveSession, deleteSession } = useStore();
  const equipment = useActiveEquipment();
  const [picking, setPicking] = useState(false);
  const [discard, setDiscard] = useState(false);

  const ensure = (): Session => draft ?? S.createDraft({ timeZone: localTimeZone(), ...(equipment ? { equipmentProfileId: equipment.id } : {}) });
  const save = (s: Session) => void saveSession(s);

  return (
    <Screen title="Build workout">
      <p className="mode-badge">Manual mode · you choose the plan</p>
      {!draft || draft.exercises.length === 0 ? (
        <Card className="empty">
          <p>Add exercises to build today's session. Only movements your equipment supports are offered.</p>
        </Card>
      ) : (
        <>
          <label className="field">
            <span>Workout name</span>
            <input className="text" value={draft.title} onChange={(e) => save({ ...draft, title: e.target.value })} />
          </label>
          <ol className="builder-list">
            {draft.exercises.map((inst, i) => {
              const def = getExercise(inst.exerciseId);
              if (!def) return null;
              const setsPerSide = def.unilateral ? inst.sets.length / 2 : inst.sets.length;
              return (
                <li key={inst.id} className="card builder-item">
                  <div className="row between">
                    <a className="ex-name" href={`#/exercise/${def.id}`}>{def.name}</a>
                    <div className="row">
                      <button className="icon-btn sm" aria-label={`Move ${def.name} up`} disabled={i === 0} onClick={() => save(S.moveExercise(draft, inst.id, -1))}>
                        <Icon name="up" size={18} />
                      </button>
                      <button className="icon-btn sm" aria-label={`Move ${def.name} down`} disabled={i === draft.exercises.length - 1} onClick={() => save(S.moveExercise(draft, inst.id, 1))}>
                        <Icon name="down" size={18} />
                      </button>
                      <button className="icon-btn sm" aria-label={`Remove ${def.name}`} onClick={() => save(S.removeExercise(draft, inst.id))}>
                        <Icon name="x" size={18} />
                      </button>
                    </div>
                  </div>
                  <div className="row wrap gap">
                    <span className="label-sm">Sets{def.unilateral ? ' per side' : ''}</span>
                    <Stepper
                      label={`sets for ${def.name}`}
                      value={setsPerSide}
                      min={1}
                      max={8}
                      onChange={(n) => {
                        const fresh = S.makeInstance(def, n);
                        save({ ...draft, exercises: draft.exercises.map((e) => (e.id === inst.id ? { ...e, targetSets: n, sets: fresh.sets } : e)) });
                      }}
                    />
                    {def.metric === 'reps' ? (
                      <span className="row gap-sm">
                        <NumField label={`Min reps for ${def.name}`} value={inst.targetRepsMin} min={1} className="tiny" onCommit={(v) => save(S.updateInstance(draft, inst.id, { targetRepsMin: v }))} />
                        –
                        <NumField label={`Max reps for ${def.name}`} value={inst.targetRepsMax} min={1} className="tiny" onCommit={(v) => save(S.updateInstance(draft, inst.id, { targetRepsMax: v }))} />
                        <span className="label-sm">reps</span>
                      </span>
                    ) : (
                      <span className="row gap-sm">
                        <NumField label={`Target seconds for ${def.name}`} value={inst.targetSeconds} min={1} className="tiny" onCommit={(v) => save(S.updateInstance(draft, inst.id, { targetSeconds: v }))} />
                        <span className="label-sm">sec</span>
                      </span>
                    )}
                    <span className="row gap-sm">
                      <span className="label-sm">Rest</span>
                      <NumField label={`Rest seconds for ${def.name}`} value={inst.restSec} min={0} className="tiny" onCommit={(v) => save(S.updateInstance(draft, inst.id, { restSec: v ?? 0 }))} />
                      <span className="label-sm">s</span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <div className="stack">
        <button className="btn ghost wide" onClick={() => setPicking(true)}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
        {draft && draft.exercises.length > 0 && (
          <>
            <button className="btn primary wide big" onClick={() => void saveSession(S.startSession(draft, localTimeZone()))}>
              Start workout
            </button>
            <button className="link" onClick={() => setDiscard(true)}>
              Discard draft
            </button>
          </>
        )}
      </div>
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(id) => {
          save(S.addExercise(ensure(), id));
          setPicking(false);
        }}
      />
      <Confirm
        open={discard}
        title="Discard this draft?"
        body="The planned exercises will be removed. Nothing has been logged yet."
        confirmLabel="Discard"
        danger
        onCancel={() => setDiscard(false)}
        onConfirm={() => {
          if (draft) void deleteSession(draft.id);
          setDiscard(false);
        }}
      />
    </Screen>
  );
}

// ------------------------------------------------------------------ Logger

function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [active]);
  return now;
}

function Logger({ session }: { session: Session }) {
  const { data, saveSession } = useStore();
  const equipment = data.equipment.find((e) => e.id === session.equipmentProfileId) ?? data.equipment.find((e) => e.active);
  const unit = data.settings.unit;
  const [picking, setPicking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [painFor, setPainFor] = useState<ExerciseInstance | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const save = (s: Session) => void saveSession(s);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  const { completed, planned } = S.countSets(session);
  const loads = useMemo(() => knownDumbbellLoads(equipment, unit), [equipment, unit]);

  const onComplete = (inst: ExerciseInstance, set: SetRecord) => {
    if (set.completed) return save(S.uncompleteSet(session, inst.id, set.id));
    const r = S.completeSet(session, inst.id, set.id);
    if (!r.ok) {
      setToast(r.reason === 'pain_stopped' ? 'This movement was stopped for pain.' : 'Enter reps or seconds first.');
      return;
    }
    let next = r.session;
    const remaining = S.countSets(next);
    if (inst.restSec > 0 && remaining.completed < remaining.planned) next = S.startRest(next, inst.restSec, inst.id);
    save(next);
  };
  const ctx: LogCtx = { session, save, sessions: data.sessions, unit, equipment, loads, onComplete };

  return (
    <Screen
      title={session.title}
      actions={
        <button className="btn primary sm" onClick={() => setFinishing(true)}>
          Finish
        </button>
      }
    >
      <p className="mode-badge">
        Manual mode · {completed}/{planned} sets · started {session.startedAt ? new Date(session.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}
      </p>
      {hasUnverifiedAdjustable(equipment) && <p className="hint">Your adjustable dumbbell settings are marked “unsure.” Enter the real settings in Settings → Equipment so suggestions match what you have.</p>}
      <datalist id="known-loads">
        {loads.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
      <div className="stack">
        {session.exercises.map((inst) => (
          <ExerciseCard key={inst.id} ctx={ctx} inst={inst} onPain={() => setPainFor(inst)} />
        ))}
        <button className="btn ghost wide" onClick={() => setPicking(true)}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
      </div>
      <RestBar session={session} save={save} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(id) => {
          save(S.addExercise(session, id));
          setPicking(false);
        }}
      />
      <Confirm
        open={!!painFor}
        title="Stop this movement?"
        danger
        confirmLabel="Stop movement"
        onCancel={() => setPainFor(null)}
        onConfirm={() => {
          if (painFor) save(S.reportPain(session, painFor.id));
          setPainFor(null);
        }}
        body={
          <>
            <p>Pain means stop. This movement will end for today: sets you completed stay logged and the remaining sets are removed.</p>
            <p>If pain is severe, doesn't settle, or comes with other worrying symptoms, stop training and seek appropriate medical advice. Repbound can't diagnose pain.</p>
            <p>You can mark the movement to avoid in Settings → Movements to avoid.</p>
          </>
        }
      />
      <FinishSheet open={finishing} session={session} onClose={() => setFinishing(false)} />
    </Screen>
  );
}

interface LogCtx {
  session: Session;
  save: (s: Session) => void;
  sessions: Session[];
  unit: 'lb' | 'kg';
  equipment: EquipmentProfile | undefined;
  loads: number[];
  onComplete: (inst: ExerciseInstance, set: SetRecord) => void;
}

function ExerciseCard({ ctx, inst, onPain }: { ctx: LogCtx; inst: ExerciseInstance; onPain: () => void }) {
  const { session, save, sessions, unit } = ctx;
  const def = getExercise(inst.exerciseId);
  if (!def) return null;
  const prev = S.previousPerformance(sessions, def.id, session.id);
  const target = def.metric === 'time' ? `${inst.targetSeconds ?? '—'}s` : `${inst.targetRepsMin ?? '?'}–${inst.targetRepsMax ?? '?'} reps`;
  return (
    <Card className={`ex-card ${inst.painStopped ? 'stopped' : ''}`} aria-label={def.name}>
      <div className="row between">
        <div>
          <h2 className="ex-title">{def.name}</h2>
          <p className="muted sm">
            {inst.targetSets} {def.unilateral ? 'sets per side' : 'sets'} · {target} · rest {inst.restSec}s
          </p>
        </div>
        <a className="icon-btn" href={`#/exercise/${def.id}`} aria-label={`How to do ${def.name}`}>
          <Icon name="info" />
        </a>
      </div>
      {prev && <p className="prev">Last time ({fmtDate(prev.dateKey)}): {summarizeSets(prev.sets, def, unit)}</p>}
      {inst.painStopped && (
        <p className="stop-note" role="note">
          <Icon name="alert" size={16} /> Stopped for pain. No further sets today.
        </p>
      )}
      <div className="sets" role="table" aria-label={`${def.name} sets`}>
        {inst.sets.map((set, i) => (
          <SetRow key={set.id} ctx={ctx} index={i} def={def} inst={inst} set={set} />
        ))}
      </div>
      {!inst.painStopped && (
        <div className="row between">
          <span className="row gap-sm">
            <button className="btn ghost sm" onClick={() => save(S.addSet(session, inst.id))} aria-label={`Add set to ${def.name}`}>
              <Icon name="plus" size={16} /> Set
            </button>
            <button className="btn ghost sm" onClick={() => save(S.removeLastOpenSet(session, inst.id))} aria-label={`Remove last open set from ${def.name}`} disabled={!inst.sets.some((x) => !x.completed)}>
              − Set
            </button>
          </span>
          <button className="btn ghost sm warn" onClick={onPain}>
            Report pain
          </button>
        </div>
      )}
    </Card>
  );
}

function SetRow({ ctx, def, inst, set, index }: { ctx: LogCtx; def: ExerciseDefinition; inst: ExerciseInstance; set: SetRecord; index: number }) {
  const { session, save, unit, equipment, loads, onComplete } = ctx;
  const upd = (patch: Partial<SetRecord>) => save(S.updateSet(session, inst.id, set.id, patch));
  const cycleType = () => {
    const order: SetType[] = ['working', 'warmup', 'practice'];
    upd({ type: order[(order.indexOf(set.type) + 1) % order.length]! });
  };
  const unknownLoad = set.load && (def.convention === 'per_dumbbell' || def.convention === 'total') && loads.length > 0 && !isKnownLoad(equipment, set.load.value, set.load.unit);
  const n = def.unilateral ? Math.floor(index / 2) + 1 : index + 1;
  return (
    <div className={`set-row ${set.completed ? 'done' : ''}`} role="row">
      <button className={`set-type t-${set.type}`} onClick={cycleType} aria-label={`Set ${n}${set.side ? ' ' + set.side : ''}, type ${set.type}. Tap to change`} disabled={inst.painStopped}>
        {set.type === 'working' ? n : set.type === 'warmup' ? 'W' : 'P'}
        {set.side && <small>{set.side === 'left' ? 'L' : set.side === 'right' ? 'R' : 'B'}</small>}
      </button>
      {(def.convention === 'per_dumbbell' || def.convention === 'total') && (
        <span className="field-inline">
          <NumField
            decimal
            label={`Weight ${def.convention === 'per_dumbbell' ? 'per dumbbell' : 'total'}, set ${n}`}
            value={set.load?.value}
            list="known-loads"
            placeholder="wt"
            onCommit={(v) => upd(v === undefined ? { load: undefined } : { load: { value: v, unit: set.load?.unit ?? unit } })}
          />
          <small>{set.load?.unit ?? unit}{def.convention === 'per_dumbbell' ? '/db' : ''}</small>
        </span>
      )}
      {def.convention === 'band' && (
        <select className="text band" aria-label={`Band, set ${n}`} value={set.bandLabel ?? ''} onChange={(e) => upd({ bandLabel: e.target.value || undefined })}>
          <option value="">Band…</option>
          {bandLabels(equipment).map((b) => (
            <option key={b} value={b}>{b || 'Unlabeled'}</option>
          ))}
        </select>
      )}
      {def.convention === 'bodyweight' && <span className="bw">BW</span>}
      <span className="field-inline">
        {def.metric === 'reps' ? (
          <NumField label={`Reps, set ${n}`} value={set.reps} placeholder="reps" onCommit={(v) => upd({ reps: v })} />
        ) : (
          <NumField label={`Seconds, set ${n}`} value={set.seconds} placeholder="sec" onCommit={(v) => upd({ seconds: v })} />
        )}
        <small>{def.metric === 'reps' ? 'reps' : 's'}</small>
      </span>
      <button className={`done-btn ${set.completed ? 'on' : ''}`} aria-pressed={set.completed} aria-label={set.completed ? `Set ${n} done. Tap to undo` : `Complete set ${n}`} onClick={() => onComplete(inst, set)} disabled={inst.painStopped && !set.completed}>
        <Icon name="check" />
      </button>
      {unknownLoad && <p className="row-note">Not one of your listed weights. Check your equipment.</p>}
    </div>
  );
}

export function summarizeSets(sets: SetRecord[], def: ExerciseDefinition, unit: 'lb' | 'kg'): string {
  return sets
    .map((x) => {
      const side = x.side && x.side !== 'both' ? `${x.side[0]!.toUpperCase()} ` : '';
      const load = x.load ? formatLoad(x.load.value, x.load.unit, unit) + ' × ' : x.bandLabel ? `${x.bandLabel} × ` : '';
      const amt = def.metric === 'time' ? `${trimNum(x.seconds ?? 0)}s` : `${x.reps ?? 0}`;
      return side + load + amt;
    })
    .join(', ');
}

function RestBar({ session, save }: { session: Session; save: (s: Session) => void }) {
  const timer = session.restTimer;
  const now = useNow(!!timer);
  const [buzzed, setBuzzed] = useState<number | null>(null);
  if (!timer) return null;
  const left = restRemainingSec(timer.endsAt, now);
  if (left === 0 && buzzed !== timer.endsAt) {
    setBuzzed(timer.endsAt);
    try {
      navigator.vibrate?.(200);
    } catch {
      /* optional */
    }
  }
  return (
    <div className={`rest-bar ${left === 0 ? 'over' : ''}`} role="timer" aria-live="off" aria-label="Rest timer">
      <Icon name="timer" />
      <span className="rest-time" aria-live={left === 0 ? 'polite' : 'off'}>
        {left === 0 ? 'Rest done' : fmtClock(left)}
      </span>
      <button className="btn ghost sm" onClick={() => save(S.adjustRest(session, -15))} aria-label="Subtract 15 seconds" disabled={left === 0}>
        −15
      </button>
      <button className="btn ghost sm" onClick={() => save(S.adjustRest(session, 15))} aria-label="Add 15 seconds">
        +15
      </button>
      <button className="btn ghost sm" onClick={() => save(S.clearRest(session))}>
        {left === 0 ? 'Dismiss' : 'Skip'}
      </button>
    </div>
  );
}

function FinishSheet({ open, session, onClose }: { open: boolean; session: Session; onClose: () => void }) {
  const { saveSession, deleteSession } = useStore();
  const [reason, setReason] = useState('');
  const { completed, planned } = S.countSets(session);
  const suggestion = S.suggestedOutcome(session);
  const painStopped = session.exercises.some((e) => e.painStopped);
  const end = (outcome: 'completed' | 'partial' | 'abandoned') => {
    const s = S.finishSession(session, outcome, reason.trim() || undefined);
    if (completed === 0 && outcome === 'abandoned' && !painStopped) void deleteSession(session.id);
    else void saveSession(s);
    onClose();
    go(completed === 0 && !painStopped ? 'today' : `progress/session/${session.id}`);
  };
  return (
    <Sheet open={open} onClose={onClose} title="End workout">
      <div className="stack">
        <p>
          {completed} of {planned} sets logged. Unfinished sets won't be saved to history.
        </p>
        {painStopped && <p className="hint">A movement was stopped for pain. Take care, and seek advice if it persists.</p>}
        <label className="field">
          <span>Note (optional)</span>
          <input className="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. short on time" />
        </label>
        <button className={`btn ${suggestion === 'completed' ? 'primary' : 'ghost'} wide`} onClick={() => end('completed')} disabled={completed === 0}>
          Workout complete
        </button>
        <button className={`btn ${suggestion === 'partial' ? 'primary' : 'ghost'} wide`} onClick={() => end('partial')} disabled={completed === 0}>
          Ended early, save what I did
        </button>
        <button className="btn ghost wide" onClick={() => end('abandoned')}>
          {completed === 0 ? 'Cancel workout (nothing logged)' : 'Stopped, mark as stopped'}
        </button>
        <button className="link" onClick={onClose}>
          Keep training
        </button>
      </div>
    </Sheet>
  );
}
