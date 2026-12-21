import { useMemo, useState } from 'react';
import { useActiveEquipment, useStore } from '../data/store.tsx';
import { EXERCISES, getExercise, MUSCLE_LABEL, PATTERN_LABEL, type ExerciseDefinition } from '../domain/exercises.ts';
import { exerciseAvailability, REQUIREMENT_LABEL } from '../domain/equipment.ts';
import { Confirm, Icon, Screen, Sheet } from './common.tsx';
import { nowIso } from '../domain/util.ts';
import { painFlagged, pickerGroups } from '../domain/coach/index.ts';

export function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => void }) {
  const { data } = useStore();
  const equipment = useActiveEquipment();
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<ExerciseDefinition | null>(null);
  const marked = useMemo(() => new Set(data.profile.restrictions.flatMap((r) => (r.exerciseId ? [r.exerciseId] : []))), [data.profile.restrictions]);
  // F-04: a pain report in any workout (not yet reviewed) warns here too, even if its restriction entry is gone (Q25).
  const pained = useMemo(() => new Set(EXERCISES.filter((e) => painFlagged(data.sessions, data.profile, e.id)).map((e) => e.id)), [data.sessions, data.profile]);
  const restricted = useMemo(() => new Set([...marked, ...pained]), [marked, pained]);

  const list = EXERCISES.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase()) || e.primary.some((m) => MUSCLE_LABEL[m].toLowerCase().includes(q.toLowerCase())));
  const groups = pickerGroups(list, equipment, restricted);
  const safeAlternatives = (e: ExerciseDefinition) =>
    e.alternatives.map(getExercise).filter((a): a is ExerciseDefinition => !!a && !restricted.has(a.id) && exerciseAvailability(a, equipment).available);

  const pick = (id: string) => {
    onPick(id);
    setPending(null);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add exercise">
      <input className="text search" type="search" placeholder="Search name or muscle" aria-label="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="pick-list" aria-label="Available exercises">
        {groups.available.map((e) => (
          <li key={e.id}>
            <button className="pick" onClick={() => pick(e.id)}>
              <span className="pick-name">{e.name}</span>
              <span className="pick-meta">{e.primary.map((m) => MUSCLE_LABEL[m]).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
      {groups.restricted.length > 0 && (
        <>
          <h3 className="group-label warn">Marked to avoid</h3>
          <ul className="pick-list">
            {groups.restricted.map((e) => (
              <li key={e.id}>
                <button className="pick restricted" onClick={() => setPending(e)}>
                  <span className="pick-name">
                    <Icon name="alert" size={16} /> {e.name}
                  </span>
                  <span className="pick-meta">{pained.has(e.id) ? 'You reported pain with this movement' : 'You marked this movement to avoid'}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {groups.unavailable.length > 0 && (
        <>
          <h3 className="group-label">Needs equipment you haven't listed</h3>
          <ul className="pick-list">
            {groups.unavailable.map((e) => (
              <li key={e.id}>
                <div className="pick disabled" aria-disabled="true">
                  <span className="pick-name">{e.name}</span>
                  <span className="pick-meta">Needs {exerciseAvailability(e, equipment).missing.map((m) => REQUIREMENT_LABEL[m]).join(', ')}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Confirm
        open={!!pending}
        title={pending && pained.has(pending.id) ? "You reported pain with this" : "You marked this to avoid"}
        danger
        confirmLabel="Add anyway"
        onCancel={() => setPending(null)}
        onConfirm={() => pending && pick(pending.id)}
        body={
          pending && (
            <>
              <p>
                {pained.has(pending.id) ? <>You reported pain with <strong>{pending.name}</strong>.</> : <>You marked <strong>{pending.name}</strong> as a movement to avoid.</>} Don't train through pain.
              </p>
              {safeAlternatives(pending).length > 0 && (
                <>
                  <p>Pain-free alternatives you can do with your equipment:</p>
                  <div className="stack sm">
                    {safeAlternatives(pending).map((a) => (
                      <button key={a.id} className="btn ghost" onClick={() => pick(a.id)}>
                        Add {a.name} instead
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )
        }
      />
    </Sheet>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const ex = getExercise(id);
  if (!ex) return <Screen title="Exercise not found" back="">The exercise could not be found.</Screen>;
  const target = ex.metric === 'time' ? `${ex.defaultSeconds}s hold` : ex.defaultReps ? `${ex.defaultReps[0]}–${ex.defaultReps[1]} reps` : '';
  return (
    <Screen title={ex.name} back="">
      <div className="stack">
        <div className="tags">
          <span className="tag">{PATTERN_LABEL[ex.pattern]}</span>
          {ex.primary.map((m) => (
            <span key={m} className="tag gold">{MUSCLE_LABEL[m]}</span>
          ))}
          <span className="tag">Level {ex.difficulty}</span>
        </div>
        <p className="muted">
          Typical: {target} · rest ~{Math.round(ex.restSec / 15) * 15}s ·{' '}
          {ex.convention === 'per_dumbbell' ? 'log weight per dumbbell' : ex.convention === 'total' ? 'log total weight' : ex.convention === 'band' ? 'log band label' : 'bodyweight'}
          {ex.unilateral ? ' · log each side' : ''}
        </p>
        <section className="card">
          <h2>Setup</h2>
          <p>{ex.setup}</p>
        </section>
        <section className="card">
          <h2>Movement</h2>
          <ol className="cues">
            {ex.cues.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
          <p>
            <strong>Breathing:</strong> {ex.breathing}
          </p>
        </section>
        <details className="card">
          <summary>
            <h2>Common mistakes</h2>
          </summary>
          <ul>
            {ex.mistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
        <section className="card warn-card">
          <h2>
            <Icon name="alert" size={18} /> Safety
          </h2>
          <ul>
            {ex.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
        <details className="card">
          <summary>
            <h2>Easier and harder versions</h2>
          </summary>
          <p><strong>Easier:</strong> {ex.regressions.join(' ')}</p>
          <p><strong>Harder:</strong> {ex.progressions.join(' ')}</p>
          {ex.alternatives.length > 0 && (
            <p>
              <strong>Alternatives:</strong>{' '}
              {ex.alternatives.map((a, i) => (
                <span key={a}>
                  {i > 0 && ', '}
                  <a href={`#/exercise/${a}`}>{getExercise(a)?.name}</a>
                </span>
              ))}
            </p>
          )}
        </details>
        <LearnChecklist id={ex.id} />
        <p className="hint">Instructions are original draft text pending expert review. No images or videos are included. Form is self-reported; the app cannot see your technique.</p>
      </div>
    </Screen>
  );
}

const LEARN_ITEMS = ['I read the setup', 'I read the movement cues and breathing', 'I read the safety notes'];

/** Self-reported learning checklist. Opening the page doesn't count: the user ticks every item and confirms. */
function LearnChecklist({ id }: { id: string }) {
  const { data, updateProfile } = useStore();
  const learnedAt = data.profile.learned?.[id];
  const [ticked, setTicked] = useState<boolean[]>(LEARN_ITEMS.map(() => false));
  if (learnedAt) {
    return (
      <section className="card">
        <h2>Learning checklist</h2>
        <p>
          <Icon name="check" size={18} /> You marked this movement as learned. This is your own check, not proof of perfect form.
        </p>
        <button
          className="btn ghost sm"
          onClick={() =>
            void updateProfile((p) => {
              const { [id]: _removed, ...rest } = p.learned ?? {};
              return { ...p, learned: rest };
            })
          }
        >
          Undo
        </button>
      </section>
    );
  }
  return (
    <section className="card">
      <h2>Learning checklist</h2>
      <ul className="learn-list">
        {LEARN_ITEMS.map((label, i) => (
          <li key={label}>
            <label>
              <input type="checkbox" checked={ticked[i]} onChange={(e) => setTicked(ticked.map((t, j) => (j === i ? e.target.checked : t)))} />
              {label}
            </label>
          </li>
        ))}
      </ul>
      <button className="btn primary sm" disabled={!ticked.every(Boolean)} onClick={() => void updateProfile((p) => ({ ...p, learned: { ...(p.learned ?? {}), [id]: nowIso() } }))}>
        Mark as learned
      </button>
    </section>
  );
}
