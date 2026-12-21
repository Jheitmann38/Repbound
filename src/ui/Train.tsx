import { useEffect, useMemo, useState } from 'react';
import { useActiveEquipment, useStore } from '../data/store.tsx';
import type { EquipmentProfile, ExerciseInstance, Session, SetRecord, SetType } from '../domain/types.ts';
import { getExercise, type ExerciseDefinition } from '../domain/exercises.ts';
import * as S from '../domain/session.ts';
import { bandLabels, hasUnverifiedAdjustable, isKnownLoad, knownDumbbellLoads } from '../domain/equipment.ts';
import { formatLoad, localTimeZone, restRemainingSec, trimNum } from '../domain/util.ts';
import { Card, Confirm, fmtClock, fmtDate, go, Icon, NumField, Screen, Segmented, Sheet, Stepper } from './common.tsx';
import { ExercisePicker } from './Exercises.tsx';
import { CoachNote, EffortRow, effortTargets } from './Coach.tsx';
import { assessReadiness, CONFIG, estimateSession, plannedInstance, reasonText, recommend, substitutes } from '../domain/coach/index.ts';
import { nowIso, uid } from '../domain/util.ts';
import { hasAmount } from '../domain/work.ts';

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

  const { data } = useStore();
  const [swapFor, setSwapFor] = useState<ExerciseInstance | null>(null);
  const ensure = (): Session => draft ?? S.createDraft({ timeZone: localTimeZone(), ...(equipment ? { equipmentProfileId: equipment.id } : {}) });
  const save = (s: Session) => void saveSession(s);
  const coach = draft?.source === 'coach';
  const est = draft && draft.exercises.length ? estimateSession(draft) : 0;

  return (
    <Screen title={coach ? draft!.title : 'Build workout'}>
      {coach && draft?.plan ? (
        <>
          <p className="mode-badge">
            Recommended · about {est} min{draft.plan.minutesAvailable ? ` of your ${draft.plan.minutesAvailable}` : ''} · edit anything
          </p>
          <details className="why">
            <summary>Why this plan</summary>
            <ul>
              {draft.plan.reasons.map((r) => (
                <li key={r}>{reasonText(r)}</li>
              ))}
            </ul>
            <p className="hint">Rules {draft.plan.rulesVersion}. Timing includes warm-up, setup and full rest, and is approximate.</p>
          </details>
          {draft.plan.dropped.length > 0 && <p className="hint">Left out to fit your time: {draft.plan.dropped.map((id) => getExercise(id)?.name ?? id).join(', ')}.</p>}
        </>
      ) : (
        <p className="mode-badge">Manual mode · you choose the plan</p>
      )}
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
              if (!def) return <li key={inst.id}><UnknownExercise inst={inst} unit={data.settings.unit} onRemove={() => save(S.removeExercise(draft, inst.id))} /></li>;
              const setsPerSide = inst.sets.filter((x) => x.type === 'working' && (!def.unilateral || x.side === 'left')).length;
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
                      <button className="icon-btn sm" aria-label={`Swap ${def.name}`} onClick={() => setSwapFor(inst)}>
                        <Icon name="swap" size={18} />
                      </button>
                      <button className="icon-btn sm" aria-label={`Remove ${def.name}`} onClick={() => save(S.removeExercise(draft, inst.id))}>
                        <Icon name="x" size={18} />
                      </button>
                    </div>
                  </div>
                  <CoachNote session={draft} inst={inst} save={save} unit={data.settings.unit} />
                  {inst.sets[0]?.load && <p className="hint">Weight: {formatLoad(inst.sets.find((x) => x.type === 'working')?.load?.value ?? inst.sets[0].load.value, inst.sets[0].load.unit, data.settings.unit)}{def.convention === 'per_dumbbell' ? ' per dumbbell' : ''}{inst.sets.some((x) => x.type === 'practice') ? ' · starts with a light practice set' : ''}</p>}
                  <div className="row wrap gap">
                    <span className="label-sm">Sets{def.unilateral ? ' per side' : ''}</span>
                    <Stepper
                      label={`sets for ${def.name}`}
                      value={setsPerSide}
                      min={1}
                      max={8}
                      onChange={(n) => save(S.setWorkingSets(draft, inst.id, n))}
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
            {coach && <p className="hint center">Opens in guided mode, one set at a time. Switch to the full list any time.</p>}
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
      {draft && swapFor && <SwapSheet session={draft} inst={swapFor} onClose={() => setSwapFor(null)} />}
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
    setNow(Date.now()); // F-05: refresh as soon as a timer starts, not on the next tick
    const t = setInterval(() => setNow(Date.now()), 250);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [active]);
  // F-05: never render with a clock older than this render (a timer started minutes after mount would
  // otherwise flash an inflated remaining time for one frame).
  return active ? Math.max(now, Date.now()) : now;
}

