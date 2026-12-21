import { useLedger } from '../data/store.tsx';
import { buildSkillTree, type GameReason, type LedgerEvent, type SkillNode, type SkillTree } from '../domain/game/index.ts';
import { getExercise } from '../domain/exercises.ts';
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
  const pct = Math.round((ledger.xpIntoLevel / ledger.xpPerLevel) * 100);
  const title = (id: string) => ledger.quests.find((q) => q.quest.id === id)?.quest.title ?? id;
  const recent = ledger.events.filter((e) => e.eligible).slice(-8).reverse();
  return (
    <Screen title="Character">
      <div className="stack">
        <Card className="hero character-card">
          <div className="crest" aria-hidden="true">
            <Icon name="character" size={56} />
          </div>
          <p className="eyebrow">Rank</p>
          <h2>
            {ledger.rank} · Level {ledger.level}
          </h2>
          <div className="xp-bar" role="progressbar" aria-label="XP toward next level" aria-valuemin={0} aria-valuemax={ledger.xpPerLevel} aria-valuenow={ledger.xpIntoLevel}>
            <div style={{ width: `${pct}%` }} />
          </div>
          <p className="muted">
            {ledger.totalXp} XP total · {ledger.xpPerLevel - ledger.xpIntoLevel} XP to level {ledger.level + 1}
          </p>
          <p className="hint">Game progress, not measured muscle size. XP rewards showing up, learning and recovering. It never rewards pain, volume, heavy load or weight loss, and rest days never cost XP.</p>
        </Card>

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

        <Card>
          <p className="eyebrow">Coming in a later update</p>
          <p className="muted">The symbolic avatar, gear and cosmetics aren't built yet. XP you earn now is kept and will count toward them.</p>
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
