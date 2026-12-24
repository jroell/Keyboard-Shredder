import { Crown } from 'lucide-react';
import { badgeNames, type Duel } from '../../../shared/duel';
import { difficultyNames } from '../../../shared/difficulty';
import { TOUR_TRACKS, tourStart } from '../../../shared/tour';
import { useApp } from '../../state/app-context';
import { PlayerCard } from '../PlayerCard';
import { Screen } from '../common';
import { isMixed, partnerName } from './duel-labels';

type Props = {
  duel: Duel;
  slot?: number;
  connected: boolean;
  error: string;
  /** The last round's best combo, which this round tried to beat. */
  lastGoal: { combo: number; full: boolean } | null;
  nextPick: string;
  setNextPick: (id: string) => void;
  action: (event: string, ...args: unknown[]) => void;
  onBack: () => void;
};

/** How the game ended, with a rematch, the next tour song or a different track. */
export default function DuelFinale({
  duel,
  slot,
  connected,
  error,
  lastGoal,
  nextPick,
  setNextPick,
  action,
  onBack,
}: Props) {
  const app = useApp();
  const cooperative = duel.mode === 'coop';
  const mixedDuel = isMixed(duel);
  const team = duel.coop;
  const nextSong = TOUR_TRACKS.find(item => item.id === team?.nextSongId);
  const partner = partnerName(duel);
  const me = duel.players.find(player => player.slot === slot);
  const gone = duel.players.find(player => player.slot !== slot && !player.connected);
  const title =
    duel.phase === 'canceled'
      ? 'Game ended'
      : team
        ? team.teamPassed
          ? tourStart(team.progress)
            ? 'Song cleared'
            : 'Tour complete'
          : 'Target missed'
        : duel.winner === null
          ? 'Draw'
          : duel.winner === slot
            ? 'You won'
            : 'Your opponent won';
  return (
    <Screen title={title} eyebrow={duel.song.title} onBack={onBack} className="online-screen">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <section className="panel duel-finale" aria-live="polite">
        {team && (
          <p className="team-line">
            {team.teamScore.toLocaleString()} of {team.targetScore.toLocaleString()} team points
            {team.teamPassed && nextSong && <> · Next up {nextSong.title}</>}
          </p>
        )}
        <div className="party-results">
          {duel.players.map(player => (
            <div key={player.slot} className={!team && duel.winner === player.slot ? 'winner' : ''}>
              {!team && duel.winner === player.slot && <Crown aria-hidden="true" />}
              <PlayerCard profile={player.profile} />
              <span>{player.slot === slot ? 'You' : partner}</span>
              <strong>{mixedDuel ? `${player.rating.toFixed(1)}%` : player.score.toLocaleString()}</strong>
              <p>
                {mixedDuel ? `timing rating · ${player.score.toLocaleString()} points · ` : ''}
                {difficultyNames[player.difficulty]} · {player.hits} {player.hits === 1 ? 'note' : 'notes'} hit · Best
                combo {player.bestCombo}
              </p>
            </div>
          ))}
        </div>
        {duel.reason && <p role="status">{duel.reason}</p>}
        {!cooperative && !!me?.profile.badges.length && (
          <p>Earned badges: {me.profile.badges.map(badge => badgeNames[badge]).join(', ')}</p>
        )}
        {duel.phase === 'finished' && (slot === duel.host || !nextSong) && (
          <button
            className="primary big"
            ref={node => node?.focus({ preventScroll: true })}
            disabled={duel.players.length < 2 || !duel.players.every(player => player.connected) || !connected}
            onClick={() => action(nextSong ? 'advance-coop' : 'rematch')}
          >
            {nextSong ? 'Continue tour' : cooperative ? 'Replay song' : 'Rematch'}
          </button>
        )}
        {duel.phase === 'finished' && gone && (
          <p role="status">{gone.profile.name} lost the connection. Waiting for them to come back…</p>
        )}
        {duel.phase === 'finished' && slot !== duel.host && nextSong && (
          <p>The host chooses when to continue the tour.</p>
        )}
        {duel.phase === 'finished' && !cooperative && slot === duel.host && (
          <div className="form-row next-song">
            <label className="field">
              Or play a different song
              <select value={nextPick} onChange={event => setNextPick(event.target.value)}>
                <option value="">Choose a track</option>
                {app.songs
                  .filter(song => song.id !== duel.song.id && song.model === 'starter-setlist')
                  .map(song => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                    </option>
                  ))}
              </select>
            </label>
            <button
              disabled={!nextPick || !duel.players.every(player => player.connected) || !connected}
              onClick={() => {
                action('change-song', nextPick);
                setNextPick('');
              }}
            >
              Play this next
            </button>
          </div>
        )}
        {duel.phase === 'finished' &&
          !cooperative &&
          slot === duel.host &&
          duel.suggestion &&
          duel.players[duel.suggestion.by] && (
            <p role="status">
              {duel.players[duel.suggestion.by].profile.name} suggests {duel.suggestion.title}.{' '}
              <button
                onClick={() => action('change-song', duel.suggestion!.songId)}
                disabled={!duel.players.every(player => player.connected) || !connected}
              >
                Play {duel.suggestion.title}
              </button>
            </p>
          )}
        {duel.phase === 'finished' && !cooperative && slot !== duel.host && (
          <div className="form-row next-song">
            <label className="field">
              Suggest a different song
              <select value={nextPick} onChange={event => setNextPick(event.target.value)}>
                <option value="">Choose a track</option>
                {app.songs
                  .filter(song => song.id !== duel.song.id && song.model === 'starter-setlist')
                  .map(song => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                    </option>
                  ))}
              </select>
            </label>
            <button
              disabled={!nextPick || !connected}
              onClick={() => {
                action('suggest-song', nextPick);
                setNextPick('');
              }}
            >
              Suggest it
            </button>
            {duel.suggestion && duel.suggestion.by === slot && (
              <p className="muted" role="status">
                You suggested {duel.suggestion.title}. The host decides.
              </p>
            )}
          </div>
        )}
        {duel.phase === 'finished' && me && lastGoal && (
          <p className="goal" role="status">
            {(lastGoal.full ? me.bestCombo >= lastGoal.combo : me.bestCombo > lastGoal.combo)
              ? `Goal met: your best combo went from ${lastGoal.combo} to ${me.bestCombo}.`
              : `Goal missed: best combo ${me.bestCombo}, the target was ${lastGoal.full ? 'a full combo' : `over ${lastGoal.combo}`}.`}
          </p>
        )}
        {duel.phase === 'finished' && me && (
          <p className="muted">
            Next goal:{' '}
            {me.hits > 0 && me.bestCombo >= me.hits && me.accuracy === 100
              ? 'match your full combo'
              : `beat your ${me.bestCombo} combo`}
            .
          </p>
        )}
      </section>
    </Screen>
  );
}
