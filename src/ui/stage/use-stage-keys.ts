import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { RunResult, RunSetup } from '../../game/run';
import type { GameSession, Match } from '../../game/session';
import { sfx } from '../../game/sfx';

type StageKeys = {
  session: RefObject<GameSession | null>;
  matchRef: RefObject<Match | undefined>;
  result: RunResult | undefined;
  start: (replay?: boolean) => void;
  onExit: () => void;
  pauseItems: { run: () => void }[];
  pauseIndex: number;
  setPauseIndex: Dispatch<SetStateAction<number>>;
  party: RunSetup['party'];
};

/** The stage's keyboard: playing, the ready card, the pause menu, and pausing when the window loses focus. */
export function useStageKeys({
  session,
  matchRef,
  result,
  start,
  onExit,
  pauseItems,
  pauseIndex,
  setPauseIndex,
  party,
}: StageKeys) {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const game = session.current;
      if (!game || result) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if (game.state === 'playing') {
        if (event.code === 'Escape') {
          event.preventDefault();
          game.pause();
          return;
        }
        if (game.keyDown(event)) event.preventDefault();
        else if (event.code === 'Space' || event.code === 'Tab' || event.code === 'Quote' || event.code === 'Slash')
          event.preventDefault();
        return;
      }
      if (event.repeat) return;
      // A focused button handles its own Enter and Space.
      if ((event.code === 'Enter' || event.code === 'Space') && event.target instanceof HTMLButtonElement) return;
      if (game.state === 'ready' && (event.code === 'Enter' || event.code === 'Space')) {
        event.preventDefault();
        // In party mode Space and Enter are the overdrive keys players are trying out, so only the button starts.
        if (party) return;
        if (!(matchRef.current?.ready && matchRef.current.startAt === null)) start();
      } else if (game.state === 'ready' && event.code === 'Escape' && !matchRef.current) {
        onExit();
      } else if (game.state === 'paused') {
        if (event.code === 'Escape') {
          event.preventDefault();
          void game.start();
        } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
          event.preventDefault();
          sfx.play('ui-move');
          setPauseIndex(
            index => (index + (event.code === 'ArrowDown' ? 1 : pauseItems.length - 1)) % pauseItems.length,
          );
        } else if (event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          pauseItems[pauseIndex].run();
        } else if (event.code === 'KeyR') start(true);
      }
    };
    const up = (event: KeyboardEvent) => session.current?.keyUp(event);
    const blur = () => session.current?.pause();
    const visibility = () => {
      if (document.hidden) session.current?.pause();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
    };
    // oxlint-disable-next-line react/exhaustive-deps -- The refs are read on each key press.
  }, [result, start, onExit, pauseItems, pauseIndex, party]);
}
