import { useMemo } from 'react';
import { notesFor } from '../../../shared/difficulty';
import { applyMods, windowFor } from '../../../shared/modifiers';
import type { Chart, Difficulty } from '../../../shared/song';
import type { TypingChart } from '../../../shared/typing';
import { laneLayout, typingLayout } from '../../game/layouts';
import type { LaneLayout } from '../../game/render/types';
import { TYPING_WINDOWS, type RunSetup } from '../../game/run';
import type { PlayerSetup } from '../../game/session';
import { laneColors, type Settings } from '../../state/store';

type PlayerSources = {
  chart: Chart;
  setup: RunSetup;
  typing: TypingChart | undefined;
  settings: Settings;
  bot: number | undefined;
};

/** Who is playing this run: the notes, keys and timing window of each seat. */
export function usePlayers({ chart, setup, typing, settings, bot }: PlayerSources) {
  return useMemo<PlayerSetup[]>(() => {
    // Typing is judged on the letter more than the millisecond, so the window is generous.
    if (typing)
      return [
        {
          events: typing.events,
          windowMs: TYPING_WINDOWS[setup.difficulty],
          keys: typing.keys,
          boostKey: 'Enter',
          bot,
        },
      ];
    const notes = (level: Difficulty) => {
      const all = applyMods(notesFor(chart, level), setup.mods);
      const range = setup.practice;
      return range ? all.filter(event => event.timeMs >= range.startMs && event.timeMs < range.endMs) : all;
    };
    if (setup.party) {
      const levels = setup.party.difficulties ?? [setup.difficulty, setup.difficulty];
      return [
        {
          events: notes(levels[0]),
          windowMs: windowFor(levels[0], setup.mods),
          keys: settings.partyKeys[0],
          boostKey: 'Space',
          bot,
        },
        {
          events: notes(levels[1]),
          windowMs: windowFor(levels[1], setup.mods),
          keys: settings.partyKeys[1],
          boostKey: 'Enter',
          bot: setup.party.cpu ?? bot,
        },
      ];
    }
    return [
      {
        events: notes(setup.difficulty),
        windowMs: windowFor(setup.difficulty, setup.mods),
        keys: settings.keys,
        boostKey: 'Space',
        bot,
      },
    ];
  }, [chart, setup, typing, settings.keys, settings.partyKeys, bot]);
}

type LayoutSources = {
  players: PlayerSetup[];
  typing: TypingChart | undefined;
  settings: Settings;
  setup: RunSetup;
  guitarSeats: number[];
};

/** How each seat's lanes are drawn. */
export function useLaneLayouts({ players, typing, settings, setup, guitarSeats }: LayoutSources) {
  return useMemo<LaneLayout[]>(
    () =>
      players.map((player, index) =>
        typing
          ? typingLayout(player.keys)
          : (() => {
              const layout = laneLayout(
                player.keys,
                laneColors(settings),
                !setup.party && (setup.difficulty === 'beginner' || !!setup.tutorial),
                guitarSeats.includes(index),
              );
              // Lanes this chart never uses are drawn faint, as on the ready card.
              const used = new Set(player.events.flatMap(event => event.lanes));
              return {
                ...layout,
                targets: layout.targets.map((target, lane) => (used.has(lane) ? target : { ...target, unused: true })),
              };
            })(),
      ),
    [players, typing, settings, setup.party, setup.difficulty, setup.tutorial, guitarSeats],
  );
}
