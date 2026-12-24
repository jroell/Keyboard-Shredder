import { Award, Trophy, Unlock } from 'lucide-react';
import { levelFor } from '../../../shared/progression';
import type { RunResult, RunSetup } from '../../game/run';

type Props = {
  result: RunResult;
  party: RunSetup['party'];
  bot: boolean;
  /** The name of the profile playing on this device. */
  playerName: string;
  level: ReturnType<typeof levelFor>;
  leveled: boolean;
  /** How full the experience bar is, from 0 to 1. The results sequence moves it. */
  fill: number;
};

/** What the run earned: experience, unlocks and achievements, for this player and any second saved player. */
export default function XpPanel({ result, party, bot, playerName, level: after, leveled, fill: xpShown }: Props) {
  const { outcome } = result;
  return (
    <>
      {result.credited?.map(item => (
        <div key={item.name} className="xp-panel xp-mini" role="status">
          <div className="xp-head">
            <b className="xp-name">{item.name}</b>
            <strong>Level {item.level}</strong>
            <span>saved to their own profile</span>
            <em>+{item.xp} XP</em>
          </div>
          {item.leveled && (
            <p className="level-up">
              <Trophy aria-hidden="true" />
              <span>
                Level up. {item.name} is now level {item.level}.
              </span>
            </p>
          )}
        </div>
      ))}
      {party && !bot && !result.spectator && result.credited && result.credited.length > 0 && (
        <p className="offset-hint">The reward card below is for {playerName || 'Player 1'}.</p>
      )}
      {party && !bot && party.seats?.some((id, index) => id === null && !(index === 1 && party.cpu !== undefined)) && (
        <p className="offset-hint">Guests keep no progress.</p>
      )}
      {result.spectator && party && (
        <p className="offset-hint">{playerName || 'The active player'} sat this one out, so nothing below changed.</p>
      )}
      {!bot && !result.spectator && (
        <div className="xp-panel">
          <div className="xp-head">
            {party && <b className="xp-name">{playerName || 'Player 1'}</b>}
            <strong>Level {after.level}</strong>
            <span>{after.title}</span>
            <em>+{outcome.xp.total} XP</em>
          </div>
          <div
            className="xp-bar"
            role="progressbar"
            aria-label="Experience"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(after.progress * 100)}
          >
            <i style={{ width: `${xpShown * 100}%` }} />
          </div>
          <ul className="xp-parts">
            {outcome.xp.parts.map(part => (
              <li key={part.label}>
                <span>{part.label}</span>
                <b>+{part.xp}</b>
              </li>
            ))}
          </ul>
          {outcome.streak.extended && outcome.streak.days > 1 && (
            <p className="streak-note">{outcome.streak.days} day streak. Play tomorrow to keep it.</p>
          )}
          {leveled && (
            <p className="level-up" role="status">
              <Trophy aria-hidden="true" />
              <span>Level up. You are now level {after.level}.</span>
            </p>
          )}
          {outcome.unlocked.map(item => (
            <p key={item.kind + item.id} className="unlock-note">
              <Unlock aria-hidden="true" />
              <span>
                New {item.kind === 'fx' ? 'hit effect' : item.kind === 'highway' ? 'neck' : 'gem style'}:{' '}
                <strong>{item.name}</strong>. Equip it in the locker.
              </span>
            </p>
          ))}
          {outcome.achievements.map(item => (
            <p key={item.id} className="achievement-note">
              <Award aria-hidden="true" />
              <span>
                <strong>{item.name}</strong> {item.blurb}
              </span>
            </p>
          ))}
        </div>
      )}
    </>
  );
}
