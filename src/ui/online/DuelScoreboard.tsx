import { palettes, type Duel } from '../../../shared/duel';
import { difficultyNames } from '../../../shared/difficulty';
import { PlayerCard } from '../PlayerCard';
import { isMixed, partnerName } from './duel-labels';

/** Both players' scores, combos and frets beside the stage, and the team target in co-op. */
export default function DuelScoreboard({ duel, slot }: { duel: Duel; slot?: number }) {
  const cooperative = duel.mode === 'coop';
  const mixedDuel = isMixed(duel);
  const team = duel.coop;
  const partner = partnerName(duel);
  return (
    <aside
      className={`duel-scoreboard duel-${duel.phase}`}
      aria-label={cooperative ? 'Team scoreboard' : 'Duel scoreboard'}
    >
      {duel.players.map(player => (
        <section key={player.slot} className="duel-player" data-you={player.slot === slot ? 'true' : undefined}>
          <PlayerCard profile={player.profile} />
          <p>
            {player.slot === slot ? 'You' : partner} ·{' '}
            {!player.connected
              ? 'Disconnected'
              : duel.phase === 'lobby'
                ? player.ready
                  ? 'Ready'
                  : 'Getting ready'
                : `${player.combo} combo`}
          </p>
          {mixedDuel && duel.phase !== 'lobby' ? (
            <>
              <strong>{player.rating.toFixed(1)}% timing</strong>
              <p>
                {difficultyNames[player.difficulty]} · {player.score.toLocaleString()} pts
              </p>
            </>
          ) : (
            <>
              <strong>{player.score.toLocaleString()} pts</strong>
              <p>{difficultyNames[player.difficulty]}</p>
              {duel.phase !== 'lobby' && (
                <p>{player.hits > 0 && player.accuracy === 0 ? '<1' : player.accuracy}% accuracy</p>
              )}
            </>
          )}
          {duel.phase === 'playing' && (
            <div className="duel-frets" aria-hidden="true">
              {(palettes[player.profile.palette] ?? palettes.Classic).map((color, lane) => (
                <i
                  key={lane}
                  style={{ color }}
                  className={
                    player.strike?.lanes.includes(lane)
                      ? player.strike.missed
                        ? 'missed'
                        : 'active'
                      : player.frets.includes(lane)
                        ? 'active'
                        : ''
                  }
                />
              ))}
            </div>
          )}
        </section>
      ))}
      {duel.players.length < 2 && (
        <section className="duel-player waiting">Waiting for {cooperative ? 'a teammate' : 'an opponent'}</section>
      )}
      {team && (
        <div className="team-target" aria-label="Team score">
          <strong>
            {team.teamScore.toLocaleString()} / {team.targetScore.toLocaleString()} team points
          </strong>
          <progress
            aria-label="Team target"
            value={Math.min(team.teamScore, team.targetScore)}
            max={team.targetScore}
          />
        </div>
      )}
    </aside>
  );
}
