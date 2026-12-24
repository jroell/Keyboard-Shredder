import { DIFFICULTIES, difficultyNames } from '../../../shared/difficulty';
import type { Duel } from '../../../shared/duel';
import { TOUR_VENUES } from '../../../shared/tour';

type Props = {
  duel: Duel;
  slot?: number;
  /** The last round's best combo, to beat in this one. */
  goal: { combo: number; full: boolean } | null;
  inviteLink: string;
  /** What happened when the invite was copied. */
  status: string;
  error: string;
  onCopy: () => void;
  onLevel: (level: string) => void;
};

/** The extra part of the ready card in an online game: the invite, your difficulty and who is here. */
export default function OnlineLobby({ duel, slot, goal, inviteLink, status, error, onCopy, onLevel }: Props) {
  const cooperative = duel.mode === 'coop';
  const team = duel.coop;
  const venue = TOUR_VENUES.find(item => item.tracks.some(song => song.id === duel.song.id));
  const me = duel.players.find(player => player.slot === slot);
  const gone = duel.players.find(player => player.slot !== slot && !player.connected);
  return (
    <div className="duel-invite">
      {venue && <p className="muted">Tour venue: {venue.name}</p>}
      {duel.phase === 'lobby' && goal && (
        <p className="ready-goal">
          Your goal: {goal.full ? 'match your full combo' : `beat your ${goal.combo} combo`}.
        </p>
      )}
      {team && duel.phase === 'lobby' && (
        <p className="ready-goal">Team target: {team.targetScore.toLocaleString()} points between you.</p>
      )}
      {slot === duel.host && duel.players.length < 2 && (
        <>
          <label className="field">
            Invite link
            <input readOnly value={inviteLink} onFocus={event => event.target.select()} />
          </label>
          <button type="button" onClick={onCopy}>
            Copy invite
          </button>
          <p role="status">{status}</p>
        </>
      )}
      {duel.phase === 'lobby' && (
        <label className="field">
          Your difficulty
          <select
            value={me?.difficulty ?? duel.difficulty}
            disabled={!!me?.ready}
            onChange={event => onLevel(event.target.value)}
          >
            {DIFFICULTIES.map(item => (
              <option key={item} value={item}>
                {difficultyNames[item]}
              </option>
            ))}
          </select>
          <small>
            {cooperative
              ? 'Each player picks their own.'
              : 'Each player picks their own. With different difficulties, the better timing rating wins.'}
          </small>
        </label>
      )}
      <p role="status">
        {duel.players.length < 2
          ? `Waiting for ${cooperative ? 'a teammate' : 'an opponent'}…`
          : gone
            ? `${gone.profile.name} lost the connection. Waiting for them to come back…`
            : duel.pickedBy !== undefined && duel.pickedBy !== slot && duel.players[duel.pickedBy]
              ? `${duel.players[duel.pickedBy].profile.name} picked a new song: ${duel.song.title}. Ready up to start.`
              : duel.rematchBy !== undefined && duel.rematchBy !== slot && duel.players[duel.rematchBy]
                ? `${duel.players[duel.rematchBy].profile.name} asked for ${cooperative ? 'another go' : 'a rematch'}. Ready up to start.`
                : 'Both players are here. Ready up to start.'}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
