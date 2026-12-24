import { difficultyNames } from '../../../shared/difficulty';
import { MODS } from '../../../shared/modifiers';
import type { Chart } from '../../../shared/song';
import { SECTIONS, type RunSetup } from '../../game/run';

/** Minutes, seconds and tenths, for a loop edge that moves less than a second per step. */
export const fineClock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`;
/** The line under the song title: difficulty or lesson, modifiers, and the practice loop. */
export function describeRun(setup: RunSetup, chart: Chart, names: string[], typing: boolean) {
  const mixed =
    setup.party?.difficulties && setup.party.difficulties[0] !== setup.party.difficulties[1]
      ? setup.party.difficulties
      : undefined;
  return [
    typing
      ? (setup.typing?.lesson?.title ?? 'Free typing')
      : mixed
        ? `${difficultyNames[mixed[0]]} vs ${difficultyNames[mixed[1]]}`
        : difficultyNames[setup.difficulty],
    ...setup.mods.map(id => MODS[id].name),
    ...(setup.practice
      ? [
          setup.practice.endMs - setup.practice.startMs >= chart.durationMs - 1
            ? 'Whole song'
            : Math.abs(setup.practice.endMs - setup.practice.startMs - chart.durationMs / SECTIONS) > 5 ||
                setup.practice.startMs % (chart.durationMs / SECTIONS) > 5
              ? `${fineClock(setup.practice.startMs)} to ${fineClock(setup.practice.endMs)}`
              : names[Math.round(setup.practice.startMs / (chart.durationMs / SECTIONS))],
          `${setup.practice.rate * 100}% speed`,
          'looping',
        ]
      : []),
    // The dot stays at the end of a line when the text wraps.
  ].join('\u00a0· ');
}
