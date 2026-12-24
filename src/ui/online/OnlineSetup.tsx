import { Handshake, Swords } from 'lucide-react';
import { DIFFICULTIES, difficultyNames } from '../../../shared/difficulty';
import type { Difficulty } from '../../../shared/song';
import { useApp } from '../../state/app-context';
import { sfx } from '../../game/sfx';
import { Screen } from '../common';

type Props = {
  /** The game this page was opened to join, or empty when making a new one. */
  invite: string;
  coop: boolean;
  setCoop: (coop: boolean) => void;
  songId: string;
  setSongId: (id: string) => void;
  level: Difficulty;
  setLevel: (level: Difficulty) => void;
  connected: boolean;
  syncing: boolean;
  error: string;
  onBack: () => void;
  onRetry: () => void;
  onCreate: (request: { mode?: 'coop'; songId?: string; difficulty: Difficulty }) => void;
};

/** Before there is a game: choose the kind, the track and the difficulty, or wait to join a friend's. */
export default function OnlineSetup({
  invite,
  coop,
  setCoop,
  songId,
  setSongId,
  level,
  setLevel,
  connected,
  syncing,
  error,
  onBack,
  onRetry,
  onCreate,
}: Props) {
  const app = useApp();
  return (
    <Screen
      title={coop ? 'Tour together' : 'Play online'}
      eyebrow="Send a link, play in sync"
      onBack={onBack}
      className="online-screen"
    >
      {!connected && (
        <p role="status" className="muted">
          Connecting…{' '}
          <button className="link" onClick={onRetry}>
            Retry
          </button>
        </p>
      )}
      {error && !invite && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!invite && (
        <>
          <div className="party-modes" role="radiogroup" aria-label="Game type">
            <button
              role="radio"
              aria-checked={!coop}
              className={!coop ? 'on' : ''}
              onClick={() => {
                sfx.play('ui-toggle');
                setCoop(false);
              }}
            >
              <Swords aria-hidden="true" />
              <strong>Head-to-head</strong>
              <span>Same song, same beat. Highest score wins and earns badges.</span>
            </button>
            <button
              role="radio"
              aria-checked={coop}
              className={coop ? 'on' : ''}
              onClick={() => {
                sfx.play('ui-toggle');
                setCoop(true);
              }}
            >
              <Handshake aria-hidden="true" />
              <strong>Co-op tour</strong>
              <span>Play the tour together. Your points count toward one team target.</span>
            </button>
          </div>
          <div className="form-row">
            {!coop && (
              <label className="field">
                Track
                <select value={songId} onChange={event => setSongId(event.target.value)}>
                  <option value="">Choose a track</option>
                  {app.songs.map(song => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              {coop ? 'Co-op difficulty' : 'Duel difficulty'}
              <select value={level} onChange={event => setLevel(event.target.value as Difficulty)}>
                {DIFFICULTIES.map(item => (
                  <option key={item} value={item}>
                    {difficultyNames[item]}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary big"
              disabled={(!coop && !songId) || syncing || !connected}
              onClick={() => onCreate(coop ? { mode: 'coop', difficulty: level } : { songId, difficulty: level })}
            >
              Create invite
            </button>
          </div>
          <p className="muted">
            {!coop && !songId ? 'Choose a track to create the invite. ' : ''}You get a link to share. The game starts
            when both players press Ready.
          </p>
        </>
      )}
      {invite && !error && <p role="status">Joining the game…</p>}
      {invite && error && (
        <section className="panel notice">
          <h2>{/two players/.test(error) ? 'This game is full' : 'This invite did not work'}</h2>
          <p>
            {/two players/.test(error)
              ? 'Two players are already in this game.'
              : 'The game was not found or has ended.'}{' '}
            Ask your friend for a new link, or start your own game.
          </p>
          <button className="primary" onClick={() => app.go({ name: 'online', invite: '', coop: false })}>
            Start my own game
          </button>
        </section>
      )}
    </Screen>
  );
}
