import { difficultyNames } from '../../../shared/difficulty';
import type { Difficulty } from '../../../shared/song';
import type { Board, Submitted, VenueBoard } from '../../lib/api';

type Entry = { rank: number; name: string; score: number; you: boolean };

function Entries({ entries }: { entries: Entry[] }) {
  return (
    <ol>
      {entries.slice(0, 5).map(entry => (
        <li key={entry.rank + entry.name} className={entry.you ? 'you' : ''}>
          <span>{entry.rank}</span>
          <strong>{entry.name}</strong>
          <em>{entry.score.toLocaleString()}</em>
        </li>
      ))}
    </ol>
  );
}

/** The song's leaderboard after a ranked run, with a retry if posting or loading failed. */
export function SongBoard({
  board,
  submitted,
  error,
  onRetry,
  title,
}: {
  board?: Board;
  submitted?: Submitted;
  error: string;
  onRetry: () => void;
  /** The song's name, when the screen is about a whole set. */
  title?: string;
}) {
  const problem = (
    <p className="muted" role="alert">
      {error}{' '}
      <button className="link" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
  return (
    <div className="results-board">
      <h2>
        Leaderboard{title ? `: ${title}` : ''}{' '}
        {submitted && (
          <span>
            You are #{submitted.rank}
            {submitted.daily ? ` · daily #${submitted.daily.rank}` : ''}
          </span>
        )}
      </h2>
      {board ? <Entries entries={board.entries} /> : error ? problem : <p className="muted">Posting your score…</p>}
      {board && error && problem}
    </div>
  );
}

/** The venue's leaderboard after the last song of its headline set. */
export function VenueLeaderboard({
  name,
  difficulty,
  board,
}: {
  name: string;
  difficulty: Difficulty;
  board: VenueBoard;
}) {
  return (
    <div className="results-board">
      <h2>
        Venue leaderboard: {name} {board.you && <span>You are #{board.you.rank}</span>}
      </h2>
      <Entries entries={board.entries} />
      <p className="muted">
        Each player's best score on every song here, added up, on {difficultyNames[difficulty]} with no modifiers.
        {board.you ? '' : ' Post a score on every song to join.'}
      </p>
    </div>
  );
}
