import { useEffect, useState } from 'react';
import { TOUR_VENUES } from '../../../shared/tour';
import type { RunResult, RunSetup } from '../../game/run';
import { fetchBoard, fetchVenueBoard, submitScore, type Board, type Submitted, type VenueBoard } from '../../lib/api';

/** Posts a ranked run, then loads the song's leaderboard and, after a set's last song, the venue's. */
export function useScorePosting({
  ranked,
  result,
  songId,
  setup,
}: {
  ranked: boolean;
  result: RunResult;
  songId: string;
  setup: RunSetup;
}) {
  const [board, setBoard] = useState<Board>();
  const [submitted, setSubmitted] = useState<Submitted>();
  const [venueBoard, setVenueBoard] = useState<VenueBoard>();
  const [postError, setPostError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const retryPost = () => {
    setPostError('');
    setAttempt(value => value + 1);
  };

  useEffect(() => {
    if (!ranked) return;
    let active = true;
    submitScore({ songId, difficulty: setup.difficulty, mods: setup.mods, daily: setup.daily }, result.log)
      .then(reply => {
        if (active) setSubmitted(reply);
      })
      .catch(reason => {
        if (active) setPostError(reason instanceof Error ? reason.message : 'Could not post your score.');
      })
      .then(() => fetchBoard(songId, setup.difficulty, setup.mods))
      .then(next => {
        if (active) setBoard(next);
      })
      .catch(() => {
        if (active) setPostError(previous => previous || 'Could not load the leaderboard.');
      });
    return () => {
      active = false;
    };
  }, [ranked, result, songId, setup, attempt]);

  // After the last set song has posted, the venue board ranks the sum of each player's best scores on its songs.
  const venueId = setup.set ? TOUR_VENUES.find(venue => venue.name === setup.set!.name)?.id : undefined;
  const lastOfSet = !!setup.set && setup.set.index + 1 === setup.set.ids.length;
  useEffect(() => {
    if (!venueId || !lastOfSet || !board) return;
    let active = true;
    fetchVenueBoard(venueId, setup.difficulty)
      .then(next => {
        if (active) setVenueBoard(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [venueId, lastOfSet, board, setup.difficulty]);

  return { board, submitted, venueBoard, postError, retryPost };
}