function Logger({ session }: { session: Session }) {
  const { data, saveSession, updateProfile } = useStore();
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
      setToast(r.reason === 'pain_stopped' ? 'This movement was stopped for pain.' : r.reason === 'zero_value' ? 'Enter at least 1 rep or 1 second to log this set.' : 'Enter reps or seconds first.');
      return;
    }
    let next = r.session;
    const remaining = S.countSets(next);
    // A unilateral set pair rests after the second side; a light practice set gets a shorter rest.
    const pairOpen = set.side === 'left' && inst.sets.some((x) => x.side === 'right' && !x.completed && x.type === set.type);
    const rest = set.type === 'practice' ? Math.min(CONFIG.practiceRestSec, inst.restSec) : inst.restSec;
    if (rest > 0 && remaining.completed < remaining.planned && !pairOpen) next = S.startRest(next, rest, inst.id);
    save(next);
  };
  const ctx: LogCtx = { session, save, sessions: data.sessions, unit, equipment, loads, onComplete };
  const mode = session.mode ?? (session.source === 'coach' ? 'guided' : 'list');
  const confirmPain = (inst: ExerciseInstance) => {
    save(S.reportPain(session, inst.id));
    // Pain also marks the movement to avoid, so the coach won't plan it until the user clears it.
    void updateProfile((p) => (p.restrictions.some((r) => r.exerciseId === inst.exerciseId) ? p : { ...p, restrictions: [...p.restrictions, { id: uid(), exerciseId: inst.exerciseId, source: 'pain', note: 'Reported pain during a workout', createdAt: nowIso() }] }));
  };

  return (
    <Screen
      title={session.title}
      actions={
        <button className="btn primary sm" onClick={() => setFinishing(true)}>
          Finish
        </button>
      }
    >
      <div className="row between wrap gap">
        <p className="mode-badge">
          {session.source === 'coach' ? 'Coach plan' : 'Manual mode'} · {completed}/{planned} sets · started {session.startedAt ? new Date(session.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}
        </p>
        <Segmented label="Workout view" value={mode} onChange={(m) => save(S.setMode(session, m))} options={[{ id: 'guided', label: 'Guided' }, { id: 'list', label: 'List' }]} />
      </div>
      {hasUnverifiedAdjustable(equipment) && <p className="hint">Your adjustable dumbbell settings are marked “unsure.” Enter the real settings in Settings → Equipment so suggestions match what you have.</p>}
      <datalist id="known-loads">
        {loads.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
      {mode === 'guided' ? (
        <Guided ctx={ctx} onPain={setPainFor} onFinish={() => setFinishing(true)} onAdd={() => setPicking(true)} />
      ) : (
        <div className="stack">
          {session.exercises.map((inst) => (
            <ExerciseCard key={inst.id} ctx={ctx} inst={inst} onPain={() => setPainFor(inst)} />
          ))}
          <button className="btn ghost wide" onClick={() => setPicking(true)}>
            <Icon name="plus" size={18} /> Add exercise
          </button>
        </div>
      )}
      <RestBar session={session} save={save} />
      {/* The live region is always present: screen readers only announce changes inside one they already know. */}
      <div role="status">{toast && <div className="toast">{toast}</div>}</div>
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
          if (painFor) confirmPain(painFor);
          setPainFor(null);
        }}
        body={
          <>
            <p>Pain means stop. This movement will end for today: sets you completed stay logged and the remaining sets are removed.</p>
            <p>If pain is severe, doesn't settle, or comes with other worrying symptoms, stop training and seek appropriate medical advice. Repbound can't diagnose pain.</p>
            <p>The coach will leave this movement out of future plans until you clear it in Settings → Movements to avoid.</p>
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
  if (!def) return <UnknownExercise inst={inst} unit={unit} onRemove={() => save(S.removeExercise(session, inst.id))} />;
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
      <CoachNote session={session} inst={inst} save={save} unit={unit} />
      {prev && <p className="prev">Last time ({fmtDate(prev.dateKey)}): {summarizeSets(prev.sets, def, unit)}</p>}
      {def.convention === 'bodyweight' && <SetupNote ctx={ctx} inst={inst} />}
      {inst.painStopped && (
        <p className="stop-note" role="note">
          <Icon name="alert" size={16} /> Stopped for pain. No further sets today.
        </p>
      )}
      {/* F-07: a list of sets (each with its own labelled controls), not a table with cell-less rows. */}
      <div className="sets" role="list" aria-label={`${def.name} sets`}>
        {inst.sets.map((set, i) => (
          <div key={set.id} role="listitem">
            <SetRow ctx={ctx} index={i} def={def} inst={inst} set={set} />
            {effortTargets(inst).includes(set.id) && <EffortRow session={session} inst={inst} set={set} save={save} unit={unit} />}
          </div>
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
  void index;
  const same = inst.sets.filter((x) => x.type === set.type && (!def.unilateral || x.side === set.side));
  const n = same.findIndex((x) => x.id === set.id) + 1;
  // F-11: after a pain stop the logged sets are read-only history for this session (Q06).
  const locked = !!inst.painStopped;
  return (
    <div className={`set-row ${set.completed ? 'done' : ''}`}>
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
            disabled={locked}
            onCommit={(v) => upd(v === undefined ? { load: undefined } : { load: { value: v, unit: set.load?.unit ?? unit } })}
          />
          <small>{set.load?.unit ?? unit}{def.convention === 'per_dumbbell' ? '/db' : ''}</small>
        </span>
      )}
      {def.convention === 'band' && (
        <select className="text band" aria-label={`Band, set ${n}`} disabled={locked} value={set.bandLabel ?? ''} onChange={(e) => upd({ bandLabel: e.target.value || undefined })}>
          <option value="">Band…</option>
          {bandLabels(equipment).map((b) => (
            <option key={b} value={b}>{b || 'Unlabeled'}</option>
          ))}
        </select>
      )}
      {def.convention === 'bodyweight' && <span className="bw">BW</span>}
      <span className="field-inline">
        {def.metric === 'reps' ? (
          <NumField label={`Reps, set ${n}`} value={set.reps} placeholder="reps" disabled={locked} onCommit={(v) => upd({ reps: v })} />
        ) : (
          <NumField label={`Seconds, set ${n}`} value={set.seconds} placeholder="sec" disabled={locked} onCommit={(v) => upd({ seconds: v })} />
        )}
        <small>{def.metric === 'reps' ? 'reps' : 's'}</small>
      </span>
      <button className={`done-btn ${set.completed ? 'on' : ''}`} aria-pressed={set.completed} aria-label={set.completed ? `Set ${n} done. Tap to undo` : `Complete set ${n}`} onClick={() => onComplete(inst, set)} disabled={locked}>
        <Icon name="check" />
      </button>
      {unknownLoad && <p className="row-note">Not one of your listed weights. Check your equipment.</p>}
    </div>
  );
}

/** A movement this version doesn't know (e.g. from a backup made by another version). Kept as it is, never guessed at. */
function UnknownExercise({ inst, unit, onRemove }: { inst: ExerciseInstance; unit: 'lb' | 'kg'; onRemove: () => void }) {
  const logged = inst.sets.filter((x) => x.completed);
  return (
    <Card aria-label={inst.exerciseId}>
      <h2 className="ex-title">{inst.exerciseId}</h2>
      <p className="hint">This version of Repbound doesn't know this movement, so it can't guide it. {logged.length > 0 ? 'The sets you logged are kept.' : 'You can remove it from this workout.'}</p>
      {logged.length > 0 ? (
        <p>{summarizeSets(logged, undefined, unit)}</p>
      ) : (
        <button className="btn ghost sm" onClick={onRemove}>
          Remove from this workout
        </button>
      )}
    </Card>
  );
}

/** `def` is undefined for a movement this version doesn't know: whatever was recorded is shown as it is. */
export function summarizeSets(sets: SetRecord[], def: ExerciseDefinition | undefined, unit: 'lb' | 'kg'): string {
  return sets
    .map((x) => {
      const side = x.side && x.side !== 'both' ? `${x.side[0]!.toUpperCase()} ` : '';
      const load = x.load ? formatLoad(x.load.value, x.load.unit, unit) + ' × ' : x.bandLabel ? `${x.bandLabel} × ` : '';
      const timed = def ? def.metric === 'time' : x.reps === undefined && x.seconds !== undefined;
      const amt = timed ? `${trimNum(x.seconds ?? 0)}s` : `${x.reps ?? 0}`;
      return side + load + amt;
    })
    .join(', ');
}

function RestBar({ session, save }: { session: Session; save: (s: Session) => void }) {
  const timer = session.restTimer;
  const now = useNow(!!timer);
  const [buzzed, setBuzzed] = useState<number | null>(null);
  const left = timer ? restRemainingSec(timer.endsAt, now) : 0;
  const over = !!timer && left === 0;
  // Announced once when the rest ends; the countdown itself is never read out every second.
  const announce = <span className="sr-only" role="status">{over ? 'Rest is over.' : ''}</span>;
  if (!timer) return announce;
  if (left === 0 && buzzed !== timer.endsAt) {
    setBuzzed(timer.endsAt);
    try {
      navigator.vibrate?.(200);
    } catch {
      /* optional */
    }
  }
  return (
    <>
    {announce}
    <div className={`rest-bar ${left === 0 ? 'over' : ''}`} role="timer" aria-live="off" aria-label="Rest timer">
      <Icon name="timer" />
      <span className="rest-time">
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
    </>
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

// ------------------------------------------------------------------ Guided view (same session record as the list view)

function Guided({ ctx, onPain, onFinish, onAdd }: { ctx: LogCtx; onPain: (i: ExerciseInstance) => void; onFinish: () => void; onAdd: () => void }) {
  const { session, save, sessions, unit, equipment, loads } = ctx;
  const pos = S.guidedPosition(session);
  const [view, setView] = useState<number | null>(null);
  const [hold, setHold] = useState<{ inst: string; set: string } | null>(null);
  const total = session.exercises.length;
  let idx = view ?? pos.index;
  if (hold) {
    const h = session.exercises.findIndex((e) => e.id === hold.inst);
    if (h >= 0) idx = h;
  }
  idx = Math.min(Math.max(0, idx), Math.max(0, total - 1));
  const inst = session.exercises[idx];
  const allDone = session.exercises.every((e) => e.painStopped || e.sets.every((x) => x.completed));

  if (!inst)
    return (
      <Card className="empty">
        <p>No exercises in this workout.</p>
        <button className="btn ghost wide" onClick={onAdd}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
      </Card>
    );
  const def = getExercise(inst.exerciseId);
  const nav = (
    <div className="row between">
      <button className="icon-btn" aria-label="Previous exercise" disabled={idx === 0} onClick={() => { setHold(null); setView(idx - 1); }}>
        <Icon name="prev" />
      </button>
      <p className="guided-pos" aria-live="polite">
        Exercise {idx + 1} of {total}
      </p>
      <button className="icon-btn" aria-label="Next exercise" disabled={idx >= total - 1} onClick={() => { setHold(null); setView(idx + 1); }}>
        <Icon name="next" />
      </button>
    </div>
  );
  if (!def)
    return (
      <div className="stack guided">
        {nav}
        <UnknownExercise inst={inst} unit={unit} onRemove={() => { setHold(null); setView(null); save(S.removeExercise(session, inst.id)); }} />
        <button className="btn ghost wide" onClick={onFinish}>Finish workout</button>
      </div>
    );
  const prev = S.previousPerformance(sessions, def.id, session.id);
  const heldSet = hold ? inst.sets.find((x) => x.id === hold.set) : undefined;
  const open = heldSet ? undefined : inst.painStopped ? undefined : inst.sets.find((x) => !x.completed);
  const next = () => {
    setHold(null);
    setView(null);
  };
  const complete = (set: SetRecord) => {
    const showEffort = effortTargets(inst).includes(set.id);
    ctx.onComplete(inst, set);
    if (inst.painStopped || !hasAmount(set)) return; // completion refused (blank, 0 reps/seconds or pain stop); toast explains
    if (showEffort) setHold({ inst: inst.id, set: set.id });
    else if (view !== null && !inst.sets.some((x) => !x.completed && x.id !== set.id)) setView(null);
  };
  const working = inst.sets.filter((x) => x.type === 'working' && (!def.unilateral || x.side !== 'right'));
  const target = def.metric === 'time' ? `${inst.targetSeconds ?? '—'}s` : `${inst.targetRepsMin ?? '?'}–${inst.targetRepsMax ?? '?'} reps`;
  const label = (x: SetRecord) => {
    if (x.type === 'practice') return 'Practice set · light, learn the movement';
    if (x.type === 'warmup') return 'Warm-up set';
    const k = inst.sets.filter((y) => y.type === 'working' && (!def.unilateral || y.side === x.side)).findIndex((y) => y.id === x.id) + 1;
    return `Set ${k} of ${working.length}${x.side && x.side !== 'both' ? ` · ${x.side === 'left' ? 'left' : 'right'} side` : ''}`;
  };
  const nextName = session.exercises.slice(idx + 1).find((e) => !e.painStopped && e.sets.some((x) => !x.completed));

  return (
    <div className="stack guided">
      {nav}
      <Card className={`hero guided-card ${inst.painStopped ? 'stopped' : ''}`} aria-label={def.name}>
        <div className="row between">
          <h2 className="ex-title">{def.name}</h2>
          <a className="icon-btn" href={`#/exercise/${def.id}`} aria-label={`How to do ${def.name}`}>
            <Icon name="info" />
          </a>
        </div>
        <p className="muted sm">
          Target {target} · rest {inst.restSec}s
        </p>
        <CoachNote session={session} inst={inst} save={save} unit={unit} />
        {prev && <p className="prev">Last time ({fmtDate(prev.dateKey)}): {summarizeSets(prev.sets, def, unit)}</p>}
        {def.convention === 'bodyweight' && <SetupNote ctx={ctx} inst={inst} />}
        {inst.painStopped && (
          <p className="stop-note" role="note">
            <Icon name="alert" size={16} /> Stopped for pain. No further sets today.
          </p>
        )}
        {open && (
          <div className="guided-set">
            <p className="eyebrow">{label(open)}</p>
            <GuidedFields ctx={ctx} def={def} inst={inst} set={open} />
            <button className="btn primary wide big" onClick={() => complete(open)}>
              <Icon name="check" /> Complete set
            </button>
          </div>
        )}
        {heldSet && (
          <div className="guided-set">
            <p className="eyebrow">{label(heldSet)} · done</p>
            <p>{summarizeSets([heldSet], def, unit)}</p>
            <EffortRow session={session} inst={inst} set={heldSet} save={save} unit={unit} />
            <button className="btn primary wide" onClick={next}>
              {inst.sets.some((x) => !x.completed) ? 'Next set' : nextName ? `Next: ${getExercise(nextName.exerciseId)?.name ?? 'exercise'}` : 'Continue'}
            </button>
          </div>
        )}
        {!open && !heldSet && !inst.painStopped && (
          <div className="guided-set">
            <p className="ok">All sets done for this movement.</p>
            {S.effortSet(inst)?.completed && <EffortRow session={session} inst={inst} set={S.effortSet(inst)!} save={save} unit={unit} />}
          </div>
        )}
        {!inst.painStopped && (
          <div className="row between">
            <button className="btn ghost sm" onClick={() => save(S.addSet(session, inst.id))}>
              <Icon name="plus" size={16} /> Set
            </button>
            <button className="btn ghost sm warn" onClick={() => onPain(inst)}>
              Report pain
            </button>
          </div>
        )}
      </Card>
      {allDone ? (
        <Card className="hero">
          <h2>All planned sets are done</h2>
          <button className="btn primary wide big" onClick={onFinish}>
            Finish workout
          </button>
        </Card>
      ) : (
        nextName && <p className="hint">Up next: {getExercise(nextName.exerciseId)?.name}</p>
      )}
      <ol className="guided-map" aria-label="Exercises in this workout">
        {session.exercises.map((e, i) => {
          const d = e.sets.filter((x) => x.completed).length;
          return (
            <li key={e.id}>
              <button className={`chip ${i === idx ? 'on' : ''}`} onClick={() => { setHold(null); setView(i); }} aria-current={i === idx ? 'step' : undefined}>
                {getExercise(e.exerciseId)?.name ?? e.exerciseId} <small>{e.painStopped ? 'stopped' : `${d}/${e.sets.length}`}</small>
              </button>
            </li>
          );
        })}
      </ol>
      <button className="btn ghost wide" onClick={onAdd}>
        <Icon name="plus" size={18} /> Add exercise
      </button>
      {hasUnverifiedAdjustable(equipment) && loads.length === 0 && <p className="hint">Enter your real dumbbell settings in Settings → Equipment so weights can be suggested.</p>}
    </div>
  );
}

function GuidedFields({ ctx, def, inst, set }: { ctx: LogCtx; def: ExerciseDefinition; inst: ExerciseInstance; set: SetRecord }) {
  const { session, save, unit, equipment, loads } = ctx;
  const upd = (patch: Partial<SetRecord>) => save(S.updateSet(session, inst.id, set.id, patch));
  const unknownLoad = set.load && (def.convention === 'per_dumbbell' || def.convention === 'total') && loads.length > 0 && !isKnownLoad(equipment, set.load.value, set.load.unit);
  return (
    <div className="guided-fields">
      {(def.convention === 'per_dumbbell' || def.convention === 'total') && (
        <label className="big-field">
          <span>Weight{def.convention === 'per_dumbbell' ? ' per dumbbell' : ' (total)'}</span>
          <span className="row gap-sm">
            <NumField decimal className="big" label={`Weight ${def.convention === 'per_dumbbell' ? 'per dumbbell' : 'total'}`} value={set.load?.value} list="known-loads" placeholder="wt" onCommit={(v) => upd(v === undefined ? { load: undefined } : { load: { value: v, unit: set.load?.unit ?? unit } })} />
            <small>{set.load?.unit ?? unit}</small>
          </span>
        </label>
      )}
      {def.convention === 'band' && (
        <label className="big-field">
          <span>Band</span>
          <select className="text" aria-label="Band" value={set.bandLabel ?? ''} onChange={(e) => upd({ bandLabel: e.target.value || undefined })}>
            <option value="">Band…</option>
            {bandLabels(equipment).map((b) => (
              <option key={b} value={b}>{b || 'Unlabeled'}</option>
            ))}
          </select>
        </label>
      )}
      <label className="big-field">
        <span>{def.metric === 'reps' ? 'Reps' : 'Seconds'}</span>
        {def.metric === 'reps' ? (
          <NumField className="big" label="Reps" value={set.reps} placeholder="reps" onCommit={(v) => upd({ reps: v })} />
        ) : (
          <NumField className="big" label="Seconds" value={set.seconds} placeholder="sec" onCommit={(v) => upd({ seconds: v })} />
        )}
      </label>
      {unknownLoad && <p className="row-note">Not one of your listed weights. Check your equipment.</p>}
    </div>
  );
}

function SetupNote({ ctx, inst }: { ctx: LogCtx; inst: ExerciseInstance }) {
  const [text, setText] = useState(inst.note ?? '');
  useEffect(() => setText(inst.note ?? ''), [inst.id, inst.note]);
  return (
    <label className="field">
      <span>Setup used (e.g. kitchen counter, step height)</span>
      <input className="text" value={text} placeholder="Describe your support or position" onChange={(e) => setText(e.target.value)} onBlur={() => text !== (inst.note ?? '') && ctx.save(S.updateInstance(ctx.session, inst.id, { note: text.trim() || undefined }))} />
    </label>
  );
}

function SwapSheet({ session, inst, onClose }: { session: Session; inst: ExerciseInstance; onClose: () => void }) {
  const { data, saveSession } = useStore();
  const equipment = useActiveEquipment();
  const used = session.exercises.map((e) => e.exerciseId);
  const list = substitutes(inst.exerciseId, { profile: data.profile, equipment, sessions: data.sessions, ...(session.readiness ? { readiness: session.readiness } : {}) }, used);
  const pick = (def: ExerciseDefinition) => {
    const rec = recommend(def, { sessions: data.sessions, equipment, unit: data.settings.unit, assessment: assessReadiness(session.readiness), excludeSessionId: session.id });
    const sets = Math.max(1, inst.targetSets);
    const replacement = plannedInstance({ def, rec, sets, restSec: def.restSec, compound: def.compound, slot: 'acc' });
    void saveSession(S.swapExercise(session, inst.id, def.id, replacement));
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`Swap ${getExercise(inst.exerciseId)?.name ?? ''}`}>
      {list.length === 0 ? (
        <p className="muted">No suitable substitute for your equipment and settings. You can remove it, or add any exercise from the library.</p>
      ) : (
        <ul className="pick-list">
          {list.map((d) => (
            <li key={d.id}>
              <button className="pick" onClick={() => pick(d)}>
                <span className="pick-name">{d.name}</span>
                <span className="pick-meta">Same pattern · history kept separately</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
