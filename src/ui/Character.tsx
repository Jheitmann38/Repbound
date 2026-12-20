import { Card, Icon, Screen } from './common.tsx';

export function CharacterScreen() {
  return (
    <Screen title="Character">
      <Card className="hero character-teaser">
        <div className="crest" aria-hidden="true">
          <Icon name="character" size={56} />
        </div>
        <p className="eyebrow">Coming in a later update</p>
        <h2>Your character isn't active yet</h2>
        <p className="muted">
          Ranks, XP, quests and an evolving avatar arrive in a later update. They'll reward showing up, learning movements and recovering well. They won't reward pain, extreme volume or weight loss.
        </p>
        <p className="muted">No XP is being counted yet, so nothing is being lost. Your logged workouts are kept.</p>
      </Card>
    </Screen>
  );
}
