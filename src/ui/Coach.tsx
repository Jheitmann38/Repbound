import { useState } from 'react';
import { useActiveEquipment, useStore } from '../data/store.tsx';
import type { EnergyLevel, ExerciseInstance, MuscleGroup, Readiness, RirBand, Session, SetRecord, SleepLevel, SorenessLevel } from '../domain/types.ts';
import { getExercise, MUSCLE_LABEL } from '../domain/exercises.ts';
import * as S from '../domain/session.ts';
import { dateKey, formatLoad, localTimeZone, nowIso, uid } from '../domain/util.ts';
import { assessReadiness, planSession, planToSession, practiceAdvice, reasonText, recommendedTargetId, TARGET_OPTIONS, targetId, type Plan } from '../domain/coach/index.ts';
import { Chips, go, Icon, Segmented, Sheet } from './common.tsx';

const REGIONS = (Object.keys(MUSCLE_LABEL) as MuscleGroup[]).map((id) => ({ id, label: MUSCLE_LABEL[id] }));

// ------------------------------------------------------------------ weekly target

export function WeeklyTargetPicker({ compact }: { compact?: boolean }) {
  const { data, updateProfile } = useStore();
  const rec = recommendedTargetId(data.profile.experience);
  const current = targetId(data.profile.weeklyTarget);
  const chosen = TARGET_OPTIONS.find((o) => o.id === current);
  return (
    <div className="stack sm">
      <div className="segmented" role="radiogroup" aria-label="Workouts per week">
        {TARGET_OPTIONS.map((o) => (
          <button
            key={o.id}
            role="radio"
            aria-checked={current === o.id}
            className={current === o.id ? 'on' : ''}
            onClick={() => void updateProfile((p) => ({ ...p, weeklyTarget: { ...o.target } }))}
          >
            {o.label.replace(' a week', '')}
            {o.id === rec && <span className="rec-dot" aria-label="recommended"> ★</span>}
          </button>
        ))}
      </div>
      {!compact && (
        <p className="hint">
          {chosen ? chosen.note : `★ Recommended for ${data.profile.experience === 'some' ? 'lifters with some experience' : data.profile.experience === 'returning' ? 'a return to training' : 'beginners'}: ${TARGET_OPTIONS.find((o) => o.id === rec)!.label}. ${TARGET_OPTIONS.find((o) => o.id === rec)!.note}`}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ readiness → plan

interface StartOpts {
  minutes: number;
  recovery?: boolean;
}

/** Compact one-sheet readiness check, then builds the plan as an editable draft. */
export function ReadinessSheet({ open, opts, onClose }: { open: boolean; opts: StartOpts; onClose: () => void }) {
  const { data, saveSession, deleteSession, updateProfile } = useStore();
  const equipment = useActiveEquipment();
  const [sleep, setSleep] = useState<SleepLevel | ''>('');
  const [energy, setEnergy] = useState<EnergyLevel | ''>('');
  const [soreness, setSoreness] = useState<SorenessLevel | ''>('');
  const [soreRegions, setSoreRegions] = useState<MuscleGroup[]>([]);
  const [pain, setPain] = useState<'no' | 'yes' | ''>('');
  const [painRegions, setPainRegions] = useState<MuscleGroup[]>([]);
  const [unwell, setUnwell] = useState(false);
  const [restPlan, setRestPlan] = useState<Plan | null>(null);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const build = (readiness: Readiness) => {
    const tz = localTimeZone();
    const plan = planSession({ profile: data.profile, equipment, sessions: data.sessions, unit: data.settings.unit, readiness, minutes: opts.minutes, todayKey: dateKey(new Date(), tz), ...(opts.recovery ? { recovery: true } : {}) });
    // Recovery check-in: the readiness check recommended recovery, or the user chose "Recovery instead".
    // Unwell → rest is never recorded. One saved check-in per day, however often it's selected.
    const today = dateKey(new Date(), tz);
    const tier = assessReadiness(readiness).tier;
    const source = tier === 'recovery' ? 'readiness' : opts.recovery && tier !== 'stop' ? 'user' : undefined;
    if (source && !(data.profile.checkIns ?? []).some((c) => c.dateKey === today)) {
      void updateProfile((p) => (p.checkIns ?? []).some((c) => c.dateKey === today) ? p : { ...p, checkIns: [...(p.checkIns ?? []), { id: uid(), at: nowIso(), dateKey: today, timezone: tz, recommended: 'recovery', source }] });
    }
    if (plan.kind === 'rest') return setRestPlan(plan);
    // Replace any older coach draft so only one plan waits at a time.
    const old = data.sessions.filter((s) => s.status === 'draft');
    const draft = planToSession(plan, { timeZone: tz, readiness, ...(equipment ? { equipmentProfileId: equipment.id } : {}) });
    // Saves run in order in the store's queue. Not awaited one by one: a failed delete must not drop the new plan.
    for (const o of old) void deleteSession(o.id);
    void saveSession(draft);
    if (data.profile.sessionMinutes !== opts.minutes) void updateProfile((p) => ({ ...p, sessionMinutes: opts.minutes }));
    reset();
    onClose();
    go('train');
  };
  const reset = () => {
    setSleep('');
    setEnergy('');
    setSoreness('');
    setSoreRegions([]);
    setPain('');
    setPainRegions([]);
    setUnwell(false);
    setRestPlan(null);
  };

  const answered = sleep || energy || soreness || pain || unwell;
  const submit = () =>
    build({
      at: nowIso(),
      skipped: false,
      ...(sleep ? { sleep } : {}),
      ...(energy ? { energy } : {}),
      ...(soreness ? { soreness } : {}),
      ...(soreness === 'strong' && soreRegions.length ? { sorenessRegions: soreRegions } : {}),
      ...(pain ? { pain: pain === 'yes' } : {}),
      ...(pain === 'yes' && painRegions.length ? { painRegions } : {}),
      ...(unwell ? { unwell: true } : {}),
    });

  return (
    <Sheet open={open} onClose={() => { reset(); onClose(); }} title={restPlan ? 'Rest today' : 'Quick check-in'}>
      {restPlan ? (
        <div className="stack">
          <p>{reasonText('READINESS_STOP')}</p>
          <p className="hint">Repbound can't assess symptoms. If something feels seriously wrong, contact a medical professional or emergency services.</p>
          <button className="btn primary wide" onClick={() => { reset(); onClose(); }}>OK</button>
        </div>
      ) : (
        <div className="stack readiness">
          <button className="btn primary wide big" onClick={() => build({ at: nowIso(), skipped: false, sleep: 'good', energy: 'ready', soreness: 'none', pain: false })}>
            <Icon name="check" /> All good today
          </button>
          <p className="hint center">Or tell the coach what's different:</p>
          <fieldset className="field">
            <legend>Sleep last night</legend>
            <Segmented<SleepLevel> label="Sleep" value={sleep as SleepLevel} onChange={setSleep} options={[{ id: 'good', label: 'Good' }, { id: 'okay', label: 'Okay' }, { id: 'poor', label: 'Poor' }]} />
          </fieldset>
          <fieldset className="field">
            <legend>Energy</legend>
            <Segmented<EnergyLevel> label="Energy" value={energy as EnergyLevel} onChange={setEnergy} options={[{ id: 'ready', label: 'Ready' }, { id: 'low', label: 'Low' }, { id: 'very_low', label: 'Very low' }]} />
          </fieldset>
          <fieldset className="field">
            <legend>Muscle soreness</legend>
            <Segmented<SorenessLevel> label="Soreness" value={soreness as SorenessLevel} onChange={setSoreness} options={[{ id: 'none', label: 'None' }, { id: 'mild', label: 'Mild' }, { id: 'strong', label: 'Strong' }]} />
            {soreness === 'strong' && <Chips<MuscleGroup> label="Very sore areas" selected={soreRegions} onToggle={(m) => setSoreRegions(toggle(soreRegions, m))} options={REGIONS} />}
          </fieldset>
          <fieldset className="field">
            <legend>Pain (not just soreness)</legend>
            <Segmented label="Pain" value={pain as 'no' | 'yes'} onChange={setPain} options={[{ id: 'no', label: 'No' }, { id: 'yes', label: 'Yes' }]} />
            {pain === 'yes' && (
              <>
                <Chips<MuscleGroup> label="Where" selected={painRegions} onToggle={(m) => setPainRegions(toggle(painRegions, m))} options={REGIONS} />
                <p className="hint">Movements for those areas are left out today. Pain that's severe or doesn't settle needs professional advice.</p>
              </>
            )}
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={unwell} onChange={(e) => setUnwell(e.target.checked)} />
            <span>I feel unwell or have worrying symptoms</span>
          </label>
          <button className="btn ghost wide" onClick={submit} disabled={!answered}>
            Build my workout
          </button>
          <button className="link" onClick={() => build({ at: nowIso(), skipped: true })}>
            Skip check-in (coach holds weights steady)
          </button>
        </div>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ coach note on an exercise

const CONF_LABEL = { unverified: 'Not tested', calibrating: 'Calibrating', established: 'Established' } as const;

export function CoachNote({ session, inst, save, unit }: { session: Session; inst: ExerciseInstance; save: (s: Session) => void; unit: 'lb' | 'kg' }) {
  const c = inst.coach;
  if (!c) return null;
  const main = c.reasons.find((r) => !['UNILATERAL_CONSERVATIVE', 'LIGHTEST_KNOWN_LOAD'].includes(r)) ?? c.reasons[0];
  const extra = c.reasons.filter((r) => r !== main);
  const opt = c.optionalLoad;
  const usingOpt = !!opt && inst.sets.some((x) => !x.completed && x.load?.value === opt.value && x.load.unit === opt.unit);
  return (
    <div className="coach-note">
      <p>
        <span className={`conf c-${c.confidence}`}>{CONF_LABEL[c.confidence]}</span> {main ? reasonText(main) : ''}
      </p>
      {extra.length > 0 && (
        <details>
          <summary>More detail</summary>
          <ul>
            {extra.map((r) => (
              <li key={r}>{reasonText(r)}</li>
            ))}
          </ul>
        </details>
      )}
      {opt && !inst.painStopped && (
        <button
          className="btn ghost sm"
          onClick={() => save(S.setOpenLoads(session, inst.id, usingOpt && c.recommendedLoad ? c.recommendedLoad : opt, 'working'))}
        >
          {usingOpt ? `Back to ${c.recommendedLoad ? formatLoad(c.recommendedLoad.value, c.recommendedLoad.unit, unit) : 'recommended'}` : `Use ${formatLoad(opt.value, opt.unit, unit)} (big jump)`}
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ effort (last set only) and practice feedback

const WORK_RIR: { id: RirBand; label: string; aria: string }[] = [
  { id: '4+', label: '4+', aria: '4 or more reps left' },
  { id: '2-3', label: '2–3', aria: '2 to 3 reps left' },
  { id: '1', label: '1', aria: '1 rep left' },
  { id: '0', label: '0', aria: 'No reps left' },
];
const PRACTICE: { id: RirBand; label: string }[] = [
  { id: '4+', label: 'Easy' },
  { id: '2-3', label: '2–3 left' },
  { id: '0', label: 'Very hard' },
];

/** Shows after a practice set, or after the last working set of a movement. Optional: skipping is fine. */
export function EffortRow({ session, inst, set, save, unit }: { session: Session; inst: ExerciseInstance; set: SetRecord; save: (s: Session) => void; unit: 'lb' | 'kg' }) {
  const equipment = useActiveEquipment();
  if (!set.completed || inst.painStopped) return null;
  const upd = (patch: Partial<SetRecord>) => save(S.updateSet(session, inst.id, set.id, patch));
  if (set.type === 'practice') {
    const advice = practiceAdvice(set.rir, set.load, equipment);
    return (
      <div className="effort" role="group" aria-label="How did the practice set feel?">
        <span className="label-sm">Practice set felt</span>
        <div className="effort-chips">
          {PRACTICE.map((o) => (
            <button key={o.id} className={`chip ${set.rir === o.id ? 'on' : ''}`} aria-pressed={set.rir === o.id} onClick={() => upd({ rir: set.rir === o.id ? undefined : o.id })}>
              {o.label}
            </button>
          ))}
        </div>
        {advice.kind === 'try_next' && (
          <button className="btn ghost sm" onClick={() => save(S.setOpenLoads(session, inst.id, advice.load, 'working'))}>
            Felt easy: use {formatLoad(advice.load.value, advice.load.unit, unit)} for working sets
          </button>
        )}
        {advice.kind === 'lighter' && (
          <p className="hint">
            {advice.load ? (
              <button className="btn ghost sm" onClick={() => save(S.setOpenLoads(session, inst.id, advice.load!, 'working'))}>
                Use lighter {formatLoad(advice.load.value, advice.load.unit, unit)}
              </button>
            ) : (
              'Keep it light: fewer reps or an easier version (see How to). If it hurt, use Report pain.'
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="effort" role="group" aria-label="Reps left in the tank on the last set">
      <span className="label-sm">Reps left?</span>
      <div className="effort-chips">
        {WORK_RIR.map((o) => (
          <button key={o.id} className={`chip num-chip ${set.rir === o.id ? 'on' : ''}`} aria-pressed={set.rir === o.id} aria-label={o.aria} onClick={() => upd({ rir: set.rir === o.id ? undefined : o.id })}>
            {o.label}
          </button>
        ))}
        <button
          className={`icon-btn sm incomplete-btn ${set.incomplete ? 'on' : ''}`}
          aria-pressed={!!set.incomplete}
          aria-label="Couldn't finish this set"
          title="Couldn't finish this set"
          onClick={() => upd(set.incomplete ? { incomplete: undefined } : { incomplete: true, rir: '0' })}
        >
          <Icon name="flag" size={20} />
        </button>
      </div>
      <FormReport session={session} inst={inst} save={save} />
    </div>
  );
}

type FormChoice = 'clean' | 'breakdown' | 'none';
const FORM_OPTIONS: { id: FormChoice; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'breakdown', label: 'Broke down' },
  { id: 'none', label: 'Not reported' },
];

/**
 * Movement-level form report (v6), shown with the last working set in guided and list mode (same component).
 * Optional. Scoped to every working set of this movement in this workout, both sides. Clean is needed before
 * the coach suggests a heavier weight; "Broke down" holds it (twice in a row steps back).
 */
function FormReport({ session, inst, save }: { session: Session; inst: ExerciseInstance; save: (s: Session) => void }) {
  const working = inst.sets.filter((x) => x.type === 'working' && x.completed);
  const ticked = working.filter((x) => x.form === 'clean').length;
  return (
    <div className="form-report">
      <span className="label-sm">Form on every working set of this movement</span>
      <Segmented<FormChoice>
        label="Form on every working set of this movement"
        options={FORM_OPTIONS}
        value={inst.form ?? 'none'}
        onChange={(v) => save(S.setMovementForm(session, inst.id, v === 'none' ? undefined : v))}
      />
      <p className="hint">
        {inst.form === 'breakdown'
          ? 'Noted. Next time keeps the same setup. These sets won\'t count as records.'
          : inst.form === 'clean'
            ? 'Clean on every set lets the coach suggest the next weight when you also had reps to spare.'
            : 'Optional. The coach only suggests a heavier weight after you mark Clean.'}
        {!inst.form && ticked > 0 ? ` Marked clean earlier on ${ticked} of ${working.length} set${working.length === 1 ? '' : 's'}.` : ''}
      </p>
    </div>
  );
}

/** Sets that should show the effort row: practice sets and the last working set (per side for unilateral, the last one). */
export function effortTargets(inst: ExerciseInstance): string[] {
  const ids = inst.sets.filter((x) => x.type === 'practice').map((x) => x.id);
  const last = S.effortSet(inst);
  if (last) ids.push(last.id);
  return ids;
}

export function exerciseName(id: string): string {
  return getExercise(id)?.name ?? id;
}
