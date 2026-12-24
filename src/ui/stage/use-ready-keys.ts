import { useEffect, useState } from 'react';
import type { RunSetup } from '../../game/run';
import type { PlayerSetup, SessionState } from '../../game/session';

/** What the player is trying out on the ready card: the keys held down and, in party mode, one tap and one hold each. */
export function useReadyKeys(state: SessionState, party: RunSetup['party'], players: PlayerSetup[]) {
  // Keys light up on the ready card, so players can check their hands are in the right place.
  const [lit, setLit] = useState<ReadonlySet<string>>(new Set());
  // Party ready card: each seat can try one tap and one hold before the song, and sees both tick off.
  const [tried, setTried] = useState<{ tap: boolean; hold: boolean }[]>([
    { tap: false, hold: false },
    { tap: false, hold: false },
  ]);
  useEffect(() => {
    if (state !== 'ready' || !party) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    // Only a key this seat's chart uses counts, so the try-out teaches the keys that matter.
    const seat = (code: string) =>
      players.findIndex(player => {
        const lane = player.keys.indexOf(code);
        return lane >= 0 && player.events.some(event => event.lanes.includes(lane));
      });
    const mark = (index: number, what: 'tap' | 'hold') =>
      setTried(previous =>
        previous[index]?.[what]
          ? previous
          : previous.map((item, at) => (at === index ? { ...item, [what]: true } : item)),
      );
    const down = (event: KeyboardEvent) => {
      const index = seat(event.code);
      if (index < 0 || event.repeat || timers.has(event.code)) return;
      mark(index, 'tap');
      timers.set(
        event.code,
        setTimeout(() => mark(index, 'hold'), 600),
      );
    };
    const up = (event: KeyboardEvent) => {
      clearTimeout(timers.get(event.code));
      timers.delete(event.code);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      timers.forEach(clearTimeout);
    };
  }, [state, party, players]);
  useEffect(() => {
    if (state !== 'ready') {
      // oxlint-disable-next-line react/set-state-in-effect -- Held keys must not stay lit after the ready card.
      setLit(new Set());
      return;
    }
    const change = (down: boolean) => (event: KeyboardEvent) =>
      setLit(previous => {
        if (previous.has(event.code) === down) return previous;
        const next = new Set(previous);
        if (down) next.add(event.code);
        else next.delete(event.code);
        return next;
      });
    const press = change(true);
    const release = change(false);
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
    };
  }, [state]);
  return { lit, tried };
}
