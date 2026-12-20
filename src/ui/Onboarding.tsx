import { useState } from 'react';
import { useActiveEquipment, useStore } from '../data/store.tsx';
import type { Experience, GoalId, MuscleGroup } from '../domain/types.ts';
import { emptyEquipmentProfile } from '../domain/defaults.ts';
import { EXERCISES, MUSCLE_LABEL } from '../domain/exercises.ts';
import { nowIso, uid } from '../domain/util.ts';
import { Chips, go, Segmented } from './common.tsx';
import { EquipmentEditor } from './EquipmentEditor.tsx';
import { WeeklyTargetPicker } from './Coach.tsx';

const STEPS = ['welcome', 'experience', 'goals', 'time', 'week', 'equipment', 'avoid', 'done'] as const;

export function Onboarding() {
  const { data, updateProfile, updateSettings, saveEquipment } = useStore();
  const p = data.profile;
  const equipment = useActiveEquipment();
  const [step, setStep] = useState(Math.min(p.onboarding.step, STEPS.length - 1));
  const [draftEq, setDraftEq] = useState(() => equipment ?? emptyEquipmentProfile());
  const name = STEPS[step]!;

  const goTo = (n: number) => {
    setStep(n);
    void updateProfile((x) => ({ ...x, onboarding: { status: 'in_progress', step: n } }));
  };
  const next = () => goTo(step + 1);
  const skip = () => {
    void updateProfile((x) => ({ ...x, onboarding: { status: 'skipped', step } }));
    go('today');
  };
  const finish = (to: string) => {
    void updateProfile((x) => ({ ...x, onboarding: { status: 'complete', step: STEPS.length - 1 } }));
    go(to);
  };

  return (
    <main className="onboarding" aria-labelledby="ob-title">
      <div className="ob-progress" aria-hidden="true">
        <div style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} />
      </div>
      <div className="ob-body">
        {name === 'welcome' && (
          <>
            <p className="eyebrow">Repbound</p>
            <h1 id="ob-title" className="display">Train for real.<br />Level up for fun.</h1>
            <p>Log your strength training with the clarity of a pro training log. A few quick questions help set up your equipment. Every question is optional.</p>
            <div className="notice">
              <strong>Your privacy</strong>
              <p>Everything you enter stays on this device. Repbound has no account, no server and no tracking. Export a backup regularly: clearing browser data or losing the device can erase it.</p>
            </div>
            <p className="hint">Repbound is not medical advice. Stop any exercise that causes pain, and get professional advice for persistent pain or unexplained fatigue.</p>
          </>
        )}
        {name === 'experience' && (
          <>
            <h1 id="ob-title">Your training experience</h1>
            <Segmented<Experience>
              label="Experience"
              value={p.experience}
              onChange={(experience) => void updateProfile((x) => ({ ...x, experience }))}
              options={[
                { id: 'new', label: 'New' },
                { id: 'some', label: 'Some' },
                { id: 'returning', label: 'Returning' },
                { id: 'unknown', label: 'Skip' },
              ]}
            />
            <p className="hint">You never need to know your max. Every exercise starts as “not tested.”</p>
          </>
        )}
        {name === 'goals' && (
          <>
            <h1 id="ob-title">Goals and focus</h1>
            <Chips<GoalId>
              label="Goals"
              selected={p.goals}
              onToggle={(g) => void updateProfile((x) => ({ ...x, goals: x.goals.includes(g) ? x.goals.filter((y) => y !== g) : [...x.goals, g] }))}
              options={[
                { id: 'muscle', label: 'Build muscle' },
                { id: 'strength', label: 'Get stronger' },
                { id: 'balanced', label: 'Balanced' },
                { id: 'consistency', label: 'Consistency' },
                { id: 'composition_tracking', label: 'Track composition (optional)' },
              ]}
            />
            <h2 className="sub">Priority muscle groups</h2>
            <Chips<MuscleGroup>
              label="Priority muscle groups"
              selected={p.priorityGroups}
              onToggle={(g) => void updateProfile((x) => ({ ...x, priorityGroups: x.priorityGroups.includes(g) ? x.priorityGroups.filter((y) => y !== g) : [...x.priorityGroups, g] }))}
              options={(Object.keys(MUSCLE_LABEL) as MuscleGroup[]).map((id) => ({ id, label: MUSCLE_LABEL[id] }))}
            />
            <p className="hint">Priorities add emphasis later; legs, core and pulling are still trained.</p>
          </>
        )}
        {name === 'time' && (
          <>
            <h1 id="ob-title">Typical session length</h1>
            <Segmented
              label="Typical minutes"
              value={String(p.sessionMinutes ?? '')}
              onChange={(v) => void updateProfile((x) => ({ ...x, sessionMinutes: Number(v) }))}
              options={['15', '20', '25', '30', '45'].map((m) => ({ id: m, label: `${m}m` }))}
            />
            <h2 className="sub">Units</h2>
            <Segmented label="Units" value={data.settings.unit} onChange={(unit) => void updateSettings({ unit })} options={[{ id: 'lb', label: 'Pounds (lb)' }, { id: 'kg', label: 'Kilograms (kg)' }]} />
          </>
        )}
        {name === 'week' && (
          <>
            <h1 id="ob-title">Workouts per week</h1>
            <p>How many sessions would you like to aim for? Any day works; there's no penalty for rest or missed days. ★ marks the recommendation for your experience.</p>
            <WeeklyTargetPicker />
          </>
        )}
        {name === 'equipment' && (
          <>
            <h1 id="ob-title">Your equipment</h1>
            <p className="hint">Enter only what you actually have. You can add a gym profile later in Settings.</p>
            <EquipmentEditor
              profile={draftEq}
              unit={data.settings.unit}
              onChange={(e) => {
                setDraftEq(e);
                void saveEquipment({ ...e, active: true });
              }}
            />
          </>
        )}
        {name === 'avoid' && (
          <>
            <h1 id="ob-title">Movements to avoid</h1>
            <p>Optional. If any movement is painful for you, mark it here. Repbound will warn you before you add it. This is not a diagnosis.</p>
            <Chips<string>
              label="Movements to avoid"
              selected={p.restrictions.flatMap((r) => (r.exerciseId ? [r.exerciseId] : []))}
              onToggle={(id) =>
                void updateProfile((x) => ({
                  ...x,
                  restrictions: x.restrictions.some((r) => r.exerciseId === id)
                    ? x.restrictions.filter((r) => r.exerciseId !== id)
                    : [...x.restrictions, { id: uid(), exerciseId: id, createdAt: nowIso() }],
                }))
              }
              options={EXERCISES.map((e) => ({ id: e.id, label: e.name }))}
            />
          </>
        )}
        {name === 'done' && (
          <>
            <h1 id="ob-title" className="display">You're set.</h1>
            <p>Your coach plans each session from your equipment, check-in and history, and explains every recommendation. You can always edit the plan or build your own. RPG progression arrives in a later update.</p>
          </>
        )}
      </div>
      <footer className="ob-foot">
        {name === 'done' ? (
          <>
            <button className="btn ghost" onClick={() => finish('train')}>
              Build my own
            </button>
            <button className="btn primary" onClick={() => finish('today')}>
              See today's workout
            </button>
          </>
        ) : (
          <>
            {step > 0 ? (
              <button className="btn ghost" onClick={() => goTo(step - 1)}>
                Back
              </button>
            ) : (
              <button className="btn ghost" onClick={skip}>
                Skip setup
              </button>
            )}
            <button className="btn primary" onClick={next}>
              {name === 'welcome' ? 'Get started' : 'Continue'}
            </button>
          </>
        )}
      </footer>
      {step > 0 && name !== 'done' && (
        <button className="link skip-link" onClick={skip}>
          Skip the rest
        </button>
      )}
    </main>
  );
}
