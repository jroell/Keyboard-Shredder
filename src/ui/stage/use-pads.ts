import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { RunSetup } from '../../game/run';
import type { GameSession, Match, PlayerSetup } from '../../game/session';
import { looksLikeGuitar, padFocus, padName, PadReader, pads } from '../../game/gamepad';
import type { StageRenderer } from '../../game/render/stage';
import type { TypingChart } from '../../../shared/typing';
import { settingsStore } from '../../state/store';

/** Name of the first connected controller, updated when one is plugged in or removed. */
function useGuitarName() {
  const [name, setName] = useState(() => {
    const pad = pads()[0];
    return pad ? padName(pad) : '';
  });
  useEffect(() => {
    const update = () => {
      const pad = pads()[0];
      setName(pad ? padName(pad) : '');
    };
    window.addEventListener('gamepadconnected', update);
    window.addEventListener('gamepaddisconnected', update);
    const timer = setInterval(update, 1500);
    return () => {
      window.removeEventListener('gamepadconnected', update);
      window.removeEventListener('gamepaddisconnected', update);
      clearInterval(timer);
    };
  }, []);
  return name;
}

/** The connected guitar, if any, and the party seats it takes. With one guitar it takes player 2; with two, both. */
export function useGuitar(party: RunSetup['party']) {
  const guitarName = useGuitarName();
  const seatList = (
    !guitarName ? [] : !party ? (pads().some(looksLikeGuitar) ? [0] : []) : pads().length > 1 ? [0, 1] : [1]
  ).join();
  const guitarSeats = useMemo(() => seatList.split(',').filter(Boolean).map(Number), [seatList]);
  return { guitarName, guitarSeats };
}

/** Feeds controller input to the session. The frame loop calls the returned function once per frame. */
export function createPadPoller({
  players,
  typing,
  stageRenderer,
  matchRef,
}: {
  players: PlayerSetup[];
  typing: TypingChart | undefined;
  stageRenderer: StageRenderer;
  matchRef: RefObject<Match | undefined>;
}) {
  // Controllers: one plays the only neck; in party mode one controller takes player 2 and a second takes player 1.
  const readers = new Map<number, PadReader>();
  const sounding = new Map<number, Set<number>>();
  const readPads = (current: GameSession) => {
    const connected = typing ? [] : pads();
    padFocus.playing = current.state === 'playing' && connected.length > 0;
    if (!connected.length) return;
    const map = settingsStore.get().pad;
    connected.slice(0, players.length).forEach((pad, order) => {
      const player = players.length === 1 ? 0 : connected.length === 1 ? 1 : order;
      if (players[player].bot !== undefined) return;
      let reader = readers.get(pad.index);
      if (!reader) readers.set(pad.index, (reader = new PadReader(pad.index)));
      const input = reader.poll(map);
      if (!input) return;
      if (input.pause && !matchRef.current) {
        if (current.state === 'playing') current.pause();
        else if (current.state === 'paused' || current.state === 'ready') void current.start();
        return;
      }
      if (current.state !== 'playing') return;
      let lanes = sounding.get(pad.index);
      if (!lanes) sounding.set(pad.index, (lanes = new Set()));
      if (map.mode === 'tap') {
        for (const lane of input.pressed) current.laneInput(player, lane, true, input.at);
        for (const lane of input.released) current.laneInput(player, lane, false, input.at);
      } else {
        for (const lane of input.released) {
          if (lanes.delete(lane)) current.laneInput(player, lane, false, input.at);
        }
        if (input.strum) {
          for (const lane of lanes) current.laneInput(player, lane, false, input.at);
          lanes.clear();
          const held = input.frets.flatMap((down, lane) => (down ? [lane] : []));
          for (const lane of current.strumLanes(player, held, input.at)) {
            current.laneInput(player, lane, true, input.at);
            lanes.add(lane);
          }
        }
      }
      if (input.overdrive) current.boost(player, input.at);
      if (player === 0) current.whammy(input.whammy);
      const highway = stageRenderer.highways[player];
      if (highway) highway.whammy = input.whammy;
    });
  };
  return readPads;
}
