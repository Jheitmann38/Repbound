import { useMemo } from 'react';
import { useLedger, useStore } from '../data/store.tsx';
import {
  avatarFor, buildEffort, buildSkillTree, effortText, fmtPoints, MAX_STAGE, PRIMARY_POINTS, RECENT_DAYS, SECONDARY_POINTS, setCosmeticShown, EFFORT_STAGES,
  type AvatarState, type EffortProfile, type GameReason, type LedgerEvent, type SkillNode, type SkillTree,
} from '../domain/game/index.ts';
import { getExercise } from '../domain/exercises.ts';
import { dateKey, localTimeZone } from '../domain/util.ts';
import { Avatar } from './Avatar.tsx';
import { Card, fmtDate, Icon, Screen } from './common.tsx';

const REASON_LABEL: Record<GameReason, string> = {
  WORKOUT_COMPLETED: 'Workout completed',
  WORKOUT_PARTIAL: 'Workout ended early, safely',
  DAY_ALREADY_CREDITED: 'Extra session today (already credited)',
  NO_ELIGIBLE_SETS: 'No eligible sets',
  TECHNIQUE_LEARNED: 'Learning checklist',
  WEEKLY_TARGET_MET: 'Weekly target reached',
  RECOVERY_CHECKIN: 'Recovery check-in',
  WORKOUT_SAME_DAY: 'Recovery check-in (workout credited that day)',
  QUEST_COMPLETE: 'Quest complete',
};

/** Local training date when the record has one; otherwise the local date of the timestamp. */
const when = (dateKey: string | undefined, at: string) => (dateKey ? fmtDate(dateKey) : new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));

function eventLabel(e: LedgerEvent, questTitle: (id: string) => string): string {
  if (e.rule === 'quest' && e.questId) return `Quest: ${questTitle(e.questId)}`;
  if (e.rule === 'technique') return `${REASON_LABEL[e.reason]}: ${getExercise(e.sourceId)?.name ?? e.sourceId}`;
  return REASON_LABEL[e.reason];
}

export function CharacterScreen() {
  const ledger = useLedger();
  const { data, updateProfile } = useStore();
  const avatar = avatarFor(ledger.totalXp, data.profile.avatar);
  const today = dateKey(new Date(), localTimeZone());
  const effort = useMemo(() => buildEffort(data.sessions, today), [data.sessions, today]);
  const setShown = (tier: number, shown: boolean) => void updateProfile((p) => ({ ...p, avatar: setCosmeticShown(p.avatar, tier, shown, avatar.level) }));
  const pct = Math.round((ledger.xpIntoLevel / ledger.xpPerLevel) * 100);
  const title = (id: string) => ledger.quests.find((q) => q.quest.id === id)?.quest.title ?? id;
  const recent = ledger.events.filter((e) => e.eligible).slice(-8).reverse();
  return (
    <Screen title="Character">
      <div className="stack">
        <Card className="hero character-card">
          <Avatar state={avatar} />
          <p className="eyebrow">Rank · {avatar.aura.label}</p>
          <h2>
            {ledger.rank} · Level {ledger.level}
          </h2>
          <div className="xp-bar" role="progressbar" aria-label="XP toward next level" aria-valuemin={0} aria-valuemax={ledger.xpPerLevel} aria-valuenow={ledger.xpIntoLevel}>
            <div style={{ width: `${pct}%` }} />
          </div>
          <p className="muted">
            {ledger.totalXp} XP total · {ledger.xpPerLevel - ledger.xpIntoLevel} XP to level {ledger.level + 1}
          </p>
          <p className="hint">Game progress—not measured muscle size. Gear is earned by level and never changes your body, plan or XP. XP rewards showing up, learning and recovering. It never rewards pain, volume, heavy load or weight loss, and rest days never cost XP.</p>
        </Card>

        <CosmeticsCard avatar={avatar} totalXp={ledger.totalXp} onToggle={setShown} />

        <EffortCard effort={effort} />

        <SkillTreeCard tree={buildSkillTree(ledger)} />

        <Card>
          <h2>Recent XP</h2>
          {recent.length ? (
            <ul className="history">
              {recent.map((e) => (
                <li key={e.id} className="history-item">
                  <span className="grow">{eventLabel(e, title)}</span>
                  <small>+{e.xp} · {when(e.dateKey, e.at)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No XP yet. Finish a workout, confirm your equipment or mark a movement as learned.</p>
          )}
        </Card>
      </div>
    </Screen>
  );
}

function progressText(n: SkillNode): string {
  const parts: string[] = [];
  if (n.target !== undefined) parts.push(`${n.current ?? 0} of ${n.target}`);
  if (n.note) parts.push(n.note);
  return parts.join(' · ');
}

/** Phase 3 Part 2A: achievements in four branches. State is read from the XP ledger; this view awards nothing. */
function SkillTreeCard({ tree }: { tree: SkillTree }) {
  return (
    <Card>
      <h2>Skill tree</h2>
      <p className="muted">
        {tree.earned} of {tree.total} achievements earned
      </p>
      {tree.branches.map((b) => (
        <section key={b.id} className="skill-branch" aria-labelledby={`branch-${b.id}`}>
          <h3 id={`branch-${b.id}`}>
            {b.title} <small className="muted">{b.earned}/{b.nodes.length}</small>
          </h3>
          <ol className="skill-nodes">
            {b.nodes.map((n) => {
              const a = n.achievement;
              const earned = n.state === 'earned';
              const progress = progressText(n);
              return (
                <li key={a.id} className={`skill-node ${earned ? 'earned' : 'locked'}`} data-quest={a.quest.id}>
                  <span className="skill-icon" aria-hidden="true">
                    <Icon name={a.icon} size={22} />
                  </span>
                  <div className="grow">
                    <div className="skill-head">
                      <strong>{a.quest.title}</strong>
                      <small className="muted">+{a.xp} XP</small>
                    </div>
                    <p className="skill-state">
                      {earned ? (
                        <>
                          <Icon name="check" size={14} /> Earned{n.at ? ` ${when(n.dateKey, n.at)}` : ''}
                        </>
                      ) : (
                        <>
                          <Icon name="lock" size={14} /> Locked{progress ? ` · ${progress}` : ''}
                        </>
                      )}
                    </p>
                    <p className="muted skill-desc">{a.quest.description}</p>
                    <p className="skill-req">
                      <span className="eyebrow">{earned ? 'Unlocked by' : 'To unlock'}</span> {a.requirement}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <p className="hint">Each achievement counts once. Achievements never change your plan, and pain-flagged sets never count.</p>
    </Card>
  );
}

/** Phase 3 Part 2B: ten cosmetic tiers from the reviewed package. Unlocked pieces can be shown or hidden. */
function CosmeticsCard({ avatar, totalXp, onToggle }: { avatar: AvatarState; totalXp: number; onToggle: (tier: number, shown: boolean) => void }) {
  const unlocked = avatar.cosmetics.filter((c) => c.unlocked).length;
  return (
    <Card>
      <h2>Gear</h2>
      <p className="muted">
        {unlocked} of {avatar.cosmetics.length} unlocked · {totalXp} XP
      </p>
      <ol className="cosmetics">
        {avatar.cosmetics.map((c) => (
          <li key={c.tier} className={`cosmetic ${c.unlocked ? 'unlocked' : 'locked'}`} data-tier={c.tier}>
            <span className="tier-badge" aria-hidden="true">
              {c.unlocked ? `L${c.level}` : <Icon name="lock" size={16} />}
            </span>
            <div className="grow">
              <strong>{c.name}</strong>
              <p className="muted skill-desc">{c.detail}</p>
              <small className="muted">{c.unlocked ? `Unlocked at level ${c.level}` : `Locked · unlocks at level ${c.level} · ${c.xpToUnlock} XP to go`}</small>
            </div>
            {c.unlocked && (
              <label className="check">
                <span className="sr-only">Show {c.name} on avatar</span>
                <span aria-hidden="true" className="muted">Show</span>
                <input type="checkbox" checked={c.equipped} onChange={(e) => onToggle(c.tier, e.target.checked)} />
              </label>
            )}
          </li>
        ))}
      </ol>
      <p className="hint">Gear is cosmetic. New pieces appear on your avatar when unlocked; hide any you like. Your choices are saved on this device and in backups.</p>
    </Card>
  );
}

/** Phase 3 Part 2B: training effort per muscle group. Read-only; feeds nothing. */
function EffortCard({ effort }: { effort: EffortProfile }) {
  return (
    <Card>
      <h2>Training effort by muscle group</h2>
      <p className="effort-note">Game progress—not measured muscle size.</p>
      <p className="muted">Stages grow with the sets you record, not with your body. They don't predict size, strength or change, and they never affect XP, rank or your plan.</p>
      {effort.empty && <p className="muted">No counted sets yet. Finish a workout and each working set lights up the groups it trains.</p>}
      <ul className="effort-list" aria-label="Training effort by muscle group">
        {effort.groups.map((g) => (
          <li key={g.group} className="effort-row" data-group={g.group} data-stage={g.stage}>
            <span className="name">{g.label}</span>
            <span className="stage" aria-hidden="true">
              {g.stageName} · {fmtPoints(g.points)}
            </span>
            <span className="effort-meter" aria-hidden="true">
              {Array.from({ length: MAX_STAGE }, (_, i) => (
                <span key={i} className={i < g.stage ? 'lit' : ''} />
              ))}
            </span>
            <span className="sr-only">{effortText(g)}</span>
            {g.recentPoints > 0 && (
              <small className="muted" aria-hidden="true">
                {fmtPoints(g.recentPoints)} in the last {RECENT_DAYS} days
              </small>
            )}
          </li>
        ))}
      </ul>
      <details className="calc">
        <summary>How this is calculated</summary>
        <ul className="muted">
          <li>Counts working sets you logged as done in finished workouts (completed or ended early).</li>
          <li>Warm-ups, practice sets, pain-flagged sets, movements stopped for pain and stopped workouts don't count.</li>
          <li>
            Each set adds {PRIMARY_POINTS} point to each main muscle group of the exercise and {SECONDARY_POINTS} to each helper group. A one-side set counts half, so left + right make one set.
          </li>
          <li>Weight, reps and volume don't change points: a set is a set.</li>
          <li>
            Stages by all-time points: {EFFORT_STAGES.map((s) => `${s.name} ${s.stage === 0 ? '0' : `${fmtPoints(s.minPoints)}+`}`).join(', ')}.
          </li>
          <li>{effort.countedSets ? `${fmtPoints(effort.countedSets)} sets counted so far.` : 'No sets counted yet.'}</li>
        </ul>
      </details>
    </Card>
  );
}
